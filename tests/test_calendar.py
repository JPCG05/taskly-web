"""Google Calendar, Taskly to Google: the sign-in, each list's calendar, and the sync pass, against a fake
Google (httpx2.MockTransport) that keeps calendars and events in memory."""

import base64
import hashlib
import json
import uuid
from contextlib import closing
from urllib.parse import parse_qs, urlsplit

import httpx2
import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from taskly import admin, calendar_sync, db, gcal
from taskly.main import create_app

from conftest import PASSWORD, add_user, login, make_settings, new_list, new_task

GRANTED = " ".join(gcal.SCOPES)


class FakeGoogle:
    """Just enough of Google: the token endpoint, revoke, calendarList and events."""

    def __init__(self):
        self.calendars = {
            "me@example.com": {"summary": "me@example.com", "primary": True, "accessRole": "owner"},
            "work#1@group.calendar.google.com": {"summary": "Work", "accessRole": "owner"},
        }
        self.events: dict[str, dict[str, dict]] = {cid: {} for cid in self.calendars}
        self.refresh_tokens = {"refresh-1"}
        self.scope = GRANTED
        self.codes: dict[str, str] = {}  # code -> PKCE challenge
        self.revoked: list[str] = []
        self.calls: list[str] = []
        self.next_id = 0
        self.log: list[tuple[str, str]] = []  # (calendar id, event id) per change, for the changes feed
        self.gone: dict[str, dict[str, dict]] = {}  # deleted events, as the feed shows them
        self.clock = 0
        self.zone = "America/New_York"

    def touch(self, calendar_id: str, event_id: str) -> None:
        """A change, as Google notes it: in the feed, with an updated time later than any before."""
        self.clock += 1
        event = self.events[calendar_id].get(event_id)
        if event is not None:
            event["updated"] = f"2030-01-01T00:00:{self.clock:02d}.000Z"
        self.log.append((calendar_id, event_id))

    def edit(self, calendar_id: str, event_id: str, **change) -> None:
        """The person changes an event in Google Calendar."""
        self.events[calendar_id][event_id].update(change)
        self.touch(calendar_id, event_id)

    def remove(self, calendar_id: str, event_id: str) -> None:
        """The person deletes an event in Google Calendar."""
        self.gone.setdefault(calendar_id, {})[event_id] = self.events[calendar_id].pop(event_id)
        self.touch(calendar_id, event_id)

    def handler(self, request: httpx2.Request) -> httpx2.Response:
        url = request.url
        self.calls.append(f"{request.method} {url.path}")
        if url.host == "oauth2.googleapis.com" and url.path == "/token":
            form = parse_qs(request.content.decode())
            assert form["client_id"] == ["id"] and form["client_secret"] == ["secret"]
            if form["grant_type"] == ["authorization_code"]:
                challenge = self.codes.pop(form["code"][0], None)
                if challenge is None or gcal_challenge(form["code_verifier"][0]) != challenge:
                    return httpx2.Response(400, json={"error": "invalid_grant"})
                return httpx2.Response(200, json={"access_token": "access-1", "refresh_token": "refresh-1",
                                                  "expires_in": 3600, "scope": self.scope})
            if form["refresh_token"][0] not in self.refresh_tokens:
                return httpx2.Response(400, json={"error": "invalid_grant"})
            return httpx2.Response(200, json={"access_token": "access-1", "expires_in": 3600})
        if url.host == "oauth2.googleapis.com" and url.path == "/revoke":
            token = parse_qs(request.content.decode())["token"][0]
            self.revoked.append(token)
            self.refresh_tokens.discard(token)
            return httpx2.Response(200)
        assert url.host == "www.googleapis.com"
        assert request.headers["authorization"] == "Bearer access-1"
        path = url.path.removeprefix("/calendar/v3")
        if path == "/users/me/calendarList/primary":
            return httpx2.Response(200, json={"id": "me@example.com"})
        if path.startswith("/users/me/calendarList/"):
            calendar_id = path.removeprefix("/users/me/calendarList/")
            return httpx2.Response(200, json={"id": calendar_id}) if calendar_id in self.events else (
                httpx2.Response(404, json={"error": {"errors": [{"reason": "notFound"}]}}))
        if path == "/users/me/calendarList":
            assert url.params["minAccessRole"] == "owner"
            items = [{"id": cid, **cal} for cid, cal in self.calendars.items() if cal["accessRole"] == "owner"]
            return httpx2.Response(200, json={"items": items})
        parts = path.split("/")  # "", "calendars", id, "events", [event id]
        calendar_id, events = parts[2], self.events.get(parts[2])
        if events is None:
            return httpx2.Response(404, json={"error": {"errors": [{"reason": "notFound"}]}})
        if len(parts) == 4 and request.method == "GET" and "privateExtendedProperty" not in url.params:
            # Google leaves deleted events out of a full listing without showDeleted, and wants the same
            # parameters on every request of a sync token's chain: Taskly always asks for them.
            assert url.params.get("showDeleted") == "true"
            since = int(url.params.get("syncToken", "-1"))
            if since > len(self.log):
                return httpx2.Response(410, json={"error": {"errors": [{"reason": "fullSyncRequired"}]}})
            if since < 0:
                items = [{"id": eid, **e} for eid, e in events.items()]
            else:
                ids = dict.fromkeys(eid for cid, eid in self.log[since:] if cid == calendar_id)
                items = [{"id": eid, **events[eid]} if eid in events else {"id": eid, "status": "cancelled"} for eid in ids]
            return httpx2.Response(200, json={"items": items, "nextSyncToken": str(len(self.log)), "timeZone": self.zone})
        if len(parts) == 4 and request.method == "GET":
            key, value = url.params["privateExtendedProperty"].split("=", 1)
            found = [{"id": eid, **e} for eid, e in events.items()
                     if e.get("extendedProperties", {}).get("private", {}).get(key) == value]
            return httpx2.Response(200, json={"items": found[:1]})
        if len(parts) == 4 and request.method == "POST":
            self.next_id += 1
            event_id = f"ev{self.next_id}"
            events[event_id] = json.loads(request.content)
            self.touch(calendar_id, event_id)
            return httpx2.Response(200, json={"id": event_id, **events[event_id]})
        event_id = parts[4]
        if event_id not in events:
            return httpx2.Response(410, json={"error": {"errors": [{"reason": "deleted"}]}})
        if request.method == "PUT":
            events[event_id] = json.loads(request.content)
            self.touch(calendar_id, event_id)
            return httpx2.Response(200, json={"id": event_id, **events[event_id]})
        if request.method == "DELETE":
            del events[event_id]
            self.touch(calendar_id, event_id)
            return httpx2.Response(204)
        raise AssertionError(f"unexpected {request.method} {url}")

    def sign_in(self, authorize_url: str) -> tuple[str, str]:
        """What Google's page does when the person allows: (state, code)."""
        query = parse_qs(urlsplit(authorize_url).query)
        assert query["scope"] == [GRANTED] and query["code_challenge_method"] == ["S256"]
        assert query["access_type"] == ["offline"] and query["redirect_uri"] == ["http://testserver/api/google/callback"]
        code = f"code-{len(self.codes)}"
        self.codes[code] = query["code_challenge"][0]
        return query["state"][0], code

    def only(self, calendar_id="me@example.com") -> dict:
        (event,) = self.events[calendar_id].values()
        return event


