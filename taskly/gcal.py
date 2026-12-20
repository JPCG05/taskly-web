"""Google's side of the calendar sync: sign-in (OAuth with PKCE), tokens, and the few Calendar API calls the
sync makes. Plain HTTP through httpx2 (the MCP SDK's client), so tests hand in a MockTransport.

Taskly asks for two scopes only: events on calendars the person owns, and the names of their calendars for
the picker. Nothing here logs a token, a code or an event's text: a GoogleError carries Google's status and
its short reason code only."""

import base64
import hashlib
import json
import secrets
import threading
import time
from urllib.parse import quote, urlencode

import httpx2

SCOPES = ("https://www.googleapis.com/auth/calendar.events.owned",
          "https://www.googleapis.com/auth/calendar.calendarlist.readonly")
AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN = "https://oauth2.googleapis.com/token"
REVOKE = "https://oauth2.googleapis.com/revoke"
API = "https://www.googleapis.com/calendar/v3"
TIMEOUT = 15.0


class GoogleError(Exception):
    """A refusal or failure from Google. status 0: no answer (network). gone: the access was taken back
    (revoked, or the password changed), so only a new sign-in helps."""

    def __init__(self, status: int, reason: str, gone: bool = False):
        super().__init__(f"Google answered {status}: {reason}" if status else f"Google can't be reached: {reason}")
        self.status = status
        self.reason = reason
        self.gone = gone


class SyncTokenGone(Exception):
    """Google forgot a calendar's sync token (410): list everything again."""


def new_verifier() -> tuple[str, str]:
    """A PKCE verifier and its S256 challenge."""
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return verifier, challenge


def _reason(response: httpx2.Response) -> str:
    """Google's short error code, never the message (which can quote what was sent)."""
    try:
        body = response.json()
    except ValueError:
        return "unreadable answer"
    error = body.get("error") if isinstance(body, dict) else None
    if isinstance(error, str):
        return error[:60]
    if isinstance(error, dict):
        errors = error.get("errors")
        if isinstance(errors, list) and errors and isinstance(errors[0], dict):
            return str(errors[0].get("reason", error.get("status", "error")))[:60]
        return str(error.get("status", "error"))[:60]
    return "error"


