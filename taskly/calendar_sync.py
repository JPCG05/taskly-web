"""Taskly to Google Calendar: each list a person turns it on for puts its tasks with a due date on one of their
own calendars, and keeps them current (release 1 of docs/superpowers/specs/2026-12-20-google-calendar-design.md).

The sync is a reconcile pass, not a queue: it works out the event each task should have, and sends only
what differs from what it last sent (calendar_events.sent_hash). So every way a task changes (the page, its
offline queue, agents, a repeating task's next one, a deleted list) syncs without a hook anywhere, and a
pass that fails halfway is simply done again. A background task in the app runs a pass every few seconds.

What goes to Google is only an event's title (a check mark first once the task is done), its day or time,
and a link to Taskly; the notes only for a list with send_notes on. The refresh token is stored encrypted
with GOOGLE_TOKEN_KEY (Fernet), which lives in .env and never in the database."""

import asyncio
import hashlib
import json
import logging
import secrets
import sqlite3
import sys
import time
from contextlib import closing
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from cryptography.fernet import Fernet, InvalidToken

from . import db, lists, tasks
from .gcal import Google, GoogleError, SyncTokenGone
from .settings import Settings

log = logging.getLogger("taskly.calendar")

EVERY = 5.0  # seconds between passes
EVENT_MINUTES = 30  # a task with a time is an event this long
LOOK_EVERY = 30.0  # seconds between reading a calendar's changes (Google Calendar to Taskly)
STATE_LIFETIME = timedelta(minutes=10)
NOW = "strftime('%Y-%m-%dT%H:%M:%SZ', 'now')"
DONE_MARK = "\u2713 "  # ✓


class Problem(Exception):
    """Something the person must fix (shown on the page), not a passing failure."""


# The stored refresh token

def seal(key: str, refresh_token: str) -> str:
    return Fernet(key.encode()).encrypt(refresh_token.encode()).decode()


def unseal(key: str, sealed: str) -> str:
    try:
        return Fernet(key.encode()).decrypt(sealed.encode()).decode()
    except (InvalidToken, ValueError):
        raise Problem("Taskly can't read its Google connection any more (its key changed). Connect again.") from None


# Sign-in states: one per "Connect", single use, tied to the Taskly user who started it

def _hash(state: str) -> str:
    return hashlib.sha256(state.encode()).hexdigest()


def _stamp(moment: datetime) -> str:
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def start_sign_in(conn: sqlite3.Connection, user_id: int, verifier: str) -> str:
    state = secrets.token_urlsafe(32)
    expires = _stamp(_utcnow() + STATE_LIFETIME)
    with conn:
        conn.execute(f"DELETE FROM google_states WHERE expires_at < {NOW}")
        conn.execute("INSERT INTO google_states (state_hash, user_id, verifier, expires_at) VALUES (?, ?, ?, ?)",
                     (_hash(state), user_id, verifier, expires))
    return state


def take_sign_in(conn: sqlite3.Connection, user_id: int, state: str) -> str | None:
    """The verifier of this user's sign-in under way with this state, used up; None if there's none."""
    with conn:
        row = conn.execute(f"SELECT user_id, verifier FROM google_states WHERE state_hash = ? AND expires_at >= {NOW}",
                           (_hash(state),)).fetchone()
        conn.execute("DELETE FROM google_states WHERE state_hash = ?", (_hash(state),))
    if row is None or row["user_id"] != user_id:
        return None
    return row["verifier"]


# The connection and each list's calendar

def save_account(conn: sqlite3.Connection, key: str, user_id: int, email: str, refresh_token: str, site: str) -> str | None:
    """Store a new connection. Answers the refresh token it replaces (to revoke), if any. A different Google
    account than before starts over: its calendars aren't the old one's."""
    old = conn.execute("SELECT email, refresh_token FROM google_accounts WHERE user_id = ?", (user_id,)).fetchone()
    with conn:
        if old and old["email"] != email:
            conn.execute("DELETE FROM google_accounts WHERE user_id = ?", (user_id,))
        conn.execute(
            """INSERT INTO google_accounts (user_id, email, refresh_token, site) VALUES (?, ?, ?, ?)
               ON CONFLICT (user_id) DO UPDATE SET email = excluded.email, refresh_token = excluded.refresh_token,
                 site = excluded.site, connected_at = excluded.connected_at, problem = NULL""",
            (user_id, email, seal(key, refresh_token), site))
    if old is None:
        return None
    try:
        return unseal(key, old["refresh_token"])
    except Problem:
        return None


