"""Reminders as notifications on the user's devices (Web Push), and the loop that sends them.

A device turns reminders on from the page: the browser gives it a push subscription (an address at its
push service, Google's for Chrome, Microsoft's for Edge, plus two keys), which the page stores here. The
server signs each push with its own VAPID key pair, made on first use and kept in the database
(`server_keys`), so a deploy or a backup carries it and devices stay subscribed.

Three kinds, each one switch in `reminder_settings` (all on by default):
- due: a task with a due time, when its moment comes, to every member of its list.
- morning: one summary at `morning_at` in the user's zone, of open tasks due today or overdue and the day's quests.
- debrief: at the Quest's `debrief_at`, if the day was planned and is still open (not when `nudges` is off).
  On Sundays it tells of the week's recap too, also with no day to close.

The loop runs every TICK seconds in the app (one process). Each reminder is recorded in `reminders_sent`
before it goes out, so a restart or a slow tick never sends it twice; one missed while the server was down
is dropped after its window (DUE_LATE, DAILY_LATE) instead of arriving late. Quiet hours (the Quest's
`quiet_hours`) hold everything: a due reminder in them is dropped, a morning or debrief one waits until
they end, if its window is still open."""

import asyncio
import base64
import json
import logging
import sqlite3
import zoneinfo
from contextlib import closing
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from urllib.parse import urlsplit

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

from . import db, game, recap

log = logging.getLogger("taskly.reminders")

TICK = 30  # seconds between runs
DUE_LATE = timedelta(minutes=10)  # a due reminder later than this is dropped
DAILY_LATE = timedelta(hours=3)  # the morning summary and the debrief nudge, from their time on
KEEP_SENT = timedelta(days=8)  # how long `reminders_sent` remembers
TTL = 6 * 3600  # how long a push service keeps a reminder for a device that is off (Windows: the browser closed)

# Only push services may be sent to: the server POSTs to the address a page gives it.
PUSH_HOSTS = ("fcm.googleapis.com", ".notify.windows.com", ".push.services.mozilla.com", ".push.apple.com")

DEFAULTS = {"due": True, "morning": True, "morning_at": "08:00", "debrief": True}


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def push_host_allowed(endpoint: str) -> bool:
    parts = urlsplit(endpoint)
    host = (parts.hostname or "").lower()
    return parts.scheme == "https" and parts.port in (None, 443) and any(
        host == allowed or (allowed.startswith(".") and host.endswith(allowed)) for allowed in PUSH_HOSTS)


# --- The server's VAPID key -------------------------------------------------------------------------

def vapid_private(conn: sqlite3.Connection) -> str:
    """The server's private key (P-256, raw, base64url), made on first use."""
    row = conn.execute("SELECT value FROM server_keys WHERE name = 'vapid_private'").fetchone()
    if row:
        return row["value"]
    number = ec.generate_private_key(ec.SECP256R1()).private_numbers().private_value
    with conn:
        conn.execute("INSERT OR IGNORE INTO server_keys (name, value) VALUES ('vapid_private', ?)",
                     (_b64(number.to_bytes(32, "big")),))
    return conn.execute("SELECT value FROM server_keys WHERE name = 'vapid_private'").fetchone()["value"]


def vapid_public(conn: sqlite3.Connection) -> str:
    """The public key as the page's pushManager.subscribe wants it: an uncompressed point, base64url."""
    raw = base64.urlsafe_b64decode(vapid_private(conn) + "==")
    key = ec.derive_private_key(int.from_bytes(raw, "big"), ec.SECP256R1())
    return _b64(key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))


# --- Devices and settings ---------------------------------------------------------------------------

def subscribe(conn: sqlite3.Connection, user_id: int, endpoint: str, p256dh: str, auth: str, site: str,
              time_zone: str | None) -> None:
    """Store a device's subscription. The same address again (a retry, a new key, or someone else now signed
    in on that browser) replaces it."""
    with conn:
        conn.execute(
            """INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, site, time_zone) VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh,
                   auth = excluded.auth, site = excluded.site, time_zone = excluded.time_zone""",
            (endpoint, user_id, p256dh, auth, site, time_zone))


def unsubscribe(conn: sqlite3.Connection, user_id: int, endpoint: str) -> bool:
    with conn:
        return conn.execute("DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?",
                            (endpoint, user_id)).rowcount > 0


def forget(conn: sqlite3.Connection, endpoint: str) -> None:
    """The push service says the address is gone (the device turned it off or was reset)."""
    with conn:
        conn.execute("DELETE FROM push_subscriptions WHERE endpoint = ?", (endpoint,))