class Google:
    """One per app (app.state.google). Access tokens live only in this object's memory, an hour at most."""

    def __init__(self, client_id: str, client_secret: str, transport: httpx2.BaseTransport | None = None):
        self.client_id = client_id
        self.client_secret = client_secret
        self.http = httpx2.Client(timeout=TIMEOUT, transport=transport, follow_redirects=False)
        self._access: dict[str, tuple[str, float]] = {}  # refresh token's hash -> (access token, expiry)
        self._lock = threading.Lock()

    def close(self) -> None:
        self.http.close()

    def _send(self, method: str, url: str, **kwargs) -> httpx2.Response:
        try:
            return self.http.request(method, url, **kwargs)
        except httpx2.HTTPError as error:
            raise GoogleError(0, type(error).__name__) from None

    # Sign-in

    def authorize_url(self, redirect_uri: str, state: str, challenge: str) -> str:
        query = {
            "response_type": "code", "client_id": self.client_id, "redirect_uri": redirect_uri,
            "scope": " ".join(SCOPES), "state": state, "code_challenge": challenge,
            "code_challenge_method": "S256",
            # offline: a refresh token, so the sync runs without the person; consent: Google sends one every time.
            "access_type": "offline", "prompt": "consent", "include_granted_scopes": "false",
        }
        return f"{AUTHORIZE}?{urlencode(query)}"

    def exchange(self, code: str, verifier: str, redirect_uri: str) -> dict:
        """The code from the sign-in → {refresh_token, access_token, expires_in, scope}."""
        response = self._send("POST", TOKEN, data={
            "grant_type": "authorization_code", "code": code, "code_verifier": verifier,
            "redirect_uri": redirect_uri, "client_id": self.client_id, "client_secret": self.client_secret})
        if response.status_code != 200:
            raise GoogleError(response.status_code, _reason(response))
        body = response.json()
        if not body.get("refresh_token") or not body.get("access_token"):
            raise GoogleError(response.status_code, "no refresh token")
        return body

    def remember(self, refresh_token: str, access_token: str, expires_in: int) -> None:
        with self._lock:
            self._access[_key(refresh_token)] = (access_token, time.monotonic() + expires_in - 60)

    def access_token(self, refresh_token: str) -> str:
        key = _key(refresh_token)
        with self._lock:
            found = self._access.get(key)
        if found and found[1] > time.monotonic():
            return found[0]
        response = self._send("POST", TOKEN, data={
            "grant_type": "refresh_token", "refresh_token": refresh_token,
            "client_id": self.client_id, "client_secret": self.client_secret})
        if response.status_code != 200:
            reason = _reason(response)
            raise GoogleError(response.status_code, reason, gone=reason in ("invalid_grant", "unauthorized_client"))
        body = response.json()
        self.remember(refresh_token, body["access_token"], int(body.get("expires_in", 3600)))
        return body["access_token"]

    def forget(self, refresh_token: str) -> None:
        with self._lock:
            self._access.pop(_key(refresh_token), None)

    def revoke(self, refresh_token: str) -> bool:
        """Take back Taskly's access at Google. True once Google has no such access (a token it no longer
        knows, 400, counts); False if it couldn't be asked."""
        self.forget(refresh_token)
        try:
            response = self._send("POST", REVOKE, data={"token": refresh_token})
        except GoogleError:
            return False
        return response.status_code in (200, 400)

    # Calendar API

    def _call(self, refresh_token: str, method: str, path: str, *, ok404: bool = False, params: dict | None = None,
              body: dict | None = None) -> dict | None:
        for attempt in (1, 2):
            headers = {"Authorization": f"Bearer {self.access_token(refresh_token)}"}
            if body is not None:
                headers["Content-Type"] = "application/json"
            response = self._send(method, f"{API}{path}", headers=headers, params=params,
                                  content=None if body is None else _json(body))
            if response.status_code == 401 and attempt == 1:
                self.forget(refresh_token)  # expired early: one new access token, then give up
                continue
            break
        if ok404 and response.status_code in (404, 410):
            return None
        if response.status_code >= 400:
            raise GoogleError(response.status_code, _reason(response), gone=response.status_code == 401)
        return response.json() if response.content else {}

    def primary_email(self, refresh_token: str) -> str:
        """The account's address: its primary calendar's id."""
        return self._call(refresh_token, "GET", "/users/me/calendarList/primary")["id"]

    def has_calendar(self, refresh_token: str, calendar_id: str) -> bool:
        """Whether the calendar is still in the person's list (a 404 on one of its events may mean it is gone)."""
        return self._call(refresh_token, "GET", f"/users/me/calendarList/{_q(calendar_id)}", ok404=True) is not None

    def calendars(self, refresh_token: str) -> list[dict]:
        """The calendars the person owns (the only ones Taskly may write to): [{id, name, primary}]."""
        found, page = [], None
        while True:
            params = {"minAccessRole": "owner", "maxResults": 250, **({"pageToken": page} if page else {})}
            body = self._call(refresh_token, "GET", "/users/me/calendarList", params=params)
            for item in body.get("items", []):
                if item.get("deleted"):
                    continue
                found.append({"id": item["id"], "name": item.get("summaryOverride") or item.get("summary") or item["id"],
                              "primary": bool(item.get("primary"))})
            page = body.get("nextPageToken")
            if not page:
                return found

    def find_event(self, refresh_token: str, calendar_id: str, task_id: str) -> str | None:
        """The event Taskly made for a task earlier (found by the task id it carries), if any."""
        params = {"privateExtendedProperty": f"tasklyTask={task_id}", "maxResults": 1, "showDeleted": "false"}
        body = self._call(refresh_token, "GET", f"/calendars/{_q(calendar_id)}/events", params=params, ok404=True)
        items = (body or {}).get("items") or []
        return items[0]["id"] if items else None

    def insert_event(self, refresh_token: str, calendar_id: str, event: dict) -> str:
        return self._call(refresh_token, "POST", f"/calendars/{_q(calendar_id)}/events", body=event)["id"]

    def update_event(self, refresh_token: str, calendar_id: str, event_id: str, event: dict) -> bool:
        """Replaces the event. False if it's gone (deleted in Google Calendar)."""
        body = self._call(refresh_token, "PUT", f"/calendars/{_q(calendar_id)}/events/{_q(event_id)}",
                          body=event, ok404=True)
        return body is not None

    def changes(self, refresh_token: str, calendar_id: str, sync_token: str | None) -> tuple[list[dict], str, str | None]:
        """The calendar's events changed since sync_token (every event, with none), deleted ones included as
        status "cancelled": (events, the next sync token, the calendar's time zone). SyncTokenGone when Google
        no longer knows the token: start again without one."""
        found, page = [], None
        while True:
            # showDeleted: a full listing (the first, or after a 410) leaves deleted events out without it,
            # and Google wants the same parameters on every request of a sync token's chain.
            params = {"maxResults": 250, "showDeleted": "true", **({"syncToken": sync_token} if sync_token else {}),
                      **({"pageToken": page} if page else {})}
            try:
                body = self._call(refresh_token, "GET", f"/calendars/{_q(calendar_id)}/events", params=params)
            except GoogleError as error:
                if error.status == 410 and sync_token:
                    raise SyncTokenGone() from None
                raise
            found.extend(body.get("items", []))
            page = body.get("nextPageToken")
            if not page:
                return found, body["nextSyncToken"], body.get("timeZone")

    def delete_event(self, refresh_token: str, calendar_id: str, event_id: str) -> None:
        self._call(refresh_token, "DELETE", f"/calendars/{_q(calendar_id)}/events/{_q(event_id)}", ok404=True)


def _key(refresh_token: str) -> str:
    return hashlib.sha256(refresh_token.encode()).hexdigest()


def _q(part: str) -> str:
    return quote(part, safe="")


def _json(value: dict) -> bytes:
    return json.dumps(value, ensure_ascii=False).encode()
