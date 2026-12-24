import json
import uuid
from datetime import UTC, datetime

import pytest

from taskly import game, lists, reminders, tasks, users
from conftest import PASSWORD

ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc"
NY = "America/New_York"


@pytest.fixture
def maria(conn):
    return users.create_user(conn, "maria", PASSWORD)


@pytest.fixture
def tom(conn):
    return users.create_user(conn, "tom", PASSWORD)


@pytest.fixture
def home(conn, maria):
    return lists.create_list(conn, "Home", maria["id"])


def device(conn, user, endpoint=ENDPOINT, zone=NY):
    reminders.subscribe(conn, user["id"], endpoint, "p256", "auth", "https://taskly.example", zone)


def task(conn, list_id, user, title, **due):
    created, _ = tasks.create_task(conn, str(uuid.uuid4()), list_id, title, user["id"], **due)
    return created


class Outbox:
    def __init__(self):
        self.sent = []

    def __call__(self, subscription, payload, key):
        self.sent.append((subscription["endpoint"], json.loads(payload)))

    def titles(self):
        return [payload["title"] for _, payload in self.sent]


def at(text):
    """A UTC moment; New York is 5 hours behind in December."""
    return datetime.fromisoformat(text).replace(tzinfo=UTC)


def test_a_timed_task_reminds_once_when_its_moment_comes(conn, maria, home):
    device(conn, maria)
    reminders.update_settings(conn, maria["id"], {"morning": False, "debrief": False})
    task(conn, home, maria, "Call the dentist", due_date="2026-12-21", due_time="09:30", due_zone=NY)
    outbox = Outbox()

    assert reminders.run(conn, at("2026-12-21T14:29"), outbox) == 0
    assert reminders.run(conn, at("2026-12-21T14:30"), outbox) == 1
    assert reminders.run(conn, at("2026-12-21T14:31"), outbox) == 0
    assert outbox.sent == [(ENDPOINT, {"title": "Call the dentist", "body": "Due now · Home",
                                       "tag": outbox.sent[0][1]["tag"], "url": "/"})]


def test_a_reminder_missed_while_the_server_was_down_is_dropped(conn, maria, home):
    device(conn, maria)
    reminders.update_settings(conn, maria["id"], {"morning": False, "debrief": False})
    task(conn, home, maria, "Call", due_date="2026-12-21", due_time="09:30", due_zone=NY)
    outbox = Outbox()
    assert reminders.run(conn, at("2026-12-21T14:45"), outbox) == 0


def test_moving_the_time_reminds_again_and_a_done_task_never(conn, maria, home):
    device(conn, maria)
    reminders.update_settings(conn, maria["id"], {"morning": False, "debrief": False})
    call = task(conn, home, maria, "Call", due_date="2026-12-21", due_time="09:30", due_zone=NY)
    done = task(conn, home, maria, "Done", due_date="2026-12-21", due_time="09:30", due_zone=NY)
    tasks.update_task(conn, done["id"], maria["id"], status="done")
    outbox = Outbox()
    reminders.run(conn, at("2026-12-21T14:30"), outbox)
    tasks.update_task(conn, call["id"], maria["id"], due_date="2026-12-21", due_time="10:00", due_zone=NY)
    reminders.run(conn, at("2026-12-21T15:00"), outbox)
    assert outbox.titles() == ["Call", "Call"]


def test_moving_only_the_zone_reminds_at_the_new_moment(conn, maria, home):
    device(conn, maria)
    reminders.update_settings(conn, maria["id"], {"morning": False, "debrief": False})
    call = task(conn, home, maria, "Call", due_date="2026-12-21", due_time="09:30", due_zone=NY)
    outbox = Outbox()
    reminders.run(conn, at("2026-12-21T14:30"), outbox)
    tasks.update_task(conn, call["id"], maria["id"], due_date="2026-12-21", due_time="09:30", due_zone="America/Los_Angeles")
    assert reminders.run(conn, at("2026-12-21T17:30"), outbox) == 1
    assert outbox.titles() == ["Call", "Call"]


def test_every_member_with_a_device_is_reminded(conn, maria, tom, home):
    lists.add_member(conn, home, tom["id"])
    device(conn, maria)
    device(conn, tom, endpoint="https://wns2-bl2p.notify.windows.com/w/?token=x")
    for person in (maria, tom):
        reminders.update_settings(conn, person["id"], {"morning": False, "debrief": False})
    task(conn, home, maria, "Bins", due_date="2026-12-21", due_time="19:00", due_zone=NY)
    outbox = Outbox()
    reminders.run(conn, at("2026-12-22T00:00"), outbox)
    assert sorted(endpoint for endpoint, _ in outbox.sent) == sorted(
        [ENDPOINT, "https://wns2-bl2p.notify.windows.com/w/?token=x"])