def gcal_challenge(verifier: str) -> str:
    return base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()


KEY = Fernet.generate_key().decode()


@pytest.fixture
def settings(tmp_path):
    return make_settings(tmp_path, google_client_id="id", google_client_secret="secret", google_token_key=KEY,
                         google_worker=False)


@pytest.fixture
def fake():
    return FakeGoogle()


@pytest.fixture
def app(settings, fake):
    app = create_app(settings)
    app.state.google = gcal.Google("id", "secret", transport=httpx2.MockTransport(fake.handler))
    return app


def connect(client, fake) -> None:
    response = client.post("/api/google/connect")
    assert response.status_code == 200, response.text
    state, code = fake.sign_in(response.json()["url"])
    response = client.get("/api/google/callback", params={"state": state, "code": code}, follow_redirects=False)
    assert response.status_code == 303
    assert response.headers["location"] == "/?google=connected"


def sync(app, settings) -> int:
    return calendar_sync.Syncer(settings.db_path, app.state.google, KEY).run_once()


def dated(client, list_id, title="Dentist", **fields) -> dict:
    body = {"id": str(uuid.uuid4()), "list_id": list_id, "title": title, "due_date": "2026-12-22", **fields}
    response = client.post("/api/tasks", json=body)
    assert response.status_code == 201, response.text
    return response.json()


def test_without_google_settings_the_feature_is_off(tmp_path):
    settings = make_settings(tmp_path)
    add_user(settings, "maria")
    with TestClient(create_app(settings)) as client:
        login(client, "maria")
        assert client.get("/api/google").json()["available"] is False
        assert client.post("/api/google/connect").status_code == 404


def test_connecting_keeps_the_token_encrypted_and_away_from_the_page(client, fake, settings):
    connect(client, fake)
    answer = client.get("/api/google")
    assert answer.json() == {
        "available": True, "connected": True, "email": "me@example.com", "problem": None, "lists": [],
        "my_lists": [{"id": answer.json()["quest_list"], "name": "Quests"}], "quest_list": answer.json()["quest_list"],
        "calendars": [{"id": "me@example.com", "name": "me@example.com", "primary": True},
                      {"id": "work#1@group.calendar.google.com", "name": "Work", "primary": False}]}
    assert "refresh-1" not in answer.text and "access-1" not in answer.text
    with closing(db.connect(settings.db_path)) as conn:
        stored = conn.execute("SELECT refresh_token, site FROM google_accounts").fetchone()
    assert "refresh-1" not in stored["refresh_token"]
    assert calendar_sync.unseal(KEY, stored["refresh_token"]) == "refresh-1"
    assert stored["site"] == "http://testserver"


