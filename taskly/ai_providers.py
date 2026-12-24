"""Talking to the chat's AIs: Claude (through its SDK), Gemini and ChatGPT (over plain HTTP), and a model on the
person's own computer (Ollama), which only their browser can reach: for that one this makes the request the page sends
and reads the answer it brings back.

ai_chat.py keeps every conversation in one shape, the Messages API's: messages of `text`, `thinking`, `tool_use` and
`tool_result` blocks. What another provider needs back exactly as it came (Gemini's thought signatures, ChatGPT's
encrypted reasoning) travels on the block it came with, under the provider's name, and goes back in place of it. A conversation stays with the provider it began with (ai_routes.py
refuses another), so what one company was sent never goes to the next."""

import asyncio
import json
import uuid
from dataclasses import dataclass

import anthropic
import httpx2

from . import ai
from .ai import Problem, Usage

# Fixed here, so a variable in the server's environment can't send people's keys elsewhere.
CLAUDE = "https://api.anthropic.com"
GEMINI = "https://generativelanguage.googleapis.com/v1beta/models"
OPENAI = "https://api.openai.com/v1"
TIMEOUT = 90.0
RETRY_AFTER = 1.0  # seconds
MAX_TOKENS = 8_000
LOCAL_CONTEXT = 32_768  # tokens; Ollama's own default (4,096 on most computers) would cut off the instructions


@dataclass(frozen=True)
class Answer:
    content: list[dict]
    stop: str  # "end"; "refusal"; "long": out of room; "bad": nothing usable
    usage: Usage


async def check(provider: str, key: str, transport: httpx2.AsyncBaseTransport | None = None) -> None:
    """Asks about the default model, which costs nothing. A Problem when the key doesn't work."""
    model = ai.PROVIDERS[provider].default
    if provider == "claude":
        async with _claude(key, transport) as client:
            try:
                await client.models.retrieve(model)
            except anthropic.AnthropicError as error:
                raise _claude_problem(error) from None
    elif provider == "gemini":
        await _http(provider, "GET", f"{GEMINI}/{model}", {"x-goog-api-key": key}, None, transport)
    else:
        await _http(provider, "GET", f"{OPENAI}/models/{model}", {"authorization": f"Bearer {key}"}, None, transport)


async def ask(provider: str, key: str, model: str, system: str, tools: list[dict], messages: list[dict],
              transport: httpx2.AsyncBaseTransport | None = None) -> Answer:
    """The next answer in the conversation. transport: tests hand in one that answers as the provider."""
    how = {"claude": _ask_claude, "gemini": _ask_gemini, "openai": _ask_openai}[provider]
    return await how(key, model, system, tools, messages, transport)


# Claude

def _claude(key: str, transport) -> anthropic.AsyncAnthropic:
    http = httpx2.AsyncClient(transport=transport, timeout=TIMEOUT) if transport else None
    return anthropic.AsyncAnthropic(api_key=key, base_url=CLAUDE, timeout=TIMEOUT, max_retries=1, http_client=http)


async def _ask_claude(key, model, system, tools, messages, transport) -> Answer:
    async def send(history):
        return await client.messages.create(
            model=model, max_tokens=MAX_TOKENS, tools=tools, messages=history,
            system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
            cache_control={"type": "ephemeral"}, output_config={"effort": "medium"})

    async with _claude(key, transport) as client:
        try:
            try:
                answer = await send(messages)
            except anthropic.BadRequestError as error:
                # Its thinking no longer fits the conversation, say after a deploy changed SYSTEM: go on without it.
                plain = [{**message, "content": [b for b in message["content"] if b["type"] not in ("thinking", "redacted_thinking")]}
                         for message in messages]
                if "thinking" not in str(error).lower() or plain == messages:
                    raise
                answer = await send(plain)
        except anthropic.AnthropicError as error:
            raise _claude_problem(error) from None
    used = answer.usage
    return Answer([block.model_dump(mode="json", exclude_none=True) for block in answer.content],
                  {"end_turn": "end", "stop_sequence": "end", "tool_use": "end", "max_tokens": "long",
                   "refusal": "refusal"}.get(answer.stop_reason, "bad"),
                  Usage(used.input_tokens or 0, used.cache_creation_input_tokens or 0,
                        used.cache_read_input_tokens or 0, used.output_tokens or 0))


def _claude_problem(error: anthropic.AnthropicError) -> Problem:
    """The provider's own text stays out, here and below: it can quote what was sent."""
    if isinstance(error, anthropic.AuthenticationError):
        return _problem("claude", "key")
    if isinstance(error, anthropic.PermissionDeniedError):
        return _problem("claude", "model")
    if isinstance(error, anthropic.PaymentRequiredError) or "credit balance" in str(error).lower():
        return _problem("claude", "credit")
    if isinstance(error, anthropic.RateLimitError):
        return _problem("claude", "rate")
    if isinstance(error, (anthropic.APIConnectionError, anthropic.InternalServerError)):
        return _problem("claude", "away")
    return _problem("claude", "other")


