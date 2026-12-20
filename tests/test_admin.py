from contextlib import closing

import pytest

from taskly import admin, db, lists, oauth, sessions, users
from conftest import PASSWORD, add_user


def answers(*replies):
    """A stand-in for getpass that answers in order."""
    replies = list(replies)
    return lambda _question: replies.pop(0)


def run(settings, *argv, prompt=answers()):
    return admin.main(list(argv), settings=settings, prompt=prompt)


def open_db(settings):
    return closing(db.connect(settings.db_path))


def connect_an_agent(settings, user) -> str:
    """An MCP connector's access token for user, made straight in the database."""
    with open_db(settings) as conn:
        client = oauth.register_client(conn, "Claude", ["https://claude.ai/api/mcp/auth_callback"])
        code = oauth.create_code(conn, client_id=client["id"], user_id=user["id"], redirect_uri="x",
                                 code_challenge="c", resource="r")
        return oauth.create_grant(conn, oauth.take_code(conn, code))["access_token"]


def agent_works(settings, token) -> bool:
    with open_db(settings) as conn:
        return oauth.token_user(conn, token, "r") is not None


def test_add_user_with_a_typed_password(settings):
    assert run(settings, "add-user", "maria", prompt=answers(PASSWORD, PASSWORD)) == 0
    with open_db(settings) as conn:
        assert users.authenticate(conn, "maria", PASSWORD) is not None


def test_add_user_generates_a_password_when_left_empty(settings, capsys):
    assert run(settings, "add-user", "maria", prompt=answers("")) == 0
    printed = capsys.readouterr().out
    password = printed.strip().splitlines()[-1].split(": ", 1)[1]
    with open_db(settings) as conn:
        assert users.authenticate(conn, "maria", password) is not None


def test_add_user_refuses_mismatched_passwords(settings, capsys):
    assert run(settings, "add-user", "maria", prompt=answers(PASSWORD, PASSWORD + "x")) == 1
    assert "don't match" in capsys.readouterr().err


def test_add_user_refuses_a_taken_name(settings, capsys):
    add_user(settings, "maria")
    assert run(settings, "add-user", "MARIA", prompt=answers(PASSWORD, PASSWORD)) == 1
    assert "already exists" in capsys.readouterr().err


def test_reset_password_logs_out_everywhere(settings):
    maria = add_user(settings, "maria")
    with open_db(settings) as conn:
        token = sessions.create_session(conn, maria["id"])
    assert run(settings, "reset-password", "maria", prompt=answers("a new password", "a new password")) == 0
    with open_db(settings) as conn:
        assert users.authenticate(conn, "maria", "a new password") is not None
        assert sessions.session_user(conn, token) is None


def test_disable_and_enable(settings):
    maria = add_user(settings, "maria")
    with open_db(settings) as conn:
        token = sessions.create_session(conn, maria["id"])
    assert run(settings, "disable-user", "maria") == 0
    with open_db(settings) as conn:
        assert users.authenticate(conn, "maria", PASSWORD) is None
        assert conn.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] == 0
    assert run(settings, "enable-user", "maria") == 0
    with open_db(settings) as conn:
        assert users.authenticate(conn, "maria", PASSWORD) is not None
        assert sessions.session_user(conn, token) is None  # the old session stays gone


def test_revoke_sessions(settings, capsys):
    maria = add_user(settings, "maria")
    with open_db(settings) as conn:
        sessions.create_session(conn, maria["id"])
        sessions.create_session(conn, maria["id"])
    agent = connect_an_agent(settings, maria)
    assert run(settings, "revoke-sessions", "maria") == 0
    assert "2 sessions ended, 1 agents disconnected" in capsys.readouterr().out
    assert not agent_works(settings, agent)


@pytest.mark.parametrize("command, prompt", [("reset-password", answers("a new password", "a new password")),
                                             ("disable-user", answers())])
def test_agents_are_disconnected_with_the_sessions(settings, command, prompt):
    agent = connect_an_agent(settings, add_user(settings, "maria"))
    assert run(settings, command, "maria", prompt=prompt) == 0
    assert not agent_works(settings, agent)


def test_list_users(settings, capsys):
    add_user(settings, "maria")
    add_user(settings, "tom")
    run(settings, "disable-user", "tom")
    capsys.readouterr()
    assert run(settings, "list-users") == 0
    lines = capsys.readouterr().out.splitlines()
    assert lines[0].split()[:6] == ["maria", "active", "0", "sessions", "0", "agents"]
    assert lines[1].split()[:2] == ["tom", "disabled"]


