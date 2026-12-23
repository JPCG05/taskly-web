"""The page's side of the chat: the person's own Claude API key and choices, and the messages (ai_chat.py).

The key goes one way, in: no answer carries it, only its last characters. A problem with it is a 409 or a 422, never
a 401, which would log the page out."""

import json
import re
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, StringConstraints, field_validator

from . import ai, ai_chat
from .auth import CurrentUser
from .deps import Conn
from .routes import DueDate, DueTime, DueZone

router = APIRouter(prefix="/api/ai")

MAX_HISTORY = 400_000  # characters of a conversation; the page suggests a new chat well before


def _chat(request: Request) -> ai_chat.Chat:
    chat = request.app.state.chat
    if chat is None:
        raise HTTPException(status_code=404, detail="The chat isn't set up on this server")
    return chat


@router.get("")
def status(request: Request, user: CurrentUser, conn: Conn) -> dict:
    """{available, hint: the key's last characters or null, model, models, note_lists: ids, my_lists: [{id, name}]
    (the ones the person owns, all the chat sees), usage: {today, limit, month_dollars}}."""
    account = ai.account(conn, user["id"])
    mine = ai.own_lists(conn, user["id"])
    ids = {row["id"] for row in mine}
    return {"available": request.app.state.chat is not None, "hint": account["hint"] if account else None,
            "model": account["model"] if account else ai.DEFAULT_MODEL,
            "note_lists": [id for id in account["note_lists"] if id in ids] if account else [],
            "my_lists": mine, "usage": ai.spent(conn, user["id"])}


class Key(BaseModel):
    key: Annotated[str, StringConstraints(strip_whitespace=True, max_length=400)]


@router.put("/key", status_code=204)
async def set_key(body: Key, request: Request, user: CurrentUser, conn: Conn) -> None:
    chat = _chat(request)
    if not re.fullmatch(r"sk-ant-[\x21-\x7e]{10,}", body.key):
        raise HTTPException(status_code=422, detail="That isn't a Claude API key: they start with sk-ant-")
    try:
        await chat.check_key(body.key)
    except ai.Problem as problem:
        if problem.key:
            raise HTTPException(status_code=422, detail="Claude didn't accept that key. Copy it again, whole.") from None
        raise HTTPException(status_code=409, detail=str(problem)) from None
    ai.save_key(conn, request.app.state.settings.ai_keys_key, user["id"], body.key)


@router.delete("/key", status_code=204)
def remove_key(user: CurrentUser, conn: Conn) -> None:
    ai.forget_key(conn, user["id"])


class Choices(BaseModel):
    model: Literal["claude-haiku-5-5", "claude-sonnet-5-6"] | None = None
    note_lists: Annotated[list[UUID], Field(max_length=500)] | None = None  # the lists whose notes may be sent


@router.patch("", status_code=204)
def choose(body: Choices, request: Request, user: CurrentUser, conn: Conn) -> None:
    _chat(request)
    if ai.account(conn, user["id"]) is None:
        raise HTTPException(status_code=409, detail="Add your Claude API key first")
    noted = None
    if body.note_lists is not None:
        noted = sorted({str(id) for id in body.note_lists})
        if not set(noted) <= {row["id"] for row in ai.own_lists(conn, user["id"])}:
            raise HTTPException(status_code=422, detail="Only the notes of your own lists can be sent")
    ai.choose(conn, user["id"], body.model, noted)


class Message(BaseModel):
    role: Literal["user", "assistant"]
    content: Annotated[list[dict], Field(min_length=1, max_length=200)]

    @field_validator("content")
    @classmethod
    def _known_blocks(cls, blocks: list[dict]) -> list[dict]:
        needs = {"text": {"text": str}, "thinking": {}, "redacted_thinking": {},
                 "tool_use": {"id": str, "name": str, "input": dict}, "tool_result": {"tool_use_id": str}}
        for block in blocks:
            fields = needs.get(block.get("type")) if isinstance(block.get("type"), str) else None
            if fields is None or any(not isinstance(block.get(name), kind) for name, kind in fields.items()):
                raise ValueError("not a message of this chat")
        return blocks


class ChatBody(BaseModel):
    messages: Annotated[list[Message], Field(max_length=1000)]  # the conversation so far, as the last answer gave it
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)] | None = None
    approvals: dict[str, bool] = {}  # by the pending change's id
    today: DueDate  # the person's date, time and zone
    time: DueTime
    zone: DueZone

    @field_validator("messages")
    @classmethod
    def _bounded(cls, messages: list[Message]) -> list[Message]:
        if sum(len(json.dumps(message.content)) for message in messages) > MAX_HISTORY:
            raise ValueError("too long")
        return messages


@router.post("/chat")
async def talk(body: ChatBody, request: Request, user: CurrentUser, conn: Conn) -> dict:
    """The conversation after the person's text, their answers to the pending changes, or neither (try again)."""
    chat = _chat(request)
    if not body.text and not body.messages:
        raise HTTPException(status_code=422, detail="Say something first")
    if ai.account(conn, user["id"]) is None:
        raise HTTPException(status_code=409, detail="Add your Claude API key first")
    if body.text and not ai.count_message(conn, user["id"]):
        raise HTTPException(status_code=409, detail=f"That's {ai.DAILY_MESSAGES} messages today, the most Taskly sends. Come back tomorrow.")
    now = f"{ai_chat._day_name(body.today)}, {body.today}, {body.time} in {body.zone}"
    try:
        return await chat.reply(user, [message.model_dump() for message in body.messages], body.text, body.approvals,
                                now, body.today)
    except ai.Problem as problem:
        raise HTTPException(status_code=409, detail=str(problem)) from None