def forget_user(conn: sqlite3.Connection, user_id: int) -> int:
    """Every device of the user stops getting reminders: with sessions, agents and Google, on a password
    change and the admin's log-outs (a lost phone's lock screen would show task titles). A device still in
    use signs up again on its next page load (push.renew). Answers how many."""
    with conn:
        return conn.execute("DELETE FROM push_subscriptions WHERE user_id = ?", (user_id,)).rowcount


def devices(conn: sqlite3.Connection, user_id: int) -> list[sqlite3.Row]:
    return conn.execute("SELECT * FROM push_subscriptions WHERE user_id = ? ORDER BY created_at",
                        (user_id,)).fetchall()


def device(conn: sqlite3.Connection, user_id: int, endpoint: str) -> sqlite3.Row | None:
    return conn.execute("SELECT * FROM push_subscriptions WHERE endpoint = ? AND user_id = ?",
                        (endpoint, user_id)).fetchone()


def settings(conn: sqlite3.Connection, user_id: int) -> dict:
    row = conn.execute("SELECT due, morning, morning_at, debrief FROM reminder_settings WHERE user_id = ?",
                       (user_id,)).fetchone()
    if row is None:
        return dict(DEFAULTS)
    return {"due": bool(row["due"]), "morning": bool(row["morning"]), "morning_at": row["morning_at"],
            "debrief": bool(row["debrief"])}


def update_settings(conn: sqlite3.Connection, user_id: int, changes: dict) -> dict:
    merged = {**settings(conn, user_id), **changes}
    with conn:
        conn.execute(
            """INSERT INTO reminder_settings (user_id, due, morning, morning_at, debrief) VALUES (?, ?, ?, ?, ?)
               ON CONFLICT (user_id) DO UPDATE SET due = excluded.due, morning = excluded.morning,
                   morning_at = excluded.morning_at, debrief = excluded.debrief""",
            (user_id, int(merged["due"]), int(merged["morning"]), merged["morning_at"], int(merged["debrief"])))
    return settings(conn, user_id)


# --- What to send -----------------------------------------------------------------------------------

@dataclass
class Reminder:
    user_id: int
    key: str  # one reminder, once: `reminders_sent`'s key
    title: str
    body: str
    tag: str  # a newer notification with the same tag replaces the older on the device

    def payload(self) -> str:
        return json.dumps({"title": self.title, "body": self.body, "tag": self.tag, "url": "/"}, ensure_ascii=False)


def _zone(conn: sqlite3.Connection, user_id: int) -> zoneinfo.ZoneInfo | None:
    """The user's zone: the Quest's (the page sets it), else the newest device's. None if neither is known,
    and then no morning or debrief reminder, which would come at the wrong hour."""
    row = conn.execute("SELECT time_zone FROM game_profiles WHERE user_id = ?", (user_id,)).fetchone()
    names = [row["time_zone"]] if row and row["time_zone"] else []
    names += [r["time_zone"] for r in conn.execute(
        "SELECT time_zone FROM push_subscriptions WHERE user_id = ? AND time_zone IS NOT NULL ORDER BY created_at DESC",
        (user_id,))]
    for name in names:
        try:
            return zoneinfo.ZoneInfo(name)
        except (zoneinfo.ZoneInfoNotFoundError, ValueError, OSError):
            continue
    return None


def _game_settings(conn: sqlite3.Connection, user_id: int) -> dict:
    """The Quest's settings with their defaults, read only (game.profile would make a profile)."""
    row = conn.execute("SELECT settings FROM game_profiles WHERE user_id = ?", (user_id,)).fetchone()
    try:
        stored = json.loads(row["settings"]) if row else {}
    except ValueError:
        stored = {}
    return game.GameSettings.model_validate(game._valid_settings(stored)).model_dump(mode="json")


def _clock(text: str) -> time:
    hour, minute = map(int, text.split(":"))
    return time(hour, minute)


def _quiet(game_settings: dict, local: datetime) -> bool:
    quiet = game_settings.get("quiet_hours")
    if not quiet:
        return False
    start, end, now = _clock(quiet["start"]), _clock(quiet["end"]), local.time().replace(second=0, microsecond=0)
    if start == end:
        return False
    return start <= now < end if start < end else now >= start or now < end


def _in_window(local: datetime, at: str) -> bool:
    start = datetime.combine(local.date(), _clock(at), local.tzinfo)
    return start <= local < start + DAILY_LATE


def _listing(titles: list[str], more: int) -> str:
    shown = ", ".join(titles)
    return f"{shown} and {more} more" if more else shown