def test_a_sign_in_state_is_single_use_and_belongs_to_its_user(app, client, fake, settings):
    state, code = fake.sign_in(client.post("/api/google/connect").json()["url"])
    add_user(settings, "jon")
    other = TestClient(app)
    login(other, "jon")
    stolen = other.get("/api/google/callback", params={"state": state, "code": code}, follow_redirects=False)
    assert stolen.headers["location"] == "/?google=expired"
    again = client.get("/api/google/callback", params={"state": state, "code": code}, follow_redirects=False)
    assert again.headers["location"] == "/?google=expired"  # jon's try used it up
    assert client.get("/api/google").json()["connected"] is False


def test_the_callback_needs_a_login_and_the_connect_a_same_site_page(anon, client):
    assert anon.get("/api/google/callback", params={"state": "x", "code": "y"}).status_code == 401
    assert client.post("/api/google/connect", headers={"Origin": "https://evil.example"}).status_code == 403


def test_declining_or_unticking_a_permission_connects_nothing(client, fake):
    state, _ = fake.sign_in(client.post("/api/google/connect").json()["url"])
    declined = client.get("/api/google/callback", params={"state": state, "error": "access_denied"}, follow_redirects=False)
    assert declined.headers["location"] == "/?google=declined"

    fake.scope = gcal.SCOPES[1]  # only the calendar names
    state, code = fake.sign_in(client.post("/api/google/connect").json()["url"])
    partial = client.get("/api/google/callback", params={"state": state, "code": code}, follow_redirects=False)
    assert partial.headers["location"] == "/?google=scopes"
    assert fake.revoked == ["refresh-1"]
    assert client.get("/api/google").json()["connected"] is False


def test_choosing_a_calendar(app, client, fake, settings):
    groceries = new_list(client)
    url = f"/api/google/lists/{groceries['id']}"
    assert client.put(url, json={"calendar_id": "me@example.com"}).status_code == 409  # not connected yet
    connect(client, fake)
    fake.calendars["shared@example.com"] = {"summary": "Family", "accessRole": "writer"}
    assert client.put(url, json={"calendar_id": "shared@example.com"}).status_code == 422  # not theirs
    assert client.put(f"/api/google/lists/{uuid.uuid4()}", json={"calendar_id": "me@example.com"}).status_code == 404
    add_user(settings, "jon")
    other = TestClient(app)
    login(other, "jon")
    assert other.put(url, json={"calendar_id": "me@example.com"}).status_code == 404  # not a member
    assert client.put(url, json={"calendar_id": "work#1@group.calendar.google.com", "send_notes": True}).status_code == 204
    assert client.get("/api/google").json()["lists"] == [
        {"list_id": groceries["id"], "calendar_id": "work#1@group.calendar.google.com", "calendar_name": "Work",
         "send_notes": True}]


def test_the_status_names_every_list_to_map(app, client, fake, settings):
    connect(client, fake)
    groceries = new_list(client)
    answer = client.get("/api/google").json()["my_lists"]
    assert {"id": groceries["id"], "name": groceries["name"]} in answer
    assert [entry["name"].lower() for entry in answer] == sorted(entry["name"].lower() for entry in answer)
    add_user(settings, "jon")
    other = TestClient(app)
    login(other, "jon")
    assert groceries["id"] not in [entry["id"] for entry in other.get("/api/google").json()["my_lists"]]


def test_tasks_with_a_due_date_become_events_and_stay_current(app, client, fake, settings):
    connect(client, fake)
    home = new_list(client, "Home")
    client.put(f"/api/google/lists/{home['id']}", json={"calendar_id": "me@example.com"})
    new_task(client, home["id"], "No date")  # stays in Taskly
    task = dated(client, home["id"], notes="Private: insurance number")

    assert sync(app, settings) == 1
    event = fake.only()
    event.pop("updated")  # Google's own
    assert event == {
        "summary": "Dentist", "description": "http://testserver/",
        "start": {"date": "2026-12-22"}, "end": {"date": "2026-12-23"},
        "transparency": "transparent", "reminders": {"useDefault": True},
        "source": {"title": "Taskly", "url": "http://testserver/"},
        "extendedProperties": {"private": {"tasklyTask": task["id"]}}}

    fake.calls.clear()
    assert sync(app, settings) == 0
    assert fake.calls == []  # nothing changed, nothing sent (and Google's changes were read moments ago)

    client.patch(f"/api/tasks/{task['id']}", json={"due_date": "2026-03-08", "due_time": "01:45",
                                                  "due_zone": "America/New_York"})
    assert sync(app, settings) == 1
    event = fake.only()
    # 30 minutes later, across the night the clocks go forward
    assert event["start"] == {"dateTime": "2026-03-08T01:45:00-05:00", "timeZone": "America/New_York"}
    assert event["end"] == {"dateTime": "2026-03-08T03:15:00-04:00", "timeZone": "America/New_York"}

    client.patch(f"/api/tasks/{task['id']}", json={"status": "done"})
    sync(app, settings)
    assert fake.only()["summary"] == "\u2713 Dentist"
    assert fake.only()["reminders"] == {"useDefault": False, "overrides": []}

    client.patch(f"/api/tasks/{task['id']}", json={"due_date": None})
    sync(app, settings)
    assert fake.events["me@example.com"] == {}


