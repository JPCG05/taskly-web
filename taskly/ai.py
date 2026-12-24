"""The chat's AI accounts: which AI each person chats with, their own API key for it, and what the chat used.

A person can keep a key for each provider and chats with the one chosen; `local` is a model on their own computer
(Ollama), with no key. Keys are stored encrypted with AI_KEYS_KEY, which is only in .env, so the database and its
backups alone can't spend anyone's money. A key never goes back to the page (only its last characters do) and is
never logged. ai_providers.py talks to the providers, ai_chat.py is the chat."""

import json
import sqlite3
import sys
from dataclasses import dataclass
from datetime import datetime, timezone

from cryptography.fernet import Fernet, InvalidToken

DAILY_MESSAGES = 100
HINT = 4


@dataclass(frozen=True)
class Price:
    """Dollars per million tokens: a prompt's new tokens, what is written to and read from the prompt cache, and the
    answer."""
    input: float
    write: float
    read: float
    output: float


@dataclass(frozen=True)
class Provider:
    name: str  # the AI, as the page calls it
    billing: str  # where its owner adds credit
    models: dict[str, tuple[Price, Price]]  # each model's prices, and those of a prompt longer than long_prompt
    default: str
    long_prompt: int = 100_000


def _flat(price: Price) -> tuple[Price, Price]:
    return price, price


# Checked in December 2026 (platform.claude.com, ai.google.dev, developers.openai.com). The first model of each is its
# cheapest: Gemini 2.5 Flash-Lite costs less, but Google no longer gives it to new accounts. Gemini 3.8 Flash's is the
# price from January 2027.
PROVIDERS = {
    "claude": Provider("Claude", "platform.claude.com, under Billing", {
        "claude-haiku-5-5": (Price(0.10, 0.125, 0.01, 0.50), Price(0.50, 0.625, 0.05, 2.50)),
        "claude-sonnet-5-6": _flat(Price(2.00, 2.50, 0.10, 10.00))}, "claude-haiku-5-5"),
    "gemini": Provider("Gemini", "aistudio.google.com, under Billing", {
        "gemini-3.1-flash-lite": _flat(Price(0.25, 0.25, 0.025, 1.50)),
        "gemini-3.8-flash": _flat(Price(1.50, 1.50, 0.15, 7.50))}, "gemini-3.1-flash-lite"),
    "openai": Provider("ChatGPT", "platform.openai.com, under Billing", {
        "gpt-6-luna": (Price(0.10, 0.125, 0.01, 0.50), Price(0.20, 0.25, 0.02, 0.75)),
        "gpt-6.1-terra": (Price(1.00, 1.25, 0.05, 5.00), Price(2.00, 2.50, 0.10, 7.50))}, "gpt-6-luna", 272_000),
}
LOCAL = "local"  # the page talks to it, so it has no key, no prices and no limit
DEFAULT = "claude"


def name_of(provider: str) -> str:
    return PROVIDERS[provider].name if provider in PROVIDERS else "Your model"


@dataclass(frozen=True)
class Usage:
    """An answer's tokens: the prompt's new ones, those written to and read from the cache, and the answer's."""
    new: int = 0
    wrote: int = 0
    read: int = 0
    output: int = 0


class Problem(Exception):
    """What went wrong with the AI, in words for the person. key: their key is the reason."""

    def __init__(self, text: str, key: bool = False):
        super().__init__(text)
        self.key = key


# Accounts

def account(conn: sqlite3.Connection, user_id: int) -> dict | None:
    """The one the person chats with now."""
    row = conn.execute("SELECT * FROM ai_accounts WHERE user_id = ? AND chosen = 1", (user_id,)).fetchone()
    return {**dict(row), "note_lists": json.loads(row["note_lists"])} if row else None


def saved(conn: sqlite3.Connection, user_id: int) -> dict[str, str]:
    """Every provider the person has set up, with its key's last characters ('' for a model of their own)."""
    return {row["provider"]: row["hint"] for row in conn.execute(
        "SELECT provider, hint FROM ai_accounts WHERE user_id = ? ORDER BY provider", (user_id,))}


def _choose(conn: sqlite3.Connection, user_id: int, provider: str) -> None:
    conn.execute("UPDATE ai_accounts SET chosen = 0 WHERE user_id = ? AND provider <> ?", (user_id, provider))
    conn.execute("UPDATE ai_accounts SET chosen = 1 WHERE user_id = ? AND provider = ?", (user_id, provider))


def _save(conn: sqlite3.Connection, user_id: int, provider: str, sealed: str | None, hint: str, model: str) -> None:
    conn.execute(
        """INSERT INTO ai_accounts (user_id, provider, sealed_key, hint, model) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (user_id, provider) DO UPDATE SET sealed_key = excluded.sealed_key, hint = excluded.hint,
               model = CASE WHEN excluded.provider = 'local' THEN excluded.model ELSE model END,
               updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')""", (user_id, provider, sealed, hint, model))
    _choose(conn, user_id, provider)
    conn.commit()


