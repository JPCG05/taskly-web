"""The page's side of reminders (reminders.py): the server's public key, a device's subscription,
a test notification, and the user's reminder switches. All need a connection; none is queued."""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Request
from pydantic import AfterValidator, BaseModel, ConfigDict, StringConstraints

from . import reminders
from .auth import CurrentUser
from .deps import Conn
from .oauth_routes import site
from .routes import DueTime, DueZone


def _push_service(endpoint: str) -> str:
    if not reminders.push_host_allowed(endpoint):
        raise ValueError("not a push service this server sends to")
    return endpoint


Endpoint = Annotated[str, StringConstraints(max_length=1000), AfterValidator(_push_service)]
Key = Annotated[str, StringConstraints(min_length=1, max_length=200, pattern=r"^[A-Za-z0-9_\-]+=*$")]

router = APIRouter(prefix="/api")


class Keys(BaseModel):
    p256dh: Key
    auth: Key


class Subscription(BaseModel):
    """What the browser's PushSubscription.toJSON() gives, plus the device's zone."""
    endpoint: Endpoint
    keys: Keys
    time_zone: DueZone | None = None


class Device(BaseModel):
    endpoint: Annotated[str, StringConstraints(max_length=1000)]


class ReminderSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")
    due: bool | None = None
    morning: bool | None = None
    morning_at: DueTime | None = None
    debrief: bool | None = None


@router.get("/push/key")
def push_key(user: CurrentUser, conn: Conn) -> dict:
    return {"key": reminders.vapid_public(conn)}


@router.put("/push/subscription", status_code=204)
def subscribe(body: Subscription, request: Request, user: CurrentUser, conn: Conn) -> None:
    reminders.subscribe(conn, user["id"], body.endpoint, body.keys.p256dh, body.keys.auth, site(request), body.time_zone)


@router.post("/push/subscription/remove", status_code=204)
def unsubscribe(body: Device, user: CurrentUser, conn: Conn) -> None:
    """A POST, not a DELETE with a body, which some clients drop. Removing one that isn't there is fine."""
    reminders.unsubscribe(conn, user["id"], body.endpoint)


@router.post("/push/test", status_code=204)
def test(body: Device, user: CurrentUser, conn: Conn) -> None:
    """Send a notification to this device now. 404: the server doesn't have it (turn reminders on again);
    409: its push service refused it."""
    if reminders.device(conn, user["id"], body.endpoint) is None:
        raise HTTPException(status_code=404, detail="This device isn't signed up for reminders")
    payload = reminders.Reminder(user["id"], "test", "Reminders are on",
                                 "This is how a Taskly reminder looks on this device.", "test").payload()
    if not reminders.deliver(conn, user["id"], payload, only=body.endpoint):
        raise HTTPException(status_code=409, detail="The browser's push service didn't take it. Try turning reminders off and on.")


@router.get("/reminders")
def get_settings(user: CurrentUser, conn: Conn) -> dict:
    return reminders.settings(conn, user["id"])


@router.patch("/reminders")
def update_settings(body: ReminderSettings, user: CurrentUser, conn: Conn) -> dict:
    changes = {name: value for name, value in body.model_dump().items() if value is not None}
    return reminders.update_settings(conn, user["id"], changes)