def test_notes_go_only_where_the_list_says_so(app, client, fake, settings):
    connect(client, fake)
    home = new_list(client, "Home")
    client.put(f"/api/google/lists/{home['id']}", json={"calendar_id": "me@example.com", "send_notes": True})
    dated(client, home["id"], notes="Bring the card")
    sync(app, settings)
    assert fake.only()["description"] == "Bring the card\n\nhttp://testserver/"


def test_events_go_when_their_task_list_or_choice_does(app, client, fake, settings):
    connect(client, fake)
    home, work = new_list(client, "Home"), new_list(client, "Work")
    client.put(f"/api/google/lists/{home['id']}", json={"calendar_id": "me@example.com"})
    client.put(f"/api/google/lists/{work['id']}", json={"calendar_id": "me@example.com"})
    gone = dated(client, home["id"], "Gone")
    dated(client, home["id"], "Moves")
    dated(client, work["id"], "Work thing")
    sync(app, settings)
    assert len(fake.events["me@example.com"]) == 3

    assert client.delete(f"/api/tasks/{gone['id']}").status_code == 204
    sync(app, settings)
    assert sorted(e["summary"] for e in fake.events["me@example.com"].values()) == ["Moves", "Work thing"]

    client.put(f"/api/google/lists/{home['id']}", json={"calendar_id": "work#1@group.calendar.google.com"})
    sync(app, settings)
    assert [e["summary"] for e in fake.events["me@example.com"].values()] == ["Work thing"]
    assert fake.only("work#1@group.calendar.google.com")["summary"] == "Moves"

    client.put(f"/api/google/lists/{home['id']}", json={"calendar_id": None})
    assert client.delete(f"/api/lists/{work['id']}").status_code == 204
    sync(app, settings)
    assert fake.events == {"me@example.com": {}, "work#1@group.calendar.google.com": {}}


def task_of(client, task_id) -> dict:
    return next(t for l in client.get("/api/sync").json()["lists"] for t in l["tasks"] if t["id"] == task_id)


@pytest.fixture
def look_always(monkeypatch):
    monkeypatch.setattr(calendar_sync, "LOOK_EVERY", 0.0)  # read Google's changes on every pass


def synced_home(app, client, fake, settings, calendar="me@example.com", **fields):
    connect(client, fake)
    home = new_list(client, "Home")
    client.put(f"/api/google/lists/{home['id']}", json={"calendar_id": calendar})
    task = dated(client, home["id"], **fields)
    sync(app, settings)
    (event_id,) = fake.events[calendar]
    return task, event_id


def test_an_event_deleted_in_google_takes_the_tasks_due_date(app, client, fake, settings, look_always):
    task, event_id = synced_home(app, client, fake, settings, repeat="FREQ=WEEKLY")
    fake.remove("me@example.com", event_id)
    sync(app, settings)
    after = task_of(client, task["id"])
    assert after["due_date"] is None and after["repeat"] is None and after["title"] == "Dentist"  # the task stays
    assert fake.events["me@example.com"] == {}  # and isn't put back
    client.patch(f"/api/tasks/{task['id']}", json={"due_date": "2026-12-24"})
    sync(app, settings)
    assert fake.only()["start"] == {"date": "2026-12-24"}  # dated again: a new event


def test_an_event_deleted_before_its_change_was_read_still_takes_the_due_date(app, client, fake, settings):
    task, event_id = synced_home(app, client, fake, settings)
    fake.remove("me@example.com", event_id)
    client.patch(f"/api/tasks/{task['id']}", json={"title": "Dentist at 9"})
    sync(app, settings)  # Google's changes were read moments ago: the update finds the event gone
    assert task_of(client, task["id"])["due_date"] is None
    assert fake.events["me@example.com"] == {}


def test_a_former_members_calendar_changes_nothing_on_the_list(app, client, fake, settings, look_always):
    task, event_id = synced_home(app, client, fake, settings)
    with closing(db.connect(settings.db_path)) as conn, conn:  # as if taken off the list (the owner can't be, so straight in the database)
        conn.execute("DELETE FROM list_members WHERE list_id = ?", (task["list_id"],))
    fake.edit("me@example.com", event_id, summary="Renamed by someone gone")
    sync(app, settings)
    with closing(db.connect(settings.db_path)) as conn:
        row = conn.execute("SELECT title, due_date FROM tasks WHERE id = ?", (task["id"],)).fetchone()
    assert (row["title"], row["due_date"]) == ("Dentist", "2026-12-22")
    assert fake.events["me@example.com"] == {}  # and the stale event goes