def _due_now(conn: sqlite3.Connection, now: datetime) -> list[Reminder]:
    """Timed tasks whose moment is in (now - DUE_LATE, now], for each member of the list with a device."""
    out = []
    earliest = (now - DUE_LATE - timedelta(days=1)).date().isoformat()
    latest = (now + timedelta(days=1)).date().isoformat()  # zones are at most a day off UTC's date
    rows = conn.execute(
        """SELECT t.id, t.title, t.due_date, t.due_time, t.due_zone, l.name AS list_name, m.user_id
           FROM tasks t JOIN lists l ON l.id = t.list_id JOIN list_members m ON m.list_id = t.list_id
           JOIN users u ON u.id = m.user_id
           WHERE t.status <> 'done' AND t.due_time IS NOT NULL AND t.due_date BETWEEN ? AND ? AND u.disabled_at IS NULL
             AND EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = m.user_id)""",
        (earliest, latest)).fetchall()
    for row in rows:
        try:
            moment = datetime.combine(date.fromisoformat(row["due_date"]), _clock(row["due_time"]),
                                      zoneinfo.ZoneInfo(row["due_zone"]))
        except (zoneinfo.ZoneInfoNotFoundError, ValueError, OSError):
            continue
        if not now - DUE_LATE < moment <= now:
            continue
        key = f"due:{row['id']}:{row['due_date']}T{row['due_time']}@{row['due_zone']}"
        out.append(Reminder(row["user_id"], key, row["title"], f"Due now · {row['list_name']}", f"task:{row['id']}"))
    return out


def _open_today(conn: sqlite3.Connection, user_id: int, today: str) -> list[sqlite3.Row]:
    return conn.execute(
        """SELECT t.title, t.due_date FROM tasks t JOIN list_members m ON m.list_id = t.list_id
           WHERE m.user_id = ? AND t.status <> 'done' AND t.due_date IS NOT NULL AND t.due_date <= ?
           ORDER BY t.starred DESC, t.due_date, COALESCE(t.due_time, '99:99'), t.created_at""",
        (user_id, today)).fetchall()


def _day(conn: sqlite3.Connection, user_id: int, today: str) -> tuple[sqlite3.Row | None, list[sqlite3.Row]]:
    day = conn.execute("SELECT * FROM days WHERE user_id = ? AND day = ?", (user_id, today)).fetchone()
    quests = [] if day is None else conn.execute(
        "SELECT title, outcome FROM day_quests WHERE day_id = ? AND kind = 'quest' ORDER BY position, id",
        (day["id"],)).fetchall()
    return day, quests


def morning(conn: sqlite3.Connection, user_id: int, today: str) -> Reminder | None:
    """The morning summary, or None when there is nothing for today."""
    tasks = _open_today(conn, user_id, today)
    _, quests = _day(conn, user_id, today)
    quests = [q for q in quests if q["outcome"] is None]
    parts = []
    if tasks:
        overdue = sum(1 for t in tasks if t["due_date"] < today)
        due = len(tasks) - overdue
        words = []
        if due:
            words.append(f"{due} due today")
        if overdue:
            words.append(f"{overdue} overdue")
        parts.append(" and ".join(words) + ": " + _listing([t["title"] for t in tasks[:3]], max(0, len(tasks) - 3)))
    if quests:
        parts.append("Quests: " + _listing([q["title"] for q in quests[:3]], max(0, len(quests) - 3)))
    if not parts:
        return None
    return Reminder(user_id, f"morning:{today}", "Today in Taskly", "\n".join(parts), "morning")


def debrief(conn: sqlite3.Connection, user_id: int, today: str) -> Reminder | None:
    """The evening nudge, only for a day that was planned and is still open. On Sundays it tells of the week's
    recap too, and comes for that alone when there's no day to close."""
    day, _ = _day(conn, user_id, today)
    sunday = date.fromisoformat(today)
    week = sunday.weekday() == 6 and recap.played(conn, user_id, (sunday - timedelta(days=6)).isoformat(), today)
    if day is None or day["planned_at"] is None or day["closed_at"] is not None:
        return Reminder(user_id, f"debrief:{today}", "Your week is ready", "Watch how it went in Taskly.", "debrief") if week else None
    if week:
        return Reminder(user_id, f"debrief:{today}", "Time for the debrief",
                        "Close today's quests in Taskly, then watch how your week went.", "debrief")
    return Reminder(user_id, f"debrief:{today}", "Time for the debrief",
                    "Close today's quests in Taskly and see what the day brought.", "debrief")


