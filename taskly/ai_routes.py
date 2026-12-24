"""The page's side of the chat: the person's own AI, its API key and choices, and the messages (ai_chat.py).

The key goes one way, in: no answer carries it, only its last characters. A problem with it is a 409 or a 422, never
a 401, which would log the page out."""

import json
import re
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, StringConstraints, field_validator

from . import ai, ai_chat, ai_providers
from .auth import CurrentUser
from .deps import Conn
from .routes import DueDate, DueTime, DueZone

router = APIRouter(prefix="/api/ai")

MAX_HISTORY = 400_000  # characters of a conversation; the page suggests a new chat well before
MAX_ANSWER = 100_000  # characters of one answer from a model on the person's computer
ProviderName = Literal["claude", "gemini", "openai"]


def _chat(request: Request) -> ai_chat.Chat:
    chat = request.app.state.chat
    if chat is None:
        raise HTTPException(status_code=404, detail="The chat isn't set up on this server")
    return chat


@router.get("")
def status(request: Request, user: CurrentUser, conn: Conn) -> dict:
    """{available, provider: the AI chosen or null, hint: its key's last characters ("" for the person's own model,
    null with none chosen), model, note_lists: ids, saved: {provider: hint} of every AI set up, my_lists: [{id, name}]
    (the ones the person owns, all the chat sees), usage: {today, limit, month_dollars}}."""
    account = ai.account(conn, user["id"])
    mine = ai.own_lists(conn, user["id"])
    ids = {row["id"] for row in mine}
    return {"available": request.app.state.chat is not None, "provider": account["provider"] if account else None,
            "hint": account["hint"] if account else None,
            "model": account["model"] if account else ai.PROVIDERS[ai.DEFAULT].default,
            "note_lists": [id for id in account["note_lists"] if id in ids] if account else [],
            "saved": ai.saved(conn, user["id"]), "my_lists": mine, "usage": ai.spent(conn, user["id"])}


class Key(BaseModel):
    provider: ProviderName = "claude"  # left out by a page from before there was a choice
    key: Annotated[str, StringConstraints(strip_whitespace=True, max_length=400)]


def _looks_wrong(provider: str, key: str) -> str | None:
    """Catches a wrong paste, or a key for one company given for another, before it's sent anywhere."""
    if not re.fullmatch(r"[\x21-\x7e]{20,}", key):
        return "That doesn't look like an API key. Copy it again, whole."
    if provider == "claude" and not key.startswith("sk-ant-"):
        return "That isn't a Claude API key: they start with sk-ant-"
    if provider == "openai" and (not key.startswith("sk-") or key.startswith("sk-ant-")):
        return "That isn't an OpenAI API key: they start with sk- (and Claude's with sk-ant-)"
    if provider == "gemini" and key.startswith("sk-"):
        return "That isn't a Gemini API key: one that starts with sk- is OpenAI's or Claude's"
    return None


@router.put("/key", status_code=204)
async def set_key(body: Key, request: Request, user: CurrentUser, conn: Conn) -> None:
    chat = _chat(request)
    if wrong := _looks_wrong(body.provider, body.key):
        raise HTTPException(status_code=422, detail=wrong)
    try:
        await ai_providers.check(body.provider, body.key, chat.transport)
    except ai.Problem as problem:
        if problem.key:
            raise HTTPException(status_code=422, detail=f"{ai.name_of(body.provider)} didn't accept that key. Copy it again, whole.") from None
        raise HTTPException(status_code=409, detail=str(problem)) from None
    ai.save_key(conn, request.app.state.settings.ai_keys_key, user["id"], body.provider, body.key)


class Local(BaseModel):
    model: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[\w.:/-]{1,200}$")]  # Ollama's name for it


@router.put("/local", status_code=204)
def set_local(body: Local, request: Request, user: CurrentUser, conn: Conn) -> None:
    """Chats with a model on the person's own computer, which the page has found there."""
    _chat(request)
    ai.save_local(conn, user["id"], body.model)


@router.delete("/key", status_code=204)
def remove_key(user: CurrentUser, conn: Conn, provider: ProviderName | Literal["local"] | None = None) -> None:
    """One AI's, or without a name the one chosen."""
    chosen = ai.account(conn, user["id"])
    if provider or chosen:
        ai.forget_key(conn, user["id"], provider or chosen["provider"])