def test_a_change_in_google_comes_back_to_the_task(app, client, fake, settings, look_always):
    task, event_id = synced_home(app, client, fake, settings)
    fake.edit("me@example.com", event_id, summary="Dentist, bring the card",
              start={"dateTime": "2026-12-23T15:30:00-05:00", "timeZone": "America/New_York"},
              end={"dateTime": "2026-12-23T16:30:00-05:00", "timeZone": "America/New_York"})
    sync(app, settings)
    after = task_of(client, task["id"])
    assert (after["title"], after["due_date"], after["due_time"], after["due_zone"]) == (
        "Dentist, bring the card", "2026-12-23", "15:30", "America/New_York")
    # Taskly then puts its own shape back (30 minutes), which isn't read as another change.
    assert fake.only()["end"]["dateTime"] == "2026-12-23T16:00:00-05:00"
    fake.calls.clear()
    sync(app, settings)
    assert not [c for c in fake.calls if not c.startswith("GET")]

    # Made all-day in Google: the time goes. A time set in a zone of the calendar's own.
    fake.edit("me@example.com", event_id, start={"date": "2026-12-26"}, end={"date": "2026-12-27"})
    sync(app, settings)
    assert (task_of(client, task["id"])["due_date"], task_of(client, task["id"])["due_time"]) == ("2026-12-26", None)
    fake.edit("me@example.com", event_id, start={"dateTime": "2026-12-27T14:00:00Z"}, end={"dateTime": "2026-12-27T15:00:00Z"})
    sync(app, settings)
    after = task_of(client, task["id"])
    assert (after["due_date"], after["due_time"], after["due_zone"]) == ("2026-12-27", "09:00", "America/New_York")


def test_each_side_keeps_its_own_change_and_the_later_one_wins_a_field_both_changed(app, client, fake, settings, look_always):
    task, event_id = synced_home(app, client, fake, settings)
    # Google moves the day; Taskly renames: both stay.
    fake.edit("me@example.com", event_id, start={"date": "2026-12-28"}, end={"date": "2026-12-29"})
    client.patch(f"/api/tasks/{task['id']}", json={"title": "Dentist (cleaning)"})
    sync(app, settings)
    after = task_of(client, task["id"])
    assert (after["title"], after["due_date"]) == ("Dentist (cleaning)", "2026-12-28")
    assert fake.only()["summary"] == "Dentist (cleaning)" and fake.only()["start"] == {"date": "2026-12-28"}
    # Both rename: Google's is later here (its clock is ahead), so it wins.
    client.patch(f"/api/tasks/{task['id']}", json={"title": "Taskly's name"})
    fake.edit("me@example.com", event_id, summary="Google's name")
    sync(app, settings)
    assert task_of(client, task["id"])["title"] == "Google's name"


def test_a_done_tasks_check_mark_and_events_not_from_taskly_are_left_alone(app, client, fake, settings, look_always):
    task, event_id = synced_home(app, client, fake, settings)
    client.patch(f"/api/tasks/{task['id']}", json={"done": True})
    sync(app, settings)
    assert fake.only()["summary"] == "\u2713 Dentist"
    fake.events["me@example.com"]["mine"] = {"summary": "Lunch", "start": {"date": "2026-12-22"}}
    fake.touch("me@example.com", "mine")
    fake.edit("me@example.com", event_id, description="a note in Google")
    sync(app, settings)
    after = task_of(client, task["id"])
    assert (after["title"], after["done"]) == ("Dentist", True)
    assert len(client.get("/api/sync").json()["lists"][0]["tasks"]) == 1  # Lunch isn't imported


def test_an_event_made_before_a_pass_was_cut_short_is_reused(app, client, fake, settings):
    connect(client, fake)
    home = new_list(client, "Home")
    client.put(f"/api/google/lists/{home['id']}", json={"calendar_id": "me@example.com"})
    task = dated(client, home["id"])
    fake.events["me@example.com"]["old"] = {"summary": "Dentist",
                                            "extendedProperties": {"private": {"tasklyTask": task["id"]}}}
    sync(app, settings)
    assert list(fake.events["me@example.com"]) == ["old"]


def test_access_taken_back_at_google_shows_and_stops_the_sync(app, client, fake, settings):
    connect(client, fake)
    home = new_list(client, "Home")
    client.put(f"/api/google/lists/{home['id']}", json={"calendar_id": "me@example.com"})
    dated(client, home["id"])
    fake.refresh_tokens.clear()
    app.state.google.forget("refresh-1")
    sync(app, settings)
    status = client.get("/api/google").json()
    assert status["problem"] == "Google access was taken back. Connect again." and status["calendars"] is None
    fake.calls.clear()
    sync(app, settings)
    assert fake.calls == []  # waits for a new sign-in

    fake.refresh_tokens.add("refresh-1")
    connect(client, fake)
    assert client.get("/api/google").json()["problem"] is None
    sync(app, settings)
    assert fake.only()["summary"] == "Dentist"


def test_google_down_waits_longer_each_time(app, client, fake, settings):
    connect(client, fake)
    home = new_list(client, "Home")
    client.put(f"/api/google/lists/{home['id']}", json={"calendar_id": "me@example.com"})
    dated(client, home["id"])
    syncer = calendar_sync.Syncer(settings.db_path, app.state.google, KEY)
    working = fake.handler
    app.state.google.http._transport = httpx2.MockTransport(lambda request: httpx2.Response(503, json={"error": "x"}))
    syncer.run_once(now=1000)
    assert client.get("/api/google").json()["problem"].startswith("Google refused a change (503")
    app.state.google.http._transport = httpx2.MockTransport(working)
    syncer.run_once(now=1010)
    assert fake.events["me@example.com"] == {}  # still waiting
    syncer.run_once(now=1031)
    assert fake.only()["summary"] == "Dentist"
    assert client.get("/api/google").json()["problem"] is None