@pytest.mark.parametrize("command", ["reset-password", "disable-user", "enable-user", "revoke-sessions"])
def test_unknown_users_are_an_error(settings, capsys, command):
    assert run(settings, command, "nobody", prompt=answers(PASSWORD, PASSWORD)) == 1
    assert "No user nobody" in capsys.readouterr().err


def test_the_first_account_claims_the_old_list(settings, capsys):
    db.migrate(settings.db_path)
    with open_db(settings) as conn, conn:
        conn.execute("INSERT INTO lists (id, name) VALUES ('legacy', 'Taskly')")
    assert run(settings, "add-user", "maria", prompt=answers(PASSWORD, PASSWORD)) == 0
    assert "Now owns: Taskly" in capsys.readouterr().out
    with open_db(settings) as conn:
        maria = users.find_user(conn, "maria")
        assert lists.role(conn, "legacy", maria["id"]) == "owner"


def test_disabling_an_owner_hands_their_lists_over(settings, capsys):
    maria, tom = add_user(settings, "maria"), add_user(settings, "tom")
    with open_db(settings) as conn:
        list_id = lists.create_list(conn, "Groceries", maria["id"])
        lists.add_member(conn, list_id, tom["id"])
    assert run(settings, "disable-user", "maria") == 0
    assert "Groceries now belongs to tom" in capsys.readouterr().out
    with open_db(settings) as conn:
        assert lists.role(conn, list_id, tom["id"]) == "owner"


def test_delete_user_removes_the_account_and_what_is_only_theirs(settings, capsys):
    from fastapi.testclient import TestClient

    from taskly import reminders
    from taskly.main import create_app
    from conftest import login, new_list, new_task

    maria, tom = add_user(settings, "maria"), add_user(settings, "tom")
    with TestClient(create_app(settings)) as as_maria, TestClient(create_app(settings)) as as_tom:
        login(as_maria, "maria")
        login(as_tom, "tom")
        alone = new_list(as_maria, "Diary")
        new_task(as_maria, alone["id"], "Secret")
        shared = new_list(as_maria, "Shared")
        as_maria.post(f"/api/lists/{shared['id']}/members", json={"username": "tom"})
        toms = new_list(as_tom, "Tom's")
        as_tom.post(f"/api/lists/{toms['id']}/members", json={"username": "maria"})
        added = new_task(as_maria, toms["id"], "Added by Maria")
        as_maria.patch(f"/api/tasks/{added['id']}", json={"status": "done"})
        as_maria.get("/api/game")  # her Quests list and game profile
        as_maria.put(f"/api/game/days/2026-12-22/quests/{added['id']}", json={})
    with open_db(settings) as conn:
        reminders.subscribe(conn, maria["id"], "https://fcm.googleapis.com/fcm/send/x", "p", "a", "https://t", None)
    connect_an_agent(settings, maria)

    assert run(settings, "delete-user", "maria", prompt=answers("mari")) == 1  # asks first
    assert run(settings, "delete-user", "maria", prompt=answers("maria")) == 0
    out = capsys.readouterr().out
    assert "Shared now belongs to tom." in out and "Deleted lists: Diary, Quests" in out
    with open_db(settings) as conn:
        assert users.find_user(conn, "maria") is None
        names = {r["name"]: r["owner_id"] for r in conn.execute("SELECT name, owner_id FROM lists")}
        assert names == {"Shared": tom["id"], "Tom's": tom["id"]}
        assert conn.execute("SELECT created_by, done_by FROM tasks WHERE title = 'Added by Maria'").fetchone()[:] == (None, None)
        assert conn.execute("SELECT COUNT(*) FROM tasks WHERE title = 'Secret'").fetchone()[0] == 0
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        tables = [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")]
        for table in tables:
            columns = [c[1] for c in conn.execute(f"PRAGMA table_info({table})")]
            for column in ("user_id", "owner_id", "created_by", "done_by"):
                if column in columns:
                    left = conn.execute(f"SELECT COUNT(*) FROM {table} WHERE {column} = ?", (maria["id"],)).fetchone()[0]
                    assert left == 0, (table, column)


def test_a_password_reset_stops_reminders_on_every_device(settings):
    from taskly import reminders

    maria = add_user(settings, "maria")
    with open_db(settings) as conn:
        reminders.subscribe(conn, maria["id"], "https://fcm.googleapis.com/fcm/send/x", "p", "a", "https://t", None)
    assert run(settings, "reset-password", "maria", prompt=answers("a new password", "a new password")) == 0
    with open_db(settings) as conn:
        assert reminders.devices(conn, maria["id"]) == []