def test_the_due_switch_and_quiet_hours(conn, maria, home):
    device(conn, maria)
    reminders.update_settings(conn, maria["id"], {"due": False, "morning": False, "debrief": False})
    task(conn, home, maria, "Late", due_date="2026-12-21", due_time="23:00", due_zone=NY)
    outbox = Outbox()
    reminders.run(conn, at("2026-12-22T04:00"), outbox)
    assert outbox.sent == []

    reminders.update_settings(conn, maria["id"], {"due": True})
    game.update_profile(conn, maria["id"], time_zone=NY, settings={"quiet_hours": {"start": "22:00", "end": "07:00"}})
    task(conn, home, maria, "Later", due_date="2026-12-22", due_time="23:00", due_zone=NY)
    reminders.run(conn, at("2026-12-23T04:00"), outbox)
    assert outbox.sent == []


def test_the_morning_summary_lists_what_is_due_and_the_quests(conn, maria, home):
    device(conn, maria)
    task(conn, home, maria, "Pay rent", due_date="2026-12-20")
    task(conn, home, maria, "Buy milk", due_date="2026-12-21")
    task(conn, home, maria, "Not yet", due_date="2026-12-22")
    write = task(conn, home, maria, "Write the report")
    game.plan(conn, maria["id"], "2026-12-21", [{"task_id": write["id"]}], [])
    outbox = Outbox()

    assert reminders.run(conn, at("2026-12-21T12:59"), outbox) == 0  # 07:59 in New York
    assert reminders.run(conn, at("2026-12-21T13:00"), outbox) == 1
    assert reminders.run(conn, at("2026-12-21T13:30"), outbox) == 0
    (_, summary), = outbox.sent
    assert summary["title"] == "Today in Taskly"
    assert summary["body"] == "1 due today and 1 overdue: Pay rent, Buy milk\nQuests: Write the report"


def test_no_morning_summary_on_an_empty_day_or_without_a_zone(conn, maria, home):
    device(conn, maria)
    outbox = Outbox()
    assert reminders.run(conn, at("2026-12-21T13:00"), outbox) == 0
    task(conn, home, maria, "Buy milk", due_date="2026-12-21")
    assert reminders.run(conn, at("2026-12-21T13:05"), outbox) == 1  # added in the window: the summary comes
    assert reminders.run(conn, at("2026-12-21T13:10"), outbox) == 0  # once
    outbox.sent.clear()

    reminders.subscribe(conn, maria["id"], ENDPOINT, "p256", "auth", "https://taskly.example", None)
    assert reminders.run(conn, at("2026-12-22T13:00"), outbox) == 0  # no zone: no hour to send at
    assert outbox.sent == []


def test_the_morning_waits_for_quiet_hours_to_end(conn, maria, home):
    device(conn, maria)
    game.update_profile(conn, maria["id"], time_zone=NY, settings={"quiet_hours": {"start": "22:00", "end": "09:00"}})
    task(conn, home, maria, "Buy milk", due_date="2026-12-21")
    outbox = Outbox()
    assert reminders.run(conn, at("2026-12-21T13:00"), outbox) == 0
    assert reminders.run(conn, at("2026-12-21T14:00"), outbox) == 1


def test_the_debrief_nudge_comes_only_for_an_open_planned_day(conn, maria, home):
    device(conn, maria)
    reminders.update_settings(conn, maria["id"], {"morning": False})
    write = task(conn, home, maria, "Write")
    outbox = Outbox()
    assert reminders.run(conn, at("2026-12-22T01:00"), outbox) == 0  # 20:00, nothing planned
    game.plan(conn, maria["id"], "2026-12-21", [{"task_id": write["id"]}], [])
    assert reminders.run(conn, at("2026-12-22T01:30"), outbox) == 1  # planned after 20:00: the nudge still comes
    outbox.sent.clear()

    game.plan(conn, maria["id"], "2026-12-22", [{"task_id": write["id"]}], [])
    assert reminders.run(conn, at("2026-12-23T01:00"), outbox) == 1
    assert outbox.titles() == ["Time for the debrief"]

    game.update_profile(conn, maria["id"], settings={"nudges": "off"})
    game.plan(conn, maria["id"], "2026-12-23", [{"task_id": write["id"]}], [])
    assert reminders.run(conn, at("2026-12-24T01:00"), outbox) == 0