def test_disconnecting_revokes_at_google(client, fake, settings):
    connect(client, fake)
    assert client.delete("/api/google").status_code == 204
    assert fake.revoked == ["refresh-1"]
    with closing(db.connect(settings.db_path)) as conn:
        assert conn.execute("SELECT COUNT(*) FROM google_accounts").fetchone()[0] == 0
    assert client.get("/api/google").json()["connected"] is False


def test_a_password_change_disconnects_google(client, fake):
    connect(client, fake)
    assert client.post("/api/me/password", json={"current": PASSWORD, "new": "a brand new one"}).status_code == 204
    assert fake.revoked == ["refresh-1"]
    assert client.get("/api/google").json()["connected"] is False


def test_the_admin_disconnects_google_with_the_agents(client, fake, settings, monkeypatch, capsys):
    connect(client, fake)
    real = gcal.Google
    monkeypatch.setattr(gcal, "Google", lambda *args: real("id", "secret", transport=httpx2.MockTransport(fake.handler)))
    assert admin.main(["revoke-sessions", "maria"], settings=settings) == 0
    assert "Google Calendar disconnected" in capsys.readouterr().out
    assert fake.revoked == ["refresh-1"]


def test_a_changed_key_asks_for_a_new_sign_in(app, client, fake, settings):
    connect(client, fake)
    other = calendar_sync.Syncer(settings.db_path, app.state.google, Fernet.generate_key().decode())
    other.run_once()
    with closing(db.connect(settings.db_path)) as conn:
        assert calendar_sync.account(conn, 1)["problem"].startswith("gone:Taskly can't read")


def test_new_key_prints_a_fernet_key(capsys):
    assert calendar_sync.main(["new-key"]) == 0
    Fernet(capsys.readouterr().out.strip().encode())


def test_the_app_runs_the_sync_in_the_background(tmp_path, fake, monkeypatch):
    settings = make_settings(tmp_path, google_client_id="id", google_client_secret="secret", google_token_key=KEY)
    monkeypatch.setattr(calendar_sync, "EVERY", 0.01)
    ran = []
    monkeypatch.setattr(calendar_sync.Syncer, "run_once", lambda self: ran.append(1) or 0)
    with TestClient(create_app(settings)) as client:
        for _ in range(200):
            if len(ran) >= 2:
                break
            client.get("/health")
    assert len(ran) >= 2


def test_migration_17_adds_the_calendar_tables(tmp_path):
    path = str(tmp_path / "taskly.db")
    assert db.migrate(path) == len(db.MIGRATIONS)
    with closing(db.connect(path)) as conn, conn:
        conn.execute("INSERT INTO users (username, password_hash) VALUES ('maria', 'x')")
        conn.execute("INSERT INTO lists (id, name, owner_id) VALUES ('l1', 'Home', 1)")
        conn.execute("INSERT INTO google_accounts (user_id, email, refresh_token, site) VALUES (1, 'a@b', 'sealed', 'https://x')")
        conn.execute("INSERT INTO list_calendars (list_id, user_id, calendar_id, calendar_name) VALUES ('l1', 1, 'c', 'C')")
        conn.execute("INSERT INTO calendar_events (user_id, task_id, calendar_id, event_id, sent_hash) VALUES (1, 'gone', 'c', 'e', 'h')")
        conn.execute("DELETE FROM google_accounts")
        assert conn.execute("SELECT COUNT(*) FROM list_calendars").fetchone()[0] == 0
        assert conn.execute("SELECT COUNT(*) FROM calendar_events").fetchone()[0] == 0


def test_a_bad_token_key_stops_the_server_at_start(tmp_path):
    with pytest.raises(ValueError, match="new-key"):
        make_settings(tmp_path, google_client_id="id", google_client_secret="secret", google_token_key="not a key")


def test_a_server_without_google_keeps_a_connection_it_cannot_revoke(client, fake, settings):
    connect(client, fake)
    with closing(db.connect(settings.db_path)) as conn:
        assert calendar_sync.disconnect(conn, None, "", 1) is False
        assert calendar_sync.account(conn, 1) is not None  # still there for a configured server to revoke
        assert calendar_sync.disconnect(conn, client.app.state.google, KEY, 1) is True
        assert calendar_sync.account(conn, 1) is None
    assert fake.revoked == ["refresh-1"]


def test_disconnecting_while_google_is_down_ends_it_now_and_revokes_later(app, client, fake, settings):
    from datetime import datetime, timedelta, timezone
    connect(client, fake)
    working = fake.handler
    app.state.google.http._transport = httpx2.MockTransport(lambda request: httpx2.Response(503))
    assert client.delete("/api/google").status_code == 204
    assert client.get("/api/google").json()["connected"] is False  # nothing syncs from now on
    with closing(db.connect(settings.db_path)) as conn:
        (waiting,) = conn.execute("SELECT refresh_token, tries FROM google_revocations").fetchall()
        assert "refresh-1" not in waiting["refresh_token"]  # still sealed
        now = datetime.now(timezone.utc)
        google = app.state.google
        assert calendar_sync.retry_revocations(conn, google, KEY, now) == 0  # not due yet
        assert calendar_sync.retry_revocations(conn, google, KEY, now + timedelta(minutes=2)) == 0  # still down
        assert conn.execute("SELECT tries FROM google_revocations").fetchone()[0] == 2
        assert calendar_sync.retry_revocations(conn, google, KEY, now + timedelta(minutes=3)) == 0  # waits 4 now
        google.http._transport = httpx2.MockTransport(working)
        assert calendar_sync.retry_revocations(conn, google, KEY, now + timedelta(minutes=7)) == 1
        assert conn.execute("SELECT COUNT(*) FROM google_revocations").fetchone()[0] == 0
    assert fake.revoked == ["refresh-1"]