def _problem(provider: str, kind: str) -> Problem:
    name = ai.name_of(provider)
    if kind == "key":
        return Problem(f"{name} didn't accept your API key. Check it in the chat's settings.", key=True)
    if kind == "model":
        return Problem(f"Your {name} API key isn't allowed to use this model. Pick another in the chat's settings.", key=True)
    if kind == "credit":
        return Problem(f"Your {name} account is out of credit. Add some at {ai.PROVIDERS[provider].billing}.")
    if kind == "day":
        return Problem(f"You've used today's free messages on your {name} key. Google starts a new day at midnight "
                       "Pacific time. Another model, or another AI in the chat's settings, works now.")
    if kind == "rate":
        return Problem(f"Your {name} account is at its rate limit. Wait a minute and try again.")
    if kind == "away":
        return Problem(f"{name} can't be reached right now. Try again in a moment.")
    return Problem(f"{name} couldn't answer that. Try again, or start a new chat.")


# Gemini and ChatGPT

async def _http(provider: str, method: str, url: str, headers: dict, body: dict | None, transport) -> dict:
    """The answer's JSON, tried twice when they're busy. A Problem for any failure."""
    async with httpx2.AsyncClient(transport=transport, timeout=TIMEOUT) as client:
        for last in (False, True):
            try:
                response = await client.request(method, url, headers=headers, json=body)
                answer = response.json()
            except httpx2.TimeoutException:
                raise _problem(provider, "away") from None  # a second try would outlast the page's patience
            except (httpx2.HTTPError, ValueError):
                response = answer = None
            if response is not None and response.status_code < 500:
                break
            if last:
                raise _problem(provider, "away")
            await asyncio.sleep(RETRY_AFTER)
    if response.is_success and isinstance(answer, dict):
        return answer
    error = answer.get("error") if isinstance(answer, dict) else None
    raise _problem(provider, _kind(provider, response.status_code, error if isinstance(error, dict) else {}))


def _kind(provider: str, status: int, error: dict) -> str:
    said = json.dumps(error)
    if status == 401 or "API_KEY_INVALID" in said:
        return "key"
    if status == 402 or "insufficient_quota" in said or "credits are depleted" in said:
        return "credit"
    if status in (403, 404):
        return "model"
    if status == 429:
        return "day" if provider == "gemini" and "PerDay" in said else "rate"
    return "other"


def _call_id() -> str:
    return f"call_{uuid.uuid4().hex}"


async def _ask_gemini(key, model, system, tools, messages, transport) -> Answer:
    body = {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": _gemini_contents(messages),
        "tools": [{"functionDeclarations": [{"name": tool["name"], "description": tool["description"],
                                             "parametersJsonSchema": tool["input_schema"]} for tool in tools]}],
        "generationConfig": {"maxOutputTokens": MAX_TOKENS, "thinkingConfig": {"thinkingLevel": "LOW"}},
        "store": False,  # else a paid project keeps the conversation in its logs
    }
    answer = await _http("gemini", "POST", f"{GEMINI}/{model}:generateContent", {"x-goog-api-key": key}, body, transport)
    counts = answer.get("usageMetadata") or {}
    read = counts.get("cachedContentTokenCount") or 0
    usage = Usage(max((counts.get("promptTokenCount") or 0) - read, 0), 0, read,
                  (counts.get("candidatesTokenCount") or 0) + (counts.get("thoughtsTokenCount") or 0))
    candidate = (answer.get("candidates") or [{}])[0]
    reason = candidate.get("finishReason")
    if (answer.get("promptFeedback") or {}).get("blockReason") or reason in ("SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII"):
        return Answer([], "refusal", usage)
    content = []
    for part in (candidate.get("content") or {}).get("parts") or []:
        if part.get("functionCall"):
            call = part["functionCall"]
            content.append({"type": "tool_use", "id": call.get("id") or _call_id(), "name": call["name"],
                            "input": call.get("args") or {}, "gemini": part})
        elif part.get("text") and not part.get("thought"):
            content.append({"type": "text", "text": part["text"], "gemini": part})
        else:  # a thought, or only a signature
            content.append({"type": "thinking", "thinking": "", "gemini": part})
    return Answer(content, {"STOP": "end", "MAX_TOKENS": "long"}.get(reason, "bad"), usage)


def _gemini_contents(messages: list[dict]) -> list[dict]:
    calls = {block["id"]: block["gemini"]["functionCall"] for message in messages for block in message["content"]
             if block["type"] == "tool_use"}
    contents = []
    for message in messages:
        parts = []
        for block in message["content"]:
            if message["role"] == "assistant":
                parts.append(block["gemini"])
            elif block["type"] == "text":
                parts.append({"text": block["text"]})
            else:
                call = calls[block["tool_use_id"]]
                parts.append({"functionResponse": {
                    "name": call["name"], **({"id": call["id"]} if call.get("id") else {}),
                    "response": {"error" if block.get("is_error") else "result": block.get("content")}}})
        contents.append({"role": "model" if message["role"] == "assistant" else "user", "parts": parts})
    return contents