def account(conn: sqlite3.Connection, user_id: int) -> sqlite3.Row | None:
    return conn.execute("SELECT * FROM google_accounts WHERE user_id = ?", (user_id,)).fetchone()


def list_choices(conn: sqlite3.Connection, user_id: int) -> list[dict]:
    rows = conn.execute("SELECT list_id, calendar_id, calendar_name, send_notes FROM list_calendars WHERE user_id = ?"
                        " ORDER BY list_id", (user_id,))
    return [{"list_id": r["list_id"], "calendar_id": r["calendar_id"], "calendar_name": r["calendar_name"],
             "send_notes": bool(r["send_notes"])} for r in rows]


def my_lists(conn: sqlite3.Connection, user_id: int) -> list[dict]:
    """Every list the user is on, by name: what the page's Google Calendar window maps to calendars.
    The Quests list is made here if it isn't yet, so it can be given a calendar before the first quest."""
    lists.quest_list(conn, user_id)
    rows = conn.execute("""SELECT l.id, l.name FROM lists l JOIN list_members m ON m.list_id = l.id
                           WHERE m.user_id = ? ORDER BY l.name COLLATE NOCASE, l.id""", (user_id,))
    return [{"id": r["id"], "name": r["name"]} for r in rows]


def set_list_calendar(conn: sqlite3.Connection, user_id: int, list_id: str, calendar: dict | None, send_notes: bool) -> None:
    """calendar: {id, name}, or None to stop (the next pass deletes the list's events)."""
    with conn:
        if calendar is None:
            conn.execute("DELETE FROM list_calendars WHERE list_id = ? AND user_id = ?", (list_id, user_id))
        else:
            conn.execute(
                """INSERT INTO list_calendars (list_id, user_id, calendar_id, calendar_name, send_notes) VALUES (?, ?, ?, ?, ?)
                   ON CONFLICT (list_id, user_id) DO UPDATE SET calendar_id = excluded.calendar_id,
                     calendar_name = excluded.calendar_name, send_notes = excluded.send_notes""",
                (list_id, user_id, calendar["id"], calendar["name"], int(send_notes)))


def disconnect(conn: sqlite3.Connection, google: Google | None, key: str, user_id: int) -> bool:
    """Revoke a user's Google connection at Google, then forget it. Its events stay on the calendar, no longer
    kept current. Called by Disconnect, and wherever agents are disconnected (a password change, the admin's
    reset-password, disable-user and revoke-sessions). False if there was none, or if this server can't
    revoke it (Google isn't set up here): then the row stays, unused, so a server set up again revokes it.
    A token the key can't read any more can't be revoked by anyone here, and goes. When Google can't be
    reached, the connection still ends at once (nothing syncs any more) and its sealed token waits in
    google_revocations, which every sync pass tries again (retry_revocations) until Google confirms."""
    row = account(conn, user_id)
    if row is None or google is None or not key:
        return False
    try:
        token = unseal(key, row["refresh_token"])
    except Problem:
        token = None
    revoked = token is None or google.revoke(token)
    with conn:
        conn.execute("DELETE FROM google_accounts WHERE user_id = ?", (user_id,))
        conn.execute("DELETE FROM google_states WHERE user_id = ?", (user_id,))
        if not revoked:
            conn.execute("INSERT INTO google_revocations (refresh_token, next_at) VALUES (?, ?)",
                         (row["refresh_token"], _stamp(_utcnow() + REVOKE_WAIT)))
    if not revoked:
        log.warning("Google didn't confirm revoking user %s's access; trying again in the background", user_id)
    return True