def test_a_revocation_is_given_up_after_30_days(app, client, fake, settings):
    from datetime import datetime, timedelta, timezone
    connect(client, fake)
    app.state.google.http._transport = httpx2.MockTransport(lambda request: httpx2.Response(503))
    client.delete("/api/google")
    with closing(db.connect(settings.db_path)) as conn:
        later = datetime.now(timezone.utc) + timedelta(days=31)
        calendar_sync.retry_revocations(conn, app.state.google, KEY, later)
        assert conn.execute("SELECT COUNT(*) FROM google_revocations").fetchone()[0] == 0


def test_the_sync_pass_retries_revocations(app, client, fake, settings, monkeypatch):
    connect(client, fake)
    app.state.google.http._transport = httpx2.MockTransport(lambda request: httpx2.Response(503))
    client.delete("/api/google")
    app.state.google.http._transport = httpx2.MockTransport(fake.handler)
    with closing(db.connect(settings.db_path)) as conn:
        conn.execute("UPDATE google_revocations SET next_at = '2000-01-01T00:00:00Z'")
        conn.commit()
    sync(app, settings)
    assert fake.revoked == ["refresh-1"]

WORK = "work#1@group.calendar.google.com"
DAY = "2026-12-22"


def quest_list_id(client) -> str:
    client.get("/api/game")
    [quests] = [entry for entry in client.get("/api/sync").json()["lists"] if entry["kind"] == "quests"]
    return quests["id"]


def plan(client, task_id, day=DAY):
    response = client.put(f"/api/game/days/{day}/quests/{task_id}", json={})
    assert response.status_code in (200, 204), response.text


def test_the_quests_calendar_shows_every_quest_wherever_its_task_lives(app, client, fake, settings):
    connect(client, fake)
    quests = quest_list_id(client)
    assert client.put(f"/api/google/lists/{quests}", json={"calendar_id": WORK}).status_code == 204
    chores = new_list(client, "Chores")
    sweep = new_task(client, chores["id"], "Sweep")  # no due date, on a list not synced
    plan(client, sweep["id"])
    sync(app, settings)
    event = fake.only(WORK)
    assert event["summary"] == "Sweep" and event["start"] == {"date": DAY}
    assert event["extendedProperties"]["private"]["tasklyTask"] == f"q:{sweep['id']}:{DAY}"

    # Due that day at a time: the copy takes the time.
    client.patch(f"/api/tasks/{sweep['id']}", json={"due_date": DAY, "due_time": "09:00", "due_zone": "America/New_York"})
    sync(app, settings)
    assert fake.only(WORK)["start"]["dateTime"].startswith(f"{DAY}T09:00")

    # Its own list on the same calendar: it shows once, as the list's event.
    assert client.put(f"/api/google/lists/{chores['id']}", json={"calendar_id": WORK}).status_code == 204
    sync(app, settings)
    assert fake.only(WORK)["extendedProperties"]["private"]["tasklyTask"] == sweep["id"]

    # On another calendar: both.
    assert client.put(f"/api/google/lists/{chores['id']}", json={"calendar_id": "me@example.com"}).status_code == 204
    sync(app, settings)
    assert fake.only(WORK)["summary"] == "Sweep" and fake.only("me@example.com")["summary"] == "Sweep"

    # Taken off the day: its quest copy goes, the list's event stays.
    assert client.delete(f"/api/game/days/{DAY}/quests/{sweep['id']}").status_code in (200, 204)
    sync(app, settings)
    assert fake.events[WORK] == {} and fake.only("me@example.com")["summary"] == "Sweep"


def test_a_quest_on_a_list_the_user_left_is_no_longer_sent(app, client, fake, settings):
    connect(client, fake)
    quests = quest_list_id(client)
    client.put(f"/api/google/lists/{quests}", json={"calendar_id": WORK})
    chores = new_list(client, "Chores")
    sweep = new_task(client, chores["id"], "Sweep")
    plan(client, sweep["id"])
    sync(app, settings)
    assert fake.only(WORK)["summary"] == "Sweep"
    with closing(db.connect(settings.db_path)) as conn, conn:  # as if taken off the list
        conn.execute("DELETE FROM list_members WHERE list_id = ?", (chores["id"],))
    sync(app, settings)
    assert fake.events[WORK] == {}


def test_without_a_calendar_for_quests_no_copies_are_made(app, client, fake, settings):
    connect(client, fake)
    chores = new_list(client, "Chores")
    sweep = new_task(client, chores["id"], "Sweep")
    plan(client, sweep["id"])
    sync(app, settings)
    assert all(not events for events in fake.events.values())


