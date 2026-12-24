from pathlib import Path

from cryptography.fernet import Fernet
from pydantic import ValidationInfo, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Where `npm run build` in frontend/ writes the page. Not in git.
PACKAGE_STATIC = Path(__file__).parent / "static"


class Settings(BaseSettings):
    """Read from the environment and `.env` in the working directory."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # The SQLite file. docker-compose.yml sets it to /data/taskly.db, on the mounted volume.
    db_path: str = "./data/taskly.db"

    # The built page. If the folder doesn't exist (no build yet), the API runs without a page.
    static_dir: str = str(PACKAGE_STATIC)

    # FastAPI's /docs, /redoc and /openapi.json. Off on the VM: the site is public and /docs
    # loads its viewer from a CDN. API_DOCS=true in a local .env turns them on.
    api_docs: bool = False

    # Send reminders to devices (reminders.py) from a loop in the app. Tests turn it off.
    reminders: bool = True

    # Google Calendar (google_routes.py, calendar_sync.py). All three empty: the feature is off and the page
    # hides it. The client is a Google Cloud project's OAuth client (README, "Google Calendar"); the key is a
    # Fernet key that encrypts the stored Google refresh tokens, so the database and its backups alone can't
    # reach anyone's calendar. Make one with: python -m taskly.calendar_sync new-key
    google_client_id: str = ""
    google_client_secret: str = ""
    google_token_key: str = ""
    # The background sync. Tests turn it off and run a pass themselves.
    google_worker: bool = True

    # The chat (ai_routes.py). A Fernet key that encrypts each person's own Claude API key; empty: no chat.
    # Not GOOGLE_TOKEN_KEY, so either can change alone. Make one with: python -m taskly.ai new-key
    ai_keys_key: str = ""

    @field_validator("google_token_key", "ai_keys_key")
    @classmethod
    def _fernet_key(cls, key: str, info: ValidationInfo) -> str:
        # Checked at start, not when the first token or API key arrives and then couldn't be stored.
        if key:
            try:
                Fernet(key.encode())
            except ValueError:
                module = "taskly.ai" if info.field_name == "ai_keys_key" else "taskly.calendar_sync"
                raise ValueError(f"{info.field_name.upper()} isn't a Fernet key: make one with "
                                 f"python -m {module} new-key") from None
        return key

    @property
    def google_enabled(self) -> bool:
        return bool(self.google_client_id and self.google_client_secret and self.google_token_key)