def pending(conn: sqlite3.Connection, now: datetime) -> list[Reminder]:
    """Every reminder to send now that wasn't sent yet. Reads only."""
    found = _due_now(conn, now)
    users = conn.execute(
        """SELECT DISTINCT p.user_id FROM push_subscriptions p JOIN users u ON u.id = p.user_id
           WHERE u.disabled_at IS NULL""").fetchall()
    for (user_id,) in users:
        wanted = settings(conn, user_id)
        zone = _zone(conn, user_id)
        game_settings = _game_settings(conn, user_id)
        local = now.astimezone(zone) if zone else None
        if local is not None and _quiet(game_settings, local):
            found = [r for r in found if r.user_id != user_id]
            continue
        if not wanted["due"]:
            found = [r for r in found if r.user_id != user_id]
        if local is None:
            continue
        today = local.date().isoformat()
        # Nothing to say isn't recorded: something added later in the window (a task due today, a day
        # planned after the debrief time) still gets its reminder, once.
        if wanted["morning"] and _in_window(local, wanted["morning_at"]) and (note := morning(conn, user_id, today)):
            found.append(note)
        if (wanted["debrief"] and game_settings.get("nudges") != "off"
                and _in_window(local, game_settings.get("debrief_at") or "20:00") and (note := debrief(conn, user_id, today))):
            found.append(note)
    sent = {(r["user_id"], r["key"]) for r in conn.execute("SELECT user_id, key FROM reminders_sent")}
    return [r for r in found if (r.user_id, r.key) not in sent]


def _claim(conn: sqlite3.Connection, reminder: Reminder) -> bool:
    """Record it as sent; False if another run already did."""
    with conn:
        return conn.execute("INSERT OR IGNORE INTO reminders_sent (user_id, key) VALUES (?, ?)",
                            (reminder.user_id, reminder.key)).rowcount > 0


# --- Sending ----------------------------------------------------------------------------------------

class Gone(Exception):
    """The push service no longer knows the address (404 or 410)."""


def _subject(site: str) -> str:
    """VAPID's contact: the site's https address; a local test site isn't one, so a placeholder there."""
    return site if site.startswith("https://") else "mailto:taskly@localhost"


def push(subscription: sqlite3.Row, payload: str, private_key: str) -> None:
    """Send one push. Raises Gone when the device's address is dead, another exception on any other failure."""
    from py_vapid import Vapid  # RFC 8292: "Authorization: vapid t=..., k=..."
    from pywebpush import WebPushException, webpush

    try:
        webpush({"endpoint": subscription["endpoint"],
                 "keys": {"p256dh": subscription["p256dh"], "auth": subscription["auth"]}},
                data=payload, vapid_private_key=Vapid.from_raw(private_key.encode()),
                vapid_claims={"sub": _subject(subscription["site"])}, ttl=TTL, timeout=10)
    except WebPushException as error:
        if error.response is not None and error.response.status_code in (404, 410):
            raise Gone from error
        raise


def deliver(conn: sqlite3.Connection, user_id: int, payload: str, send=None, only: str | None = None) -> int:
    """Send a payload to each of the user's devices (or only the one at `only`); answers how many took it.
    A dead address is forgotten; another failure is logged."""
    send = send or push
    key = vapid_private(conn)
    delivered = 0
    for subscription in devices(conn, user_id):
        if only is not None and subscription["endpoint"] != only:
            continue
        try:
            send(subscription, payload, key)
            delivered += 1
        except Gone:
            forget(conn, subscription["endpoint"])
        except Exception as error:  # a push service down must not stop the others or the loop
            log.warning("push to %s failed: %s", urlsplit(subscription["endpoint"]).hostname, error)
    return delivered


def run(conn: sqlite3.Connection, now: datetime, send=None) -> int:
    """One tick: send what's due. Answers how many reminders went out."""
    count = 0
    for reminder in pending(conn, now):
        if not _claim(conn, reminder):
            continue
        deliver(conn, reminder.user_id, reminder.payload(), send)
        count += 1
    with conn:
        conn.execute("DELETE FROM reminders_sent WHERE sent_at < ?",
                     ((now - KEEP_SENT).strftime("%Y-%m-%dT%H:%M:%SZ"),))
    return count


async def loop(db_path: str) -> None:
    """Runs for the app's life (main.py's lifespan)."""
    while True:
        try:
            await asyncio.to_thread(_tick, db_path)
        except Exception:
            log.exception("reminders failed")
        await asyncio.sleep(TICK)


def _tick(db_path: str) -> None:
    with closing(db.connect(db_path)) as conn:
        run(conn, datetime.now(UTC))