def test_a_google_edit_is_read_before_taskly_replaces_the_event(app, client, fake, settings):
    task, event_id = synced_home(app, client, fake, settings)  # just read: the next look is 30 s away
    fake.edit("me@example.com", event_id, summary="Dentist, bring the card")
    client.patch(f"/api/tasks/{task['id']}", json={"due_date": "2026-12-23"})
    sync(app, settings)
    after = task_of(client, task["id"])
    assert (after["title"], after["due_date"]) == ("Dentist, bring the card", "2026-12-23")
    assert fake.only()["summary"] == "Dentist, bring the card" and fake.only()["start"] == {"date": "2026-12-23"}


def test_a_deleted_calendar_leaves_the_due_dates_alone(app, client, fake, settings):
    task, _ = synced_home(app, client, fake, settings)
    del fake.events["me@example.com"]
    client.patch(f"/api/tasks/{task['id']}", json={"title": "Dentist at 9"})
    sync(app, settings)
    assert task_of(client, task["id"])["due_date"] == "2026-12-22"
    assert "gone" in client.get("/api/google").json()["problem"]
    print(client.get("/api/google").json())


def test_a_missing_calendar_found_on_update_leaves_the_due_date(app, client, fake, settings, monkeypatch):
    task, _ = synced_home(app, client, fake, settings)
    monkeypatch.setattr(calendar_sync, "read_changes", lambda *args, **kwargs: 0)  # as if read just before it went
    del fake.events["me@example.com"]
    client.patch(f"/api/tasks/{task['id']}", json={"title": "Dentist at 9"})
    sync(app, settings)
    assert task_of(client, task["id"])["due_date"] == "2026-12-22"
    assert "gone" in client.get("/api/google").json()["problem"]


def test_events_linked_by_release_1_take_nothing_from_google_the_first_time(app, client, fake, settings, look_always):
    task, event_id = synced_home(app, client, fake, settings)
    with closing(db.connect(settings.db_path)) as conn, conn:  # as release 1 left them
        conn.execute("UPDATE calendar_events SET agreed = NULL")
        conn.execute("DELETE FROM calendar_syncs")
    fake.edit("me@example.com", event_id, summary="Renamed in Google long ago")
    sync(app, settings)
    assert task_of(client, task["id"])["title"] == "Dentist"
    assert fake.only()["summary"] == "Dentist"  # Taskly's version goes back and is the agreed one
    fake.edit("me@example.com", event_id, summary="Renamed now")
    sync(app, settings)
    assert task_of(client, task["id"])["title"] == "Renamed now"


def test_a_title_starting_with_the_check_mark_keeps_it(app, client, fake, settings, look_always):
    task, event_id = synced_home(app, client, fake, settings, title="✓ Buy milk")
    fake.edit("me@example.com", event_id, start={"date": "2026-12-24"}, end={"date": "2026-12-25"})
    sync(app, settings)
    after = task_of(client, task["id"])
    assert (after["title"], after["due_date"]) == ("✓ Buy milk", "2026-12-24")


def test_an_event_that_fails_is_skipped_and_the_others_come_back(app, client, fake, settings, look_always, monkeypatch):
    task, event_id = synced_home(app, client, fake, settings)
    other = dated(client, task["list_id"], "Haircut")
    sync(app, settings)
    other_event = next(e for e in fake.events["me@example.com"] if e != event_id)
    real = calendar_sync._apply

    def apply(conn, user_id, task_id, change):
        if task_id == task["id"]:
            raise ValueError("a date Taskly can't take")
        real(conn, user_id, task_id, change)

    monkeypatch.setattr(calendar_sync, "_apply", apply)
    fake.edit("me@example.com", event_id, summary="Dentist?")
    fake.edit("me@example.com", other_event, summary="Haircut at 5")
    sync(app, settings)
    assert task_of(client, other["id"])["title"] == "Haircut at 5"
    assert task_of(client, task["id"])["title"] == "Dentist"


def test_a_crash_in_one_connection_doesnt_stop_the_pass(app, client, fake, settings, monkeypatch):
    synced_home(app, client, fake, settings)
    monkeypatch.setattr(calendar_sync, "sync_account", lambda *args, **kwargs: (_ for _ in ()).throw(RuntimeError()))
    assert sync(app, settings) == 0  # logged and waited on, not raised


def test_a_quest_on_another_day_than_its_tasks_own_event_shows_on_its_day(app, client, fake, settings):
    connect(client, fake)
    quests = quest_list_id(client)
    client.put(f"/api/google/lists/{quests}", json={"calendar_id": WORK})
    chores = new_list(client, "Chores")
    client.put(f"/api/google/lists/{chores['id']}", json={"calendar_id": WORK})
    sweep = dated(client, chores["id"], "Sweep", due_date="2026-12-28")  # due next week, a quest today
    plan(client, sweep["id"])
    sync(app, settings)
    starts = sorted(e["start"]["date"] for e in fake.events[WORK].values())
    assert starts == [DAY, "2026-12-28"]