def test_sundays_nudge_tells_of_the_week_too(conn, maria, home):
    device(conn, maria)
    reminders.update_settings(conn, maria["id"], {"morning": False})
    outbox = Outbox()
    assert reminders.run(conn, at("2026-12-21T01:00"), outbox) == 0  # Sunday 20:00, a week with nothing in it
    write = task(conn, home, maria, "Write")
    game.plan(conn, maria["id"], "2026-12-25", [{"task_id": write["id"]}], [])
    assert reminders.run(conn, at("2026-12-27T01:00"), outbox) == 0  # Saturday
    assert reminders.run(conn, at("2026-12-28T01:00"), outbox) == 1  # Sunday, with no day to close
    assert reminders.run(conn, at("2026-12-28T01:01"), outbox) == 0
    game.plan(conn, maria["id"], "2027-01-03", [{"task_id": write["id"]}], [])
    assert reminders.run(conn, at("2027-01-04T01:00"), outbox) == 1
    assert outbox.titles() == ["Your week is ready", "Time for the debrief"]
    assert "your week" in outbox.sent[-1][1]["body"]


def test_a_dead_address_is_forgotten(conn, maria, home):
    device(conn, maria)

    def gone(subscription, payload, key):
        raise reminders.Gone

    assert reminders.deliver(conn, maria["id"], "{}", gone) == 0
    assert reminders.devices(conn, maria["id"]) == []


def test_the_key_is_made_once():
    from taskly import db
    import tempfile, os
    with tempfile.TemporaryDirectory() as folder:
        path = os.path.join(folder, "t.db")
        db.migrate(path)
        conn = db.connect(path)
        public = reminders.vapid_public(conn)
        assert public == reminders.vapid_public(conn) and len(public) == 87  # 65 bytes, base64url
        conn.close()


def test_only_push_services_are_sent_to():
    assert reminders.push_host_allowed("https://fcm.googleapis.com/fcm/send/x")
    assert reminders.push_host_allowed("https://wns2-bl2p.notify.windows.com/w/?token=x")
    for bad in ("http://fcm.googleapis.com/x", "https://evil.example/x", "https://fcm.googleapis.com.evil.example/",
                "https://fcm.googleapis.com:8443/x", "https://notify.windows.com.evil/x"):
        assert not reminders.push_host_allowed(bad)


# --- The API ----------------------------------------------------------------------------------------

SUB = {"endpoint": ENDPOINT, "keys": {"p256dh": "BNc", "auth": "tBH"}, "time_zone": NY}


def test_a_device_signs_up_and_off(client, settings):
    assert len(client.get("/api/push/key").json()["key"]) == 87
    assert client.put("/api/push/subscription", json=SUB).status_code == 204
    assert client.put("/api/push/subscription", json=SUB).status_code == 204  # again: the same one
    from taskly import db
    conn = db.connect(settings.db_path)
    (row,) = conn.execute("SELECT endpoint, site, time_zone FROM push_subscriptions").fetchall()
    assert tuple(row) == (ENDPOINT, "http://testserver", NY)
    assert client.post("/api/push/subscription/remove", json={"endpoint": ENDPOINT}).status_code == 204
    assert conn.execute("SELECT COUNT(*) FROM push_subscriptions").fetchone()[0] == 0
    conn.close()


def test_a_subscription_must_be_a_push_service(client):
    response = client.put("/api/push/subscription", json={**SUB, "endpoint": "https://example.com/hook"})
    assert response.status_code == 422


def test_the_test_notification(client, monkeypatch):
    assert client.post("/api/push/test", json={"endpoint": ENDPOINT}).status_code == 404
    client.put("/api/push/subscription", json=SUB)
    outbox = Outbox()
    monkeypatch.setattr(reminders, "push", outbox)
    assert client.post("/api/push/test", json={"endpoint": ENDPOINT}).status_code == 204
    assert outbox.titles() == ["Reminders are on"]


def test_the_switches(client, anon):
    assert client.get("/api/reminders").json() == {"due": True, "morning": True, "morning_at": "08:00", "debrief": True}
    changed = client.patch("/api/reminders", json={"morning_at": "07:15", "debrief": False}).json()
    assert changed == {"due": True, "morning": True, "morning_at": "07:15", "debrief": False}
    assert client.patch("/api/reminders", json={"morning_at": "7:15"}).status_code == 422
    assert client.patch("/api/reminders", json={"loud": True}).status_code == 422
    assert anon.get("/api/reminders").status_code == 401