def save_key(conn: sqlite3.Connection, secret: str, user_id: int, provider: str, key: str) -> None:
    """Chooses the provider too. Keeps its model and notes choices when it replaces a key."""
    sealed = Fernet(secret.encode()).encrypt(key.encode()).decode()
    _save(conn, user_id, provider, sealed, key[-HINT:], PROVIDERS[provider].default)


def save_local(conn: sqlite3.Connection, user_id: int, model: str) -> None:
    _save(conn, user_id, LOCAL, None, "", model)


def unseal(secret: str, sealed: str) -> str:
    try:
        return Fernet(secret.encode()).decrypt(sealed.encode()).decode()
    except (InvalidToken, ValueError):
        raise Problem("Taskly can't read your API key any more (the server's own key changed). Add it again.",
                      key=True) from None


def forget_key(conn: sqlite3.Connection, user_id: int, provider: str | None = None) -> bool:
    """One provider's, or all of them. Never goes on with another by itself: that's another company to send to."""
    gone = conn.execute("DELETE FROM ai_accounts WHERE user_id = ? AND (? IS NULL OR provider = ?)",
                        (user_id, provider, provider)).rowcount > 0
    conn.commit()
    return gone


def choose(conn: sqlite3.Connection, user_id: int, provider: str, model: str | None, note_lists: list[str] | None) -> None:
    """Chats with this provider, which must be set up, from now on, and changes its choices."""
    _choose(conn, user_id, provider)
    where = "WHERE user_id = ? AND provider = ?"
    if model is not None:
        conn.execute(f"UPDATE ai_accounts SET model = ? {where}", (model, user_id, provider))
    if note_lists is not None:
        conn.execute(f"UPDATE ai_accounts SET note_lists = ? {where}", (json.dumps(note_lists), user_id, provider))
    conn.commit()


def own_lists(conn: sqlite3.Connection, user_id: int) -> list[dict]:
    """The lists the person owns: the only ones the chat sees. The others' owners didn't agree to it."""
    return [dict(row) for row in conn.execute(
        "SELECT id, name FROM lists WHERE owner_id = ? ORDER BY name COLLATE NOCASE, id", (user_id,))]


# Usage

def _today() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def count_message(conn: sqlite3.Connection, user_id: int) -> bool:
    """One more of today's messages, or False when they are used up."""
    counted = conn.execute(
        """INSERT INTO ai_usage (user_id, day, messages) VALUES (?, ?, 1)
           ON CONFLICT (user_id, day) DO UPDATE SET messages = messages + 1 WHERE messages < ?""",
        (user_id, _today(), DAILY_MESSAGES)).rowcount > 0
    conn.commit()
    return counted


def cost_micros(provider: str, model: str, usage: Usage) -> int:
    """About what an answer cost, in millionths of a dollar. A free Gemini key pays nothing, which can't be told."""
    if provider not in PROVIDERS:
        return 0
    about = PROVIDERS[provider]
    price = about.models[model][usage.new + usage.wrote + usage.read > about.long_prompt]
    return round(usage.new * price.input + usage.wrote * price.write + usage.read * price.read
                 + usage.output * price.output)


def record(conn: sqlite3.Connection, user_id: int, provider: str, model: str, usage: Usage) -> None:
    conn.execute(
        """INSERT INTO ai_usage (user_id, day, input_tokens, output_tokens, cost_micros) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (user_id, day) DO UPDATE SET input_tokens = input_tokens + excluded.input_tokens,
               output_tokens = output_tokens + excluded.output_tokens, cost_micros = cost_micros + excluded.cost_micros""",
        (user_id, _today(), usage.new + usage.wrote + usage.read, usage.output, cost_micros(provider, model, usage)))
    conn.commit()


def spent(conn: sqlite3.Connection, user_id: int) -> dict:
    """{today: messages, limit, month_dollars}, by UTC's calendar."""
    today = _today()
    row = conn.execute("SELECT messages FROM ai_usage WHERE user_id = ? AND day = ?", (user_id, today)).fetchone()
    micros = conn.execute("SELECT COALESCE(SUM(cost_micros), 0) FROM ai_usage WHERE user_id = ? AND day >= ?",
                          (user_id, today[:8] + "01")).fetchone()[0]
    return {"today": row["messages"] if row else 0, "limit": DAILY_MESSAGES, "month_dollars": micros / 1_000_000}


def main(argv: list[str] | None = None) -> int:
    if (sys.argv[1:] if argv is None else argv) == ["new-key"]:
        print(Fernet.generate_key().decode())
        return 0
    print("usage: python -m taskly.ai new-key", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