async def _ask_openai(key, model, system, tools, messages, transport) -> Answer:
    body = {
        "model": model, "instructions": system, "input": _openai_input(messages), "max_output_tokens": MAX_TOKENS,
        "tools": [{"type": "function", "name": tool["name"], "description": tool["description"],
                   "parameters": tool["input_schema"], "strict": False} for tool in tools],
        "store": False,  # nothing kept there to go on from: the reasoning comes back encrypted, to send again
    }
    answer = await _http("openai", "POST", f"{OPENAI}/responses", {"authorization": f"Bearer {key}"}, body, transport)
    counts = answer.get("usage") or {}
    details = counts.get("input_tokens_details") or {}
    read, wrote = details.get("cached_tokens") or 0, details.get("cache_write_tokens") or 0
    usage = Usage(max((counts.get("input_tokens") or 0) - read - wrote, 0), wrote, read, counts.get("output_tokens") or 0)
    stop = "end" if answer.get("status") == "completed" else "bad"
    if answer.get("status") == "incomplete":
        why = (answer.get("incomplete_details") or {}).get("reason")
        stop = {"max_output_tokens": "long", "content_filter": "refusal"}.get(why, "bad")
    content = []
    for item in answer.get("output") or []:
        if item.get("type") == "function_call":
            try:
                given = json.loads(item.get("arguments") or "{}")
            except ValueError:
                given = None
            if not isinstance(given, dict):
                return Answer([], "bad", usage)
            content.append({"type": "tool_use", "id": item["call_id"], "name": item["name"], "input": given, "openai": item})
        elif item.get("type") == "message":
            parts = item.get("content") or []
            if any(part.get("type") == "refusal" for part in parts):
                return Answer([], "refusal", usage)
            text = "".join(part.get("text") or "" for part in parts)
            if text:
                content.append({"type": "text", "text": text, "openai": item})
        else:
            content.append({"type": "thinking", "thinking": "", "openai": item})
    return Answer(content, stop, usage)


def _openai_input(messages: list[dict]) -> list[dict]:
    items = []
    for message in messages:
        for block in message["content"]:
            if message["role"] == "assistant":
                items.append(block["openai"])
            elif block["type"] == "text":
                items.append({"role": "user", "content": block["text"]})
            else:
                items.append({"type": "function_call_output", "call_id": block["tool_use_id"], "output": _result(block)})
    return items


def _result(block: dict) -> str:
    text = str(block.get("content") or "")
    return f"Error: {text}" if block.get("is_error") else text


# A model on the person's own computer (Ollama)

def local_request(model: str, system: str, tools: list[dict], messages: list[dict]) -> dict:
    """The body the page posts to Ollama's /api/chat."""
    names = {block["id"]: block["name"] for message in messages for block in message["content"] if block["type"] == "tool_use"}
    history = [{"role": "system", "content": system}]
    for message in messages:
        text = "\n\n".join(block["text"] for block in message["content"] if block["type"] == "text")
        if message["role"] == "assistant":
            thought = "".join(block.get("thinking") or "" for block in message["content"] if block["type"] == "thinking")
            calls = [{"type": "function", "function": {"name": block["name"], "arguments": block["input"]}}
                     for block in message["content"] if block["type"] == "tool_use"]
            history.append({"role": "assistant", "content": text, **({"thinking": thought} if thought else {}),
                            **({"tool_calls": calls} if calls else {})})
            continue
        history += [{"role": "tool", "tool_name": names.get(block["tool_use_id"], "unknown"), "content": _result(block)}
                    for block in message["content"] if block["type"] == "tool_result"]
        if text:
            history.append({"role": "user", "content": text})
    return {"model": model, "messages": history, "stream": False, "options": {"num_ctx": LOCAL_CONTEXT},
            "tools": [{"type": "function", "function": {"name": tool["name"], "description": tool["description"],
                                                        "parameters": tool["input_schema"]}} for tool in tools]}


def local_answer(given: dict) -> Answer:
    """What the page brought back from Ollama. It can be anything, so whatever has the wrong shape is "bad"."""
    message = given.get("message")
    if not isinstance(message, dict):
        return Answer([], "bad", Usage())
    content = []
    if isinstance(message.get("thinking"), str) and message["thinking"]:
        content.append({"type": "thinking", "thinking": message["thinking"]})
    if isinstance(message.get("content"), str) and message["content"].strip():
        content.append({"type": "text", "text": message["content"].strip()})
    calls = message.get("tool_calls") or []
    for call in calls if isinstance(calls, list) else [None]:
        asked = call.get("function") if isinstance(call, dict) else None
        if not isinstance(asked, dict) or not isinstance(asked.get("name"), str) or not isinstance(asked.get("arguments") or {}, dict):
            return Answer([], "bad", Usage())
        content.append({"type": "tool_use", "id": _call_id(), "name": asked["name"], "input": asked.get("arguments") or {}})
    count = lambda name: given[name] if type(given.get(name)) is int and 0 <= given[name] < 10**9 else 0
    return Answer(content, "long" if given.get("done_reason") == "length" else "end",
                  Usage(count("prompt_eval_count"), 0, 0, count("eval_count")))
