"""The chat's Claude account: each person's own API key, and what the chat used of it.

The key is stored encrypted with AI_KEYS_KEY, which is only in .env, so the database and its backups alone can't
spend anyone's money. It never goes back to the page (only its last characters do) and is never logged.
ai_chat.py does the talking."""

import json
import sqlite3
import sys
from datetime import datetime, timezone

import anthropic
import httpx2
from cryptography.fernet import Fernet, InvalidToken

# Fixed here, so a variable in the server's environment can't send people's keys elsewhere.
BASE_URL = "https://api.anthropic.com"
TIMEOUT = 90.0
DAILY_MESSAGES = 100
HINT = 4

# Dollars per million tokens (platform.claude.com, December 2026): a prompt's new tokens, what is written to and
# read from the prompt cache, and the answer. Haiku costs more once a prompt passes 100,000 tokens.
_HAIKU = {"input": 0.10, "write": 0.125, "read": 0.01, "output": 0.50}
_HAIKU_LONG = {"input": 0.50, "write": 0.625, "read": 0.05, "output": 2.50}
_SONNET = {"input": 2.00, "write": 2.50, "read": 0.10, "output": 10.00}
MODELS = {"claude-haiku-5-5": (_HAIKU, _HAIKU_LONG), "claude-sonnet-5-6": (_SONNET, _SONNET)}
DEFAULT_MODEL = "claude-haiku-5-5"
LONG_PROMPT = 100_000


class Problem(Exception):
    """What went wrong with Claude, in words for the person. key: their key is the reason."""

    def __init__(self, text: str, key: bool = False):
        super().__init__(text)
        self.key = key


def client(key: str, transport: httpx2.AsyncBaseTransport | None = None) -> anthropic.AsyncAnthropic:
    """Use it with `async with`, which closes it. transport: tests hand in one that answers as Claude."""
    http = httpx2.AsyncClient(transport=transport, timeout=TIMEOUT) if transport else None
    return anthropic.AsyncAnthropic(api_key=key, base_url=BASE_URL, timeout=TIMEOUT, max_retries=1, http_client=http)


def explain(error: anthropic.AnthropicError) -> Problem:
    """An API error as a Problem. Claude's own text stays out: it can quote what was sent."""
    if isinstance(error, anthropic.AuthenticationError):
        return Problem("Claude didn't accept your API key. Check it in the chat's settings.", key=True)
    if isinstance(error, anthropic.PermissionDeniedError):
        return Problem("Your API key isn't allowed to use this model.", key=True)
    if isinstance(error, anthropic.PaymentRequiredError) or "credit balance" in str(error).lower():
        return Problem("Your Claude account is out of credit. Add some at platform.claude.com, under Billing.")
    if isinstance(error, anthropic.RateLimitError):
        return Problem("Your Claude account is at its rate limit. Wait a minute and try again.")
    if isinstance(error, (anthropic.APIConnectionError, anthropic.InternalServerError)):
        return Problem("Claude can't be reached right now. Try again in a moment.")
    return Problem("Claude couldn't answer that. Try again, or start a new chat.")


# Accounts

def account(conn: sqlite3.Connection, user_id: int) -> dict | None:
    row = conn.execute("SELECT * FROM ai_accounts WHERE user_id = ?", (user_id,)).fetchone()
    return {**dict(row), "note_lists": json.loads(row["note_lists"])} if row else None


def save_key(conn: sqlite3.Connection, secret: str, user_id: int, key: str) -> None:
    """Keeps the model and the notes choices when it replaces a key."""
    sealed = Fernet(secret.encode()).encrypt(key.encode()).decode()
    conn.execute(
        """INSERT INTO ai_accounts (user_id, sealed_key, hint, model) VALUES (?, ?, ?, ?)
           ON CONFLICT (user_id) DO UPDATE SET sealed_key = excluded.sealed_key, hint = excluded.hint,
                                               updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')""",
        (user_id, sealed, key[-HINT:], DEFAULT_MODEL))
    conn.commit()


def unseal(secret: str, sealed: str) -> str:
    try:
        return Fernet(secret.encode()).decrypt(sealed.encode()).decode()
    except (InvalidToken, ValueError):
        raise Problem("Taskly can't read your API key any more (the server's own key changed). Add it again.",
                      key=True) from None


def forget_key(conn: sqlite3.Connection, user_id: int) -> bool:
    gone = conn.execute("DELETE FROM ai_accounts WHERE user_id = ?", (user_id,)).rowcount > 0
    conn.commit()
    return gone


def choose(conn: sqlite3.Connection, user_id: int, model: str | None, note_lists: list[str] | None) -> None:
    if model is not None:
        conn.execute("UPDATE ai_accounts SET model = ? WHERE user_id = ?", (model, user_id))
    if note_lists is not None:
        conn.execute("UPDATE ai_accounts SET note_lists = ? WHERE user_id = ?", (json.dumps(note_lists), user_id))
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


def cost_micros(model: str, usage) -> int:
    """About what an answer cost, in millionths of a dollar."""
    new, wrote, read = (usage.input_tokens or 0, usage.cache_creation_input_tokens or 0,
                        usage.cache_read_input_tokens or 0)
    prices = MODELS[model][new + wrote + read > LONG_PROMPT]
    return round(new * prices["input"] + wrote * prices["write"] + read * prices["read"]
                 + (usage.output_tokens or 0) * prices["output"])


def record(conn: sqlite3.Connection, user_id: int, model: str, usage) -> None:
    prompt = (usage.input_tokens or 0) + (usage.cache_creation_input_tokens or 0) + (usage.cache_read_input_tokens or 0)
    conn.execute(
        """INSERT INTO ai_usage (user_id, day, input_tokens, output_tokens, cost_micros) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (user_id, day) DO UPDATE SET input_tokens = input_tokens + excluded.input_tokens,
               output_tokens = output_tokens + excluded.output_tokens, cost_micros = cost_micros + excluded.cost_micros""",
        (user_id, _today(), prompt, usage.output_tokens or 0, cost_micros(model, usage)))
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
