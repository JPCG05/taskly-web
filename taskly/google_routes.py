"""The page's side of Google Calendar: connect (Google's sign-in and back), disconnect, and which of the person's
own calendars each list goes to. calendar_sync.py does the syncing.

Nothing here hands a Google token to the page: it sees the account's address, its calendars' names and its
own choices. A sign-in starts with POST /api/google/connect (same-origin, so another site can't start one),
whose state is single use, lasts 10 minutes and belongs to the Taskly user who started it."""

import logging
from typing import Annotated
from urllib.parse import urlencode
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, StringConstraints

from . import calendar_sync, gcal, lists
from .auth import CurrentUser
from .deps import Conn
from .oauth_routes import site

log = logging.getLogger("taskly.calendar")
router = APIRouter(prefix="/api/google")
CALLBACK = "/api/google/callback"


def _google(request: Request) -> gcal.Google:
    google = getattr(request.app.state, "google", None)
    if google is None:
        raise HTTPException(status_code=404, detail="Google Calendar isn't set up on this server")
    return google


def _key(request: Request) -> str:
    return request.app.state.settings.google_token_key


def _token(request: Request, conn, user_id: int) -> str:
    row = calendar_sync.account(conn, user_id)
    if row is None:
        raise HTTPException(status_code=409, detail="Connect Google Calendar first")
    try:
        return calendar_sync.unseal(_key(request), row["refresh_token"])
    except calendar_sync.Problem as problem:
        raise HTTPException(status_code=409, detail=str(problem)) from None


@router.get("")
def status(request: Request, user: CurrentUser, conn: Conn) -> dict:
    """{available, connected, email, problem, calendars: [{id, name, primary}] or null, lists: [...] (the choices),
    my_lists: [{id, name}] (every list the user is on, for the page's Google Calendar window), quest_list: its id}."""
    if getattr(request.app.state, "google", None) is None:
        return {"available": False, "connected": False, "email": None, "problem": None, "calendars": None, "lists": [],
                "my_lists": []}
    row = calendar_sync.account(conn, user["id"])
    answer = {"available": True, "connected": row is not None, "email": row["email"] if row else None,
              "problem": calendar_sync.problem_text(row["problem"]) if row else None, "calendars": None,
              "lists": calendar_sync.list_choices(conn, user["id"]) if row else [],
              "my_lists": calendar_sync.my_lists(conn, user["id"]), "quest_list": lists.quest_list(conn, user["id"])}
    if row is not None and not (row["problem"] or "").startswith("gone:"):
        try:
            answer["calendars"] = _google(request).calendars(_token(request, conn, user["id"]))
        except gcal.GoogleError as error:
            log.warning("calendar list for user %s: %s", user["id"], error)
            if error.gone:
                answer["problem"] = "Google access was taken back. Connect again."
            elif answer["problem"] is None:
                answer["problem"] = "Google can't be reached right now."
        except HTTPException as refused:
            answer["problem"] = refused.detail
    return answer


@router.post("/connect")
def connect(request: Request, user: CurrentUser, conn: Conn) -> dict:
    """Where the page sends the browser: Google's sign-in."""
    google = _google(request)
    verifier, challenge = gcal.new_verifier()
    state = calendar_sync.start_sign_in(conn, user["id"], verifier)
    return {"url": google.authorize_url(site(request) + CALLBACK, state, challenge)}


def _back(result: str) -> RedirectResponse:
    """To the page, whose List settings open with the result."""
    return RedirectResponse("/?" + urlencode({"google": result}), status_code=303)


@router.get("/callback")
def callback(request: Request, user: CurrentUser, conn: Conn, state: str = "", code: str = "", error: str = ""):
    google = _google(request)
    verifier = calendar_sync.take_sign_in(conn, user["id"], state) if state else None
    if verifier is None:
        return _back("expired")
    if error or not code:
        return _back("declined")
    try:
        tokens = google.exchange(code, verifier, site(request) + CALLBACK)
    except gcal.GoogleError as refused:
        log.warning("Google sign-in for user %s: %s", user["id"], refused)
        return _back("failed")
    refresh = tokens["refresh_token"]
    granted = set(str(tokens.get("scope", "")).split())
    if not set(gcal.SCOPES) <= granted:
        # Google lets people untick a permission on its consent page; without both the sync can't work.
        google.revoke(refresh)
        return _back("scopes")
    google.remember(refresh, tokens["access_token"], int(tokens.get("expires_in", 3600)))
    try:
        email = google.primary_email(refresh)
    except gcal.GoogleError as refused:
        log.warning("Google sign-in for user %s: %s", user["id"], refused)
        google.revoke(refresh)
        return _back("failed")
    replaced = calendar_sync.save_account(conn, _key(request), user["id"], email, refresh, site(request))
    if replaced and replaced != refresh:
        google.revoke(replaced)
    return _back("connected")


@router.delete("", status_code=204)
def disconnect(request: Request, user: CurrentUser, conn: Conn) -> None:
    calendar_sync.disconnect(conn, getattr(request.app.state, "google", None), _key(request), user["id"])


CalendarId = Annotated[str, StringConstraints(min_length=1, max_length=1024)]


class ListCalendar(BaseModel):
    calendar_id: CalendarId | None  # null: this list no longer syncs (its events are deleted)
    send_notes: bool = False


@router.put("/lists/{list_id}", status_code=204)
def choose(list_id: UUID, body: ListCalendar, request: Request, user: CurrentUser, conn: Conn) -> None:
    """Which of the person's own calendars a list goes to. Any member may sync a list to their own calendar."""
    if lists.role(conn, str(list_id), user["id"]) is None:
        raise HTTPException(status_code=404, detail="No such list")
    if body.calendar_id is None:
        calendar_sync.set_list_calendar(conn, user["id"], str(list_id), None, False)
        return None
    token = _token(request, conn, user["id"])
    try:
        calendars = _google(request).calendars(token)
    except gcal.GoogleError as error:
        log.warning("calendar list for user %s: %s", user["id"], error)
        raise HTTPException(status_code=409, detail="Google can't be reached right now. Try again.") from None
    found = next((c for c in calendars if c["id"] == body.calendar_id), None)
    if found is None:
        raise HTTPException(status_code=422, detail="That isn't one of your calendars")
    calendar_sync.set_list_calendar(conn, user["id"], str(list_id), found, body.send_notes)
    return None