class Choices(BaseModel):
    provider: ProviderName | Literal["local"] | None = None  # one already set up; left out, the one chosen
    model: Annotated[str, StringConstraints(max_length=200)] | None = None
    note_lists: Annotated[list[UUID], Field(max_length=500)] | None = None  # the lists whose notes may be sent to it


@router.patch("", status_code=204)
def choose(body: Choices, request: Request, user: CurrentUser, conn: Conn) -> None:
    _chat(request)
    chosen = ai.account(conn, user["id"])
    provider = body.provider or (chosen["provider"] if chosen else None)
    if provider not in ai.saved(conn, user["id"]):
        raise HTTPException(status_code=409, detail="Add your API key first")
    if body.model is not None and (provider == ai.LOCAL or body.model not in ai.PROVIDERS[provider].models):
        raise HTTPException(status_code=422, detail="There is no such model here")
    noted = None
    if body.note_lists is not None:
        noted = sorted({str(id) for id in body.note_lists})
        if not set(noted) <= {row["id"] for row in ai.own_lists(conn, user["id"])}:
            raise HTTPException(status_code=422, detail="Only the notes of your own lists can be sent")
    ai.choose(conn, user["id"], provider, body.model, noted)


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

    def fits(self, provider: str) -> bool:
        """Whether the AI's part is as that provider gave it (ai_providers.py sends it back as it came)."""
        kind = {"text": "text", "tool_use": "functionCall"}
        return self.role == "user" or provider in ("claude", "local") or all(
            isinstance(own := block.get(provider), dict)
            and (provider == "openai" or block["type"] not in kind or isinstance(own.get(kind[block["type"]]), (str, dict)))
            for block in self.content)


class ChatBody(BaseModel):
    messages: Annotated[list[Message], Field(max_length=1000)]  # the conversation so far, as the last answer gave it
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)] | None = None
    approvals: dict[str, bool] = {}  # by the pending change's id
    provider: ProviderName | Literal["local"] = "claude"  # the conversation's, as the last answer gave it
    answer: dict | None = None  # what the model on the person's computer said to the last `ask`
    stream: bool = False  # answer as it goes (a page from before doesn't ask for it)
    today: DueDate  # the person's date, time and zone
    time: DueTime
    zone: DueZone

    @field_validator("messages")
    @classmethod
    def _bounded(cls, messages: list[Message]) -> list[Message]:
        if sum(len(json.dumps(message.content)) for message in messages) > MAX_HISTORY:
            raise ValueError("too long")
        return messages

    @field_validator("answer")
    @classmethod
    def _short(cls, answer: dict | None) -> dict | None:
        if answer is not None and len(json.dumps(answer)) > MAX_ANSWER:
            raise ValueError("too long")
        return answer


@router.post("/chat")
async def talk(body: ChatBody, request: Request, user: CurrentUser, conn: Conn):
    """The conversation after the person's text, their answers to the pending changes, or neither (try again). With
    `stream`, the events of Chat.stream, the last with that conversation; a refusal before it begins is still a status."""
    chat = _chat(request)
    if not body.text and not body.messages:
        raise HTTPException(status_code=422, detail="Say something first")
    account = ai.account(conn, user["id"])
    if account is None:
        raise HTTPException(status_code=409, detail="Choose an AI in the chat's settings first")
    if not all(message.fits(body.provider) for message in body.messages):
        raise HTTPException(status_code=422, detail="That isn't a conversation of this chat")
    if body.text and account["provider"] != ai.LOCAL and not ai.count_message(conn, user["id"]):
        raise HTTPException(status_code=409, detail=f"That's {ai.DAILY_MESSAGES} messages today, the most Taskly sends. Come back tomorrow.")
    now = f"{ai_chat._day_name(body.today)}, {body.today}, {body.time} in {body.zone}"
    turn = (user, [message.model_dump() for message in body.messages], body.text, body.approvals, now, body.today,
            body.provider, body.answer)
    if body.stream:
        async def lines():
            async for event in chat.stream(*turn):
                yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
        return StreamingResponse(lines(), media_type="text/event-stream")  # which Caddy passes on without waiting
    try:
        return await chat.reply(*turn)
    except ai.Problem as problem:
        raise HTTPException(status_code=409, detail=str(problem)) from None