REVOKE_WAIT = timedelta(minutes=1)  # before the first retry; doubles up to REVOKE_MAX_WAIT
REVOKE_MAX_WAIT = timedelta(hours=1)
REVOKE_GIVE_UP = timedelta(days=30)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def retry_revocations(conn: sqlite3.Connection, google: Google, key: str, now: datetime | None = None) -> int:
    """Try again to revoke the disconnected tokens that are due. Returns how many Google confirmed. One still
    refused after 30 days is given up on, with a warning: by then it can be removed by hand in the Google
    account (Security, Third-party connections)."""
    now = now or _utcnow()
    confirmed = 0
    due = conn.execute("SELECT id, refresh_token, tries, created_at FROM google_revocations WHERE next_at <= ?",
                       (_stamp(now),)).fetchall()
    for row in due:
        try:
            token = unseal(key, row["refresh_token"])
        except Problem:
            token = None
        if token is None or google.revoke(token):
            with conn:
                conn.execute("DELETE FROM google_revocations WHERE id = ?", (row["id"],))
            confirmed += token is not None
            continue
        created = datetime.strptime(row["created_at"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        if now - created >= REVOKE_GIVE_UP:
            log.warning("gave up revoking a disconnected Google token after 30 days")
            with conn:
                conn.execute("DELETE FROM google_revocations WHERE id = ?", (row["id"],))
            continue
        wait = min(REVOKE_WAIT * 2 ** row["tries"], REVOKE_MAX_WAIT)
        with conn:
            conn.execute("UPDATE google_revocations SET tries = tries + 1, next_at = ? WHERE id = ?",
                         (_stamp(now + wait), row["id"]))
    return confirmed


def _set_problem(conn: sqlite3.Connection, user_id: int, problem: str | None) -> None:
    with conn:
        conn.execute("UPDATE google_accounts SET problem = ? WHERE user_id = ?", (problem, user_id))


# The event a task should have

def event_for(task: sqlite3.Row, send_notes: bool, site: str) -> dict:
    title = (DONE_MARK if task["status"] == "done" else "") + task["title"]
    link = f"{site}/"
    description = f"{task['notes']}\n\n{link}" if send_notes and task["notes"] else link
    if task["due_time"]:
        zone = ZoneInfo(task["due_zone"])
        hour, minute = map(int, task["due_time"].split(":"))
        start = datetime.combine(date.fromisoformat(task["due_date"]), datetime.min.time()).replace(
            hour=hour, minute=minute, tzinfo=zone)
        end = (start.astimezone(ZoneInfo("UTC")) + timedelta(minutes=EVENT_MINUTES)).astimezone(zone)
        when = {"start": {"dateTime": start.isoformat(), "timeZone": task["due_zone"]},
                "end": {"dateTime": end.isoformat(), "timeZone": task["due_zone"]}}
    else:
        day = date.fromisoformat(task["due_date"])
        when = {"start": {"date": day.isoformat()}, "end": {"date": (day + timedelta(days=1)).isoformat()}}
    return {
        "summary": title,
        "description": description,
        **when,
        # A task doesn't make the person busy; reminders as the calendar's own, none once it's done.
        "transparency": "transparent",
        "reminders": {"useDefault": False, "overrides": []} if task["status"] == "done" else {"useDefault": True},
        "source": {"title": "Taskly", "url": link},
        "extendedProperties": {"private": {"tasklyTask": task["id"]}},
    }


def _fingerprint(calendar_id: str, event: dict) -> str:
    return hashlib.sha256(json.dumps([calendar_id, event], sort_keys=True).encode()).hexdigest()


# The pass

def wanted(conn: sqlite3.Connection, user_id: int, site: str) -> dict[str, tuple[str, dict]]:
    """task id → (calendar id, event) for every dated task on a list this user syncs and is still a member of."""
    rows = conn.execute(
        """SELECT t.id, t.title, t.status, t.due_date, t.due_time, t.due_zone, t.notes, c.calendar_id, c.send_notes
           FROM list_calendars c
           JOIN list_members m ON m.list_id = c.list_id AND m.user_id = c.user_id
           JOIN tasks t ON t.list_id = c.list_id
           WHERE c.user_id = ? AND t.due_date IS NOT NULL""", (user_id,)).fetchall()
    want = {row["id"]: (row["calendar_id"], event_for(row, bool(row["send_notes"]), site)) for row in rows}
    want.update(quest_events(conn, user_id, site, {(row["id"], row["calendar_id"], row["due_date"]) for row in rows}))
    return want


def quest_events(conn: sqlite3.Connection, user_id: int, site: str, listed: set[tuple[str, str, str]]) -> dict:
    """The Quests list's calendar also shows every quest of the user's days, wherever its task lives:
    "q:<task id>:<day>" → (calendar id, event), on the quest's day (at the task's time when it's due that
    day), open or done (carried, rescheduled, dropped and lapsed ones go). A task already on that calendar
    through its own list on the quest's day (listed: (task id, calendar id, due date)) shows once, as that; on
    another day (a quest carried, or a task due later planned today) the copy shows on the quest's day too."""
    target = conn.execute(
        """SELECT c.calendar_id, c.send_notes FROM list_calendars c JOIN lists l ON l.id = c.list_id
           WHERE c.user_id = ? AND l.owner_id = ? AND l.kind = 'quests'""", (user_id, user_id)).fetchone()
    if target is None:
        return {}
    rows = conn.execute(
        """SELECT d.day, t.id, t.title, t.status, t.due_date, t.due_time, t.due_zone, t.notes
           FROM day_quests q JOIN days d ON d.id = q.day_id JOIN tasks t ON t.id = q.task_id
           JOIN list_members m ON m.list_id = t.list_id AND m.user_id = d.user_id
           WHERE d.user_id = ? AND (q.outcome IS NULL OR q.outcome = 'done')""", (user_id,))
    found = {}
    for row in rows:
        if (row["id"], target["calendar_id"], row["day"]) in listed:
            continue
        same_day = row["due_date"] == row["day"]
        key = f"q:{row['id']}:{row['day']}"
        copy = {"id": key, "title": row["title"], "status": row["status"], "notes": row["notes"], "due_date": row["day"],
                "due_time": row["due_time"] if same_day else None, "due_zone": row["due_zone"] if same_day else None}
        found[key] = (target["calendar_id"], event_for(copy, bool(target["send_notes"]), site))
    return found


# Google Calendar to Taskly (release 2)

def fields_of(event: dict, calendar_zone: str | None = None) -> dict:
    """What an event says about its task: {title, date, time, zone}. The check mark Taskly puts on a done
    task's title isn't part of it. A time comes back in the event's zone, else the calendar's (else UTC);
    all-day has none. A task's own event_for gives the same fields back, which is what `agreed` stores."""
    title = (event.get("summary") or "").removeprefix(DONE_MARK).strip()
    start = event.get("start") or {}
    if "date" in start:
        return {"title": title, "date": start["date"], "time": None, "zone": None}
    zone = start.get("timeZone") or calendar_zone or "UTC"
    try:
        local = datetime.fromisoformat(start["dateTime"].replace("Z", "+00:00")).astimezone(ZoneInfo(zone))
    except (KeyError, ValueError, LookupError):
        return {"title": title, "date": None, "time": None, "zone": None}
    return {"title": title, "date": local.date().isoformat(), "time": local.strftime("%H:%M"), "zone": zone}


def _task_fields(task: sqlite3.Row) -> dict:
    """The task's side, read as fields_of reads its event (a title starting with the check mark loses it on
    both sides, so it never looks changed)."""
    return {"title": task["title"].removeprefix(DONE_MARK).strip(), "date": task["due_date"], "time": task["due_time"], "zone": task["due_zone"]}


def _moment(text: str | None) -> datetime:
    try:
        return datetime.fromisoformat((text or "").replace("Z", "+00:00"))
    except ValueError:
        return datetime.min.replace(tzinfo=timezone.utc)


def merge(google: dict, agreed: dict, taskly: dict, google_newer: bool) -> dict:
    """The changes to make to the task: a field Google changed since they agreed and Taskly didn't is
    Google's; one both changed goes to the later change. The day, time and zone move as one."""
    change = {}
    for group in (("title",), ("date", "time", "zone")):
        theirs = [google[f] for f in group]
        if theirs == [agreed.get(f) for f in group]:
            continue  # Google didn't change it (or it's Taskly's own change coming back)
        if [taskly[f] for f in group] == [agreed.get(f) for f in group] or google_newer:
            change.update(zip(group, theirs))
    if not change.get("title", "x"):
        change.pop("title")  # an event with no title leaves the task's
    if "date" in change and change["date"] is None:
        for f in ("date", "time", "zone"):
            change.pop(f)  # an event Taskly can't read the day of
    return change


def _apply(conn: sqlite3.Connection, user_id: int, task_id: str, change: dict) -> None:
    given = {}
    if "title" in change:
        given["title"] = change["title"][:500]
    if "date" in change:
        given.update(due_date=change["date"], due_time=change["time"], due_zone=change["zone"] if change["time"] else None)
    tasks.update_task(conn, task_id, user_id, **given)


def _gone_in_google(conn: sqlite3.Connection, user_id: int, task_id: str) -> None:
    """An event deleted in Google Calendar takes away its task's due date (and so its repeat), never the
    task: deleting a task is for everyone on its list, and for good."""
    task = conn.execute("SELECT due_date FROM tasks WHERE id = ?", (task_id,)).fetchone()
    if task is not None and task["due_date"] is not None:
        tasks.update_task(conn, task_id, user_id, due_date=None)
    with conn:
        conn.execute("DELETE FROM calendar_events WHERE user_id = ? AND task_id = ?", (user_id, task_id))


def _still_synced(conn: sqlite3.Connection, user_id: int, calendar_id: str, task_id: str) -> bool:
    """Whether the task is on a list this user is still a member of and sends to this calendar, so a change
    made in Google may come back to it (a former member's stale event must not change a shared task)."""
    return conn.execute(
        """SELECT 1 FROM tasks t
           JOIN list_members m ON m.list_id = t.list_id AND m.user_id = ?
           JOIN list_calendars c ON c.list_id = t.list_id AND c.user_id = m.user_id AND c.calendar_id = ?
           WHERE t.id = ?""", (user_id, calendar_id, task_id)).fetchone() is not None


def _read_event(conn: sqlite3.Connection, user_id: int, calendar_id: str, event: dict, zone: str | None) -> int:
    """One changed event from Google: 1 if it changed its task."""
    # Found by the event's id (a deleted one comes back as little more than its id and status).
    link = conn.execute("SELECT task_id, agreed FROM calendar_events WHERE user_id = ? AND calendar_id = ?"
                        " AND event_id = ?", (user_id, calendar_id, event.get("id"))).fetchone()
    if link is None or link["task_id"].startswith("q:"):
        return 0  # not one of ours, one Taskly itself removed, or a quest's copy (one way only)
    task_id = link["task_id"]
    if not _still_synced(conn, user_id, calendar_id, task_id):
        return 0  # no longer a member of its list, or the list left this calendar: the pass removes the event
    if event.get("status") == "cancelled":
        _gone_in_google(conn, user_id, task_id)
        return 1
    task = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    if task is None:
        return 0  # gone: the pass deletes its event
    if link["agreed"] is None:
        # Linked by release 1, which kept no record of what was agreed: nothing tells a change made in Google
        # from one Taskly hasn't sent yet, so nothing comes back this once. Taskly's version is sent again
        # (no sent_hash) and becomes the agreed one.
        with conn:
            conn.execute("UPDATE calendar_events SET agreed = ?, sent_hash = '' WHERE user_id = ? AND task_id = ?",
                         (json.dumps(fields_of(event, zone)), user_id, task_id))
        return 0
    change = merge(fields_of(event, zone), json.loads(link["agreed"]), _task_fields(task),
                   _moment(event.get("updated")) > _moment(task["updated_at"]))
    if not change:
        return 0
    _apply(conn, user_id, task_id, change)
    return 1


def read_changes(conn: sqlite3.Connection, google: Google, token: str, user_id: int, now: datetime | None = None,
                 force: frozenset[str] | set[str] = frozenset()) -> int:
    """Google Calendar to Taskly: for each calendar the user's lists go to, at most every LOOK_EVERY
    seconds, the events changed since last time. Only events Taskly made for a list's task count (not the
    Quests calendar's copies of quests from other lists, nor events made in Google). Returns how many
    tasks changed. A calendar in force is read now whatever LOOK_EVERY says: Taskly is about to replace one
    of its events, and an edit made in Google since the last read would otherwise be overwritten unseen.
    An event whose change can't be applied is logged and skipped, so one can't hold up the rest."""
    now = now or datetime.now(timezone.utc)
    calendars = [r[0] for r in conn.execute(
        "SELECT DISTINCT calendar_id FROM list_calendars WHERE user_id = ? ORDER BY calendar_id", (user_id,))]
    changed = 0
    for calendar_id in calendars:
        mark = conn.execute("SELECT sync_token, checked_at FROM calendar_syncs WHERE user_id = ? AND calendar_id = ?",
                            (user_id, calendar_id)).fetchone()
        if (calendar_id not in force and mark is not None and mark["checked_at"]
                and (now - _moment(mark["checked_at"])).total_seconds() < LOOK_EVERY):
            continue
        sync_token = mark["sync_token"] if mark else None
        try:
            events, next_token, zone = google.changes(token, calendar_id, sync_token)
        except SyncTokenGone:
            events, next_token, zone = google.changes(token, calendar_id, None)
        for event in events:
            try:
                changed += _read_event(conn, user_id, calendar_id, event, zone)
            except Exception as error:  # noqa: BLE001: one event mustn't stop the calendar, nor everyone's sync
                if conn.in_transaction:
                    conn.rollback()
                log.warning("calendar sync for user %s: an event's change was skipped (%s)", user_id, type(error).__name__)
        with conn:
            conn.execute(f"""INSERT INTO calendar_syncs (user_id, calendar_id, sync_token, checked_at) VALUES (?, ?, ?, ?)
                             ON CONFLICT (user_id, calendar_id) DO UPDATE SET sync_token = excluded.sync_token,
                             checked_at = excluded.checked_at""",
                         (user_id, calendar_id, next_token, _stamp(now)))
    return changed


def sync_account(conn: sqlite3.Connection, google: Google, key: str, user_id: int, now: datetime | None = None) -> int:
    """One pass for one connection: Google's changes first, then Taskly's. Returns how many events and tasks
    it changed. Raises GoogleError or Problem."""
    row = account(conn, user_id)
    if row is None:
        return 0
    token = unseal(key, row["refresh_token"])

    def links() -> dict:
        return {r["task_id"]: r for r in conn.execute(
            "SELECT task_id, calendar_id, event_id, sent_hash FROM calendar_events WHERE user_id = ?", (user_id,))}

    # Calendars whose events Taskly is about to replace are read first, whenever they were last read: an
    # update replaces the whole event, so an edit made in Google meanwhile must have come back to its task.
    want, have = wanted(conn, user_id, row["site"]), links()
    replacing = {calendar_id for task_id, (calendar_id, event) in want.items()
                 if (link := have.get(task_id)) is not None and link["calendar_id"] == calendar_id
                 and link["sent_hash"] != _fingerprint(calendar_id, event)}
    changed = read_changes(conn, google, token, user_id, now, force=replacing)
    want, have = wanted(conn, user_id, row["site"]), links()

    for task_id, link in have.items():  # events whose task is gone, undated, or no longer on a synced list
        if task_id in want and want[task_id][0] == link["calendar_id"]:
            continue
        google.delete_event(token, link["calendar_id"], link["event_id"])
        with conn:
            conn.execute("DELETE FROM calendar_events WHERE user_id = ? AND task_id = ?", (user_id, task_id))
        changed += 1

    for task_id, (calendar_id, event) in want.items():
        fingerprint = _fingerprint(calendar_id, event)
        link = have.get(task_id)
        if link is not None and link["calendar_id"] == calendar_id:
            if link["sent_hash"] == fingerprint:
                continue
            event_id = link["event_id"]
            if not google.update_event(token, calendar_id, event_id, event):
                if not google.has_calendar(token, calendar_id):
                    raise GoogleError(404, "notFound")  # the calendar is gone, not the event: the dates stay
                if not task_id.startswith("q:"):
                    # Deleted in Google Calendar before its change was read: the task loses its due date.
                    _gone_in_google(conn, user_id, task_id)
                    changed += 1
                    continue
                event_id = google.insert_event(token, calendar_id, event)  # a quest's copy comes back
        else:
            # A new event, unless an earlier pass made one and stopped before it could note it.
            event_id = google.find_event(token, calendar_id, task_id)
            if event_id is None or not google.update_event(token, calendar_id, event_id, event):
                event_id = google.insert_event(token, calendar_id, event)
        with conn:
            conn.execute(
                f"""INSERT INTO calendar_events (user_id, task_id, calendar_id, event_id, sent_hash, agreed)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT (user_id, task_id) DO UPDATE SET calendar_id = excluded.calendar_id,
                      event_id = excluded.event_id, sent_hash = excluded.sent_hash, agreed = excluded.agreed,
                      synced_at = {NOW}""",
                (user_id, task_id, calendar_id, event_id, fingerprint, json.dumps(fields_of(event))))
        changed += 1
    return changed


class Syncer:
    """Runs passes for every connection, with each one's failures kept apart: a connection that fails waits
    longer each time (up to an hour), and one whose access is gone waits for a new sign-in."""

    def __init__(self, db_path: str, google: Google, key: str):
        self.db_path = db_path
        self.google = google
        self.key = key
        self.waits: dict[int, tuple[float, float]] = {}  # user id -> (next try, last wait)

    def run_once(self, now: float | None = None) -> int:
        now = time.monotonic() if now is None else now
        changed = 0
        with closing(db.connect(self.db_path)) as conn:
            retry_revocations(conn, self.google, self.key)
            users = [r["user_id"] for r in conn.execute("SELECT user_id FROM google_accounts WHERE problem IS NULL"
                                                        " OR problem NOT LIKE 'gone:%'")]
            for user_id in users:
                next_try, last = self.waits.get(user_id, (0.0, 0.0))
                if now < next_try:
                    continue
                try:
                    changed += sync_account(conn, self.google, self.key, user_id)
                except GoogleError as error:
                    if error.gone:
                        _set_problem(conn, user_id, "gone:Google access was taken back. Connect again.")
                    else:
                        wait = min(max(last * 2, 30.0), 3600.0)
                        self.waits[user_id] = (now + wait, wait)
                        _set_problem(conn, user_id, _words(error))
                        log.warning("calendar sync for user %s: %s", user_id, error)
                    continue
                except Problem as problem:
                    _set_problem(conn, user_id, f"gone:{problem}")
                    continue
                except Exception as error:  # noqa: BLE001: one connection's bug mustn't stop everyone's sync
                    if conn.in_transaction:
                        conn.rollback()
                    wait = min(max(last * 2, 30.0), 3600.0)
                    self.waits[user_id] = (now + wait, wait)
                    log.warning("calendar sync for user %s failed (%s)", user_id, type(error).__name__)
                    continue
                self.waits.pop(user_id, None)
                if account(conn, user_id)["problem"] is not None:
                    _set_problem(conn, user_id, None)
        return changed


def _words(error: GoogleError) -> str:
    if error.status == 0:
        return "Google can't be reached right now. Taskly keeps trying."
    if error.status == 403 and error.reason in ("forbidden", "insufficientPermissions", "requiredAccessLevel"):
        return "Google refused a change on one of the calendars. Pick a calendar you own."
    if error.status == 404:
        return "A calendar Taskly writes to is gone. Pick another one."
    return f"Google refused a change ({error.status} {error.reason}). Taskly keeps trying."


def problem_text(problem: str | None) -> str | None:
    """What the page shows."""
    if problem is None:
        return None
    return problem.removeprefix("gone:")


async def run(syncer: Syncer) -> None:
    """The app's background task: a pass every EVERY seconds, in a thread (sqlite3 and HTTP block)."""
    while True:
        try:
            await asyncio.to_thread(syncer.run_once)
        except Exception:  # a bug must not end the loop for good
            log.exception("calendar sync pass failed")
        await asyncio.sleep(EVERY)


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if argv == ["new-key"]:
        print(Fernet.generate_key().decode())
        return 0
    if argv == ["sync"]:
        settings = Settings()
        google = Google(settings.google_client_id, settings.google_client_secret)
        print(f"{Syncer(settings.db_path, google, settings.google_token_key).run_once()} events changed")
        return 0
    print("usage: python -m taskly.calendar_sync new-key | sync", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
