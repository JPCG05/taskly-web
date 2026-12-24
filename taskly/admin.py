"""Accounts from the command line. There is no sign-up page: the admin creates every account.

On the VM, in ~/taskly:  docker compose exec app python -m taskly.admin add-user maria
Locally:                 .venv\\Scripts\\python.exe -m taskly.admin add-user maria"""

import argparse
import getpass
import secrets
import sqlite3
import sys
from collections.abc import Callable
from contextlib import closing

from . import ai, calendar_sync, db, gcal, lists, oauth, reminders, sessions, users
from .settings import Settings


class AdminError(Exception):
    """Stops the command with a message and exit code 1."""


def _user(conn: sqlite3.Connection, name: str) -> dict:
    user = users.find_user(conn, name)
    if user is None:
        raise AdminError(f"No user {name}")
    return user


def _ask_password(prompt: Callable[[str], str], allow_generated: bool) -> tuple[str, bool]:
    """(password, generated). Empty answer makes one if allowed."""
    first = prompt("Password (empty: make one up): " if allow_generated else "Password: ")
    if not first and allow_generated:
        return secrets.token_urlsafe(12), True
    if prompt("Again: ") != first:
        raise AdminError("The passwords don't match")
    return first, False


def add_user(conn, args, prompt) -> None:
    users.check_username(args.name)
    password, generated = _ask_password(prompt, allow_generated=True)
    user = users.create_user(conn, args.name, password)
    print(f"Created {user['username']}.")
    claimed = lists.claim_unowned(conn, user["id"])
    if claimed:
        print(f"Now owns: {', '.join(claimed)}")
    if generated:
        print(f"Password: {password}")


def _log_out(conn, user: dict, settings: Settings) -> str:
    """End a user's sessions and disconnect their agents (MCP connectors), reminders and Google Calendar."""
    ended = sessions.delete_user_sessions(conn, user["id"])
    disconnected = oauth.delete_user_grants(conn, user["id"])
    reminders.forget_user(conn, user["id"])
    google = gcal.Google(settings.google_client_id, settings.google_client_secret) if settings.google_enabled else None
    try:
        calendar = calendar_sync.disconnect(conn, google, settings.google_token_key, user["id"])
    finally:
        if google is not None:
            google.close()
    return f"{ended} sessions ended, {disconnected} agents disconnected" + (", Google Calendar disconnected" if calendar else "")


def reset_password(conn, args, prompt) -> None:
    user = _user(conn, args.name)
    password, generated = _ask_password(prompt, allow_generated=True)
    users.set_password(conn, user["id"], password)
    print(f"New password for {user['username']}; {_log_out(conn, user, args.settings)}.")
    if generated:
        print(f"Password: {password}")


def disable_user(conn, args, prompt) -> None:
    user = _user(conn, args.name)
    for name, heir in lists.hand_over(conn, user["id"]):
        print(f"{name} now belongs to {heir}.")
    users.set_disabled(conn, user["id"], True)
    ai.forget_key(conn, user["id"])
    print(f"Disabled {user['username']}; {_log_out(conn, user, args.settings)}.")


def enable_user(conn, args, prompt) -> None:
    user = _user(conn, args.name)
    users.set_disabled(conn, user["id"], False)
    print(f"Enabled {user['username']}.")


def revoke_sessions(conn, args, prompt) -> None:
    user = _user(conn, args.name)
    print(f"{user['username']}: {_log_out(conn, user, args.settings)}.")


def delete_user(conn, args, prompt) -> None:
    """For good, as the privacy page promises: log out everywhere and revoke Google, hand each shared list the
    user owns to its next member (their lists with nobody else go, with their tasks), leave the lists of
    others, and delete the account and everything that is only theirs (game, settings, devices, links)."""
    user = _user(conn, args.name)
    if prompt(f"Type {user['username']} to delete the account and its data for good: ").strip() != user["username"]:
        raise AdminError("Not deleted")
    logged_out = _log_out(conn, user, args.settings)
    for name, heir in lists.hand_over(conn, user["id"]):
        print(f"{name} now belongs to {heir}.")
    own = [r["name"] for r in conn.execute("SELECT name FROM lists WHERE owner_id = ? ORDER BY name", (user["id"],))]
    with conn:
        conn.execute("DELETE FROM lists WHERE owner_id = ?", (user["id"],))  # their tasks go with them
        conn.execute("DELETE FROM list_members WHERE user_id = ?", (user["id"],))
        # On lists that stay, tasks they added or finished stay too, without their name.
        conn.execute("UPDATE tasks SET created_by = NULL WHERE created_by = ?", (user["id"],))
        conn.execute("UPDATE tasks SET done_by = NULL WHERE done_by = ?", (user["id"],))
        conn.execute("UPDATE day_quests SET done_by = NULL WHERE done_by = ?", (user["id"],))
        conn.execute("DELETE FROM users WHERE id = ?", (user["id"],))  # the rest goes by ON DELETE CASCADE
    if own:
        print(f"Deleted lists: {', '.join(own)}")
    print(f"Deleted {user['username']}; {logged_out}.")


def list_users(conn, args, prompt) -> None:
    for user in users.list_users(conn):
        state = "disabled" if user["disabled_at"] else "active"
        print(f"{user['username']:<32} {state:<8} {user['sessions']} sessions  {user['agents']} agents"
              f"  (created {user['created_at']})")


COMMANDS = {
    "add-user": (add_user, "create an account"),
    "reset-password": (reset_password, "set a new password, log out everywhere, disconnect agents"),
    "disable-user": (disable_user, "block logins, log out everywhere, disconnect agents"),
    "enable-user": (enable_user, "allow logins again"),
    "revoke-sessions": (revoke_sessions, "log a user out everywhere and disconnect their agents"),
    "delete-user": (delete_user, "delete an account and its data for good (asks first)"),
    "list-users": (list_users, "show every account"),
}


def main(argv: list[str] | None = None, *, settings: Settings | None = None,
         prompt: Callable[[str], str] = getpass.getpass) -> int:
    parser = argparse.ArgumentParser(prog="python -m taskly.admin", description="Manage Taskly accounts.")
    commands = parser.add_subparsers(dest="command", required=True)
    for name, (_, help_text) in COMMANDS.items():
        command = commands.add_parser(name, help=help_text)
        if name != "list-users":
            command.add_argument("name")
    args = parser.parse_args(argv)

    settings = settings or Settings()
    args.settings = settings
    db.migrate(settings.db_path)
    with closing(db.connect(settings.db_path)) as conn:
        try:
            COMMANDS[args.command][0](conn, args, prompt)
        except (AdminError, users.UserError) as error:
            print(error, file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
