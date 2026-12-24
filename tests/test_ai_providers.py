"""The chat with the other AIs, played here: Gemini and ChatGPT over HTTP, and a model on the person's computer, which
the page asks. The rules (what it sees, the yes before a change) are test_ai.py's; here is what each is sent."""
import json

import httpx2
import pytest

from conftest import new_list
from taskly import ai, ai_chat, ai_providers
from test_ai import KEY, NOW, FakeClaude, listen, results, say, settings, sse, use  # noqa: F401 (settings is a fixture)

GEMINI_KEY = "AIzaSy-maria-gemini-secret-5678"
OPENAI_KEY = "sk-proj-maria-openai-secret-9012"


@pytest.fixture(autouse=True)
def no_wait(monkeypatch):
    monkeypatch.setattr(ai_providers, "RETRY_AFTER", 0)


class Fake:
    """Answers with `answers`, in order: (status, body), or a body."""

    def __init__(self, host, header, key):
        self.host, self.header, self.key = host, header, key
        self.asked: list[tuple[str, str]] = []
        self.requests: list[dict] = []
        self.answers: list = []

    def __call__(self, request):
        assert request.url.host == self.host and self.key in request.headers[self.header] and self.key not in str(request.url)
        self.asked.append((request.method, request.url.path))
        if request.method == "POST":
            self.requests.append(json.loads(request.content))
        elif not self.answers:
            return httpx2.Response(200, json={})
        answer = self.answers.pop(0)
        status, body = answer if isinstance(answer, tuple) else (200, answer)
        if request.method == "GET" or status != 200:
            return httpx2.Response(status, json=body)
        if "gemini" in request.url.path:
            assert request.url.params["alt"] == "sse"
            return sse(*(body if isinstance(body, list) else [body]))
        assert self.requests[-1]["stream"] is True
        if "type" in body:  # an event of its own
            return sse(body)
        texts = [(i, part["text"]) for i, item in enumerate(body["output"]) for part in item.get("content") or [] if part.get("text")]
        return sse({"type": "response.created", "response": {}},
                   *({"type": "response.output_text.delta", "output_index": i, "delta": t} for i, text in texts for t in (text[:3], text[3:]) if t),
                   {"type": f"response.{body['status']}", "response": body})


def play(app, client, provider, fake):
    app.state.chat.transport = httpx2.MockTransport(fake)
    assert client.put("/api/ai/key", json={"provider": provider, "key": fake.key}).status_code == 204
    return fake


@pytest.fixture
def gemini(app, client):
    return play(app, client, "gemini", Fake("generativelanguage.googleapis.com", "x-goog-api-key", GEMINI_KEY))


@pytest.fixture
def openai(app, client):
    return play(app, client, "openai", Fake("api.openai.com", "authorization", OPENAI_KEY))


def g(*parts, reason="STOP"):
    return {"candidates": [{"content": {"role": "model", "parts": list(parts)}, "finishReason": reason}],
            "usageMetadata": {"promptTokenCount": 1000, "cachedContentTokenCount": 200, "candidatesTokenCount": 90, "thoughtsTokenCount": 10}}


def o(*items, status="completed", why=None):
    return {"status": status, "incomplete_details": {"reason": why} if why else None, "output": list(items),
            "usage": {"input_tokens": 1000, "input_tokens_details": {"cached_tokens": 200, "cache_write_tokens": 300}, "output_tokens": 100}}


def said(text):
    return {"type": "message", "id": "msg_1", "role": "assistant", "phase": "final_answer",
            "content": [{"type": "output_text", "text": text, "annotations": []}]}


EGGS = {"list": "Groceries", "titles": ["Eggs"]}


def titles(client):
    return [t["title"] for l in client.get("/api/sync").json()["lists"] for t in l["tasks"]]


def test_gemini_reads_and_changes_after_a_yes(client, gemini):
    new_list(client)
    assert gemini.asked == [("GET", "/v1beta/models/gemini-3.1-flash-lite")]
    read = {"functionCall": {"name": "list_lists", "args": {}, "id": "g1"}, "thoughtSignature": "SIG1"}
    write = {"functionCall": {"name": "add_tasks", "args": EGGS}, "thoughtSignature": "SIG2"}  # with no id
    gemini.answers = [g(read), g({"text": "Sure."}, write), g({"text": "Added.", "thoughtSignature": "SIG3"}), g({"text": "Bye"})]
    asked = say(client, "Eggs", provider="gemini")
    assert asked["provider"] == "gemini" and asked["pending"][0]["title"] == "Add 1 task to Groceries" and titles(client) == []
    done = say(client, None, asked["messages"], approvals={asked["pending"][0]["id"]: True}, provider="gemini")
    assert titles(client) == ["Eggs"] and done["error"] is None
    say(client, "Thanks", done["messages"], provider="gemini")

    last = gemini.requests[-1]
    assert last["store"] is False and last["systemInstruction"]["parts"][0]["text"] == ai_chat.SYSTEM
    declared = last["tools"][0]["functionDeclarations"]
    assert len(declared) == len(ai_chat.READS + ai_chat.WRITES) and "parametersJsonSchema" in declared[0]
    contents = last["contents"]
    assert [c["role"] for c in contents] == ["user", "model", "user", "model", "user", "model", "user"]
    assert contents[1]["parts"] == [read] and contents[3]["parts"] == [{"text": "Sure."}, write]  # as they came, signatures too
    first, second = contents[2]["parts"][0]["functionResponse"], contents[4]["parts"][0]["functionResponse"]
    assert (first["name"], first["id"]) == ("list_lists", "g1") and "Groceries" in first["response"]["result"]
    assert second["name"] == "add_tasks" and "id" not in second
    usage = client.get("/api/ai").json()["usage"]
    assert usage["month_dollars"] == pytest.approx(4 * (800 * 0.25 + 200 * 0.025 + 100 * 1.5) / 1e6)


def test_chatgpt_reads_and_changes_after_a_yes(client, openai):
    new_list(client)
    assert openai.asked == [("GET", "/v1/models/gpt-6-luna")]
    thinking = {"type": "reasoning", "id": "rs_1", "summary": [], "encrypted_content": "SEALED"}
    call = {"type": "function_call", "id": "fc_1", "call_id": "call_1", "name": "add_tasks", "arguments": json.dumps(EGGS)}
    openai.answers = [o(thinking, call), o(said("Added."))]
    asked = say(client, "Eggs", provider="openai")
    assert asked["pending"][0]["id"] == "call_1" and titles(client) == []
    done = say(client, None, asked["messages"], approvals={"call_1": True}, provider="openai")
    assert titles(client) == ["Eggs"] and done["messages"][-1]["content"][0]["text"] == "Added."
    last = openai.requests[-1]
    assert last["store"] is False and last["model"] == "gpt-6-luna" and last["instructions"] == ai_chat.SYSTEM
    assert last["input"][0]["role"] == "user" and last["input"][2:4] == [thinking, call]
    assert last["input"][4]["type"] == "function_call_output" and last["input"][4]["call_id"] == "call_1"
    assert all(tool["strict"] is False for tool in last["tools"])
    assert client.get("/api/ai").json()["usage"]["month_dollars"] == pytest.approx(
        2 * (500 * 0.10 + 300 * 0.125 + 200 * 0.01 + 100 * 0.5) / 1e6, abs=2e-6)  # rounded per answer


def test_a_model_on_the_persons_computer_is_asked_by_the_page(app, client, claude_never):
    new_list(client)
    assert client.put("/api/ai/local", json={"model": "qwen3:8b"}).status_code == 204
    status = client.get("/api/ai").json()
    assert (status["provider"], status["hint"], status["model"]) == ("local", "", "qwen3:8b")
    first = say(client, "Eggs")
    assert first["provider"] == "local" and first["pending"] == [] and first["error"] is None
    ask = first["ask"]
    assert ask["model"] == "qwen3:8b" and ask["stream"] is False and ask["options"]["num_ctx"] == ai_providers.LOCAL_CONTEXT
    assert ask["messages"][0] == {"role": "system", "content": ai_chat.SYSTEM} and "Eggs" in ask["messages"][1]["content"]

    def answer(reply, message, **more):
        return say(client, None, reply["messages"], provider="local", answer={"message": {"role": "assistant", **message}, "done_reason": "stop", **more})
    call = lambda name, arguments: {"content": "", "tool_calls": [{"function": {"name": name, "arguments": arguments}}]}
    second = answer(first, {**call("list_lists", {}), "thinking": "hm"})
    asked_back = second["ask"]["messages"]
    assert asked_back[2]["thinking"] == "hm" and asked_back[2]["tool_calls"][0]["function"]["name"] == "list_lists"
    assert asked_back[3]["role"] == "tool" and asked_back[3]["tool_name"] == "list_lists" and "Groceries" in asked_back[3]["content"]
    third = answer(second, call("add_tasks", EGGS))
    assert third["ask"] is None and third["pending"][0]["title"] == "Add 1 task to Groceries" and titles(client) == []
    # An answer can't run a change past the question.
    assert answer(third, {"content": "Done!"})["messages"][-1]["content"][0]["is_error"] and titles(client) == []
    fourth = say(client, None, third["messages"], provider="local", approvals={third["pending"][0]["id"]: True})
    assert titles(client) == ["Eggs"] and fourth["ask"]
    last = answer(fourth, {"content": "Added."})
    assert last["ask"] is None and last["messages"][-1]["content"] == [{"type": "text", "text": "Added."}]
    assert client.get("/api/ai").json()["usage"]["month_dollars"] == 0


@pytest.fixture
def claude_never(app):
    def refuse(request):
        raise AssertionError("the server asked an AI")
    app.state.chat.transport = httpx2.MockTransport(refuse)


@pytest.mark.parametrize("given", [
    {}, {"message": "hi"}, {"message": {"content": ""}}, {"message": {"tool_calls": "x"}}, {"message": {"tool_calls": [None]}},
    {"message": {"tool_calls": [{"function": {"name": "list_lists", "arguments": "x"}}]}},
    {"message": {"content": "a", "tool_calls": [{"function": {"name": "list_lists"}}]}, "done_reason": "length"}])
def test_a_strange_answer_from_the_persons_computer(client, claude_never, given):
    client.put("/api/ai/local", json={"model": "qwen3:8b"})
    first = say(client, "Hi")
    assert "cut short" in say(client, None, first["messages"], provider="local", answer=given)["error"]


def test_a_local_model_stops_after_many_steps(client, claude_never):
    client.put("/api/ai/local", json={"model": "qwen3:8b"})
    reply = say(client, "Hi")
    for _ in range(ai_chat.MAX_STEPS):
        assert reply["ask"]
        reply = say(client, None, reply["messages"], provider="local",
                    answer={"message": {"tool_calls": [{"function": {"name": "list_lists", "arguments": {}}}]}})
    assert reply["ask"] is None and "a lot of steps" in reply["error"]


def error(code, text, **more):
    return {"error": {"code": code, "message": text, **more}}


@pytest.mark.parametrize("answer, words", [
    ((400, error(400, "door code", details=[{"reason": "API_KEY_INVALID"}])), "didn't accept your API key"),
    ((429, error(429, "door code", details=[{"violations": [{"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}])), "today's free messages"),
    ((429, error(429, "door code", details=[{"violations": [{"quotaId": "GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}]}])), "rate limit"),
    ((404, error(404, "door code")), "Pick another"),
    ((400, error(400, "door code")), "couldn't answer"),
    (g(reason="SAFETY"), "declined"),
    (g(reason="MALFORMED_FUNCTION_CALL"), "cut short"),
    ({"promptFeedback": {"blockReason": "OTHER"}}, "declined"),
])
def test_geminis_failures_in_words(client, gemini, caplog, answer, words):
    gemini.answers = [answer]
    reply = say(client, "Hi")
    assert words in reply["error"] and "door code" not in reply["error"] + caplog.text and GEMINI_KEY not in caplog.text


@pytest.mark.parametrize("answer, words", [
    ((401, error("invalid_api_key", "x")), "didn't accept your API key"),
    ((429, error("insufficient_quota", "x")), "out of credit"),
    ((429, error("rate_limit_exceeded", "x")), "rate limit"),
    (o({"type": "message", "content": [{"type": "refusal", "refusal": "no"}]}), "declined"),
    (o({"type": "function_call", "call_id": "c", "name": "list_lists", "arguments": "{"}), "cut short"),
    (o({"type": "function_call", "call_id": "c", "name": "list_lists", "arguments": "{}"}, status="incomplete", why="max_output_tokens"), "cut short"),
])
def test_chatgpts_failures_in_words(client, openai, answer, words):
    openai.answers = [answer]
    assert words in say(client, "Hi")["error"]


def test_a_busy_provider_is_tried_twice(client, gemini):
    gemini.answers = [(503, error(503, "overloaded")), g({"text": "Hello"})]
    assert say(client, "Hi")["error"] is None
    gemini.answers = [(503, {}), (503, {})]
    assert "can't be reached" in say(client, "Hi")["error"] and gemini.answers == []


def test_a_key_each_and_one_chosen(app, client, gemini, conn):
    list_id = new_list(client)["id"]
    client.patch("/api/ai", json={"note_lists": [list_id]})
    play(app, client, "openai", Fake("api.openai.com", "authorization", OPENAI_KEY))
    status = client.get("/api/ai").json()
    assert status["provider"] == "openai" and status["saved"] == {"gemini": "5678", "openai": "9012"}
    assert status["note_lists"] == []  # the notes were allowed to Google, not to OpenAI
    assert client.patch("/api/ai", json={"model": "gemini-3.8-flash"}).status_code == 422
    assert client.patch("/api/ai", json={"provider": "claude"}).status_code == 409
    assert client.patch("/api/ai", json={"provider": "gemini", "model": "gemini-3.8-flash"}).status_code == 204
    status = client.get("/api/ai").json()
    assert (status["provider"], status["model"], status["note_lists"]) == ("gemini", "gemini-3.8-flash", [list_id])
    assert "secret" not in json.dumps([dict(row) for row in conn.execute("SELECT * FROM ai_accounts")])
    assert client.delete("/api/ai/key").status_code == 204
    status = client.get("/api/ai").json()  # it doesn't go on with OpenAI by itself
    assert status["provider"] is None and status["hint"] is None and status["saved"] == {"openai": "9012"}
    assert client.delete("/api/ai/key?provider=openai").status_code == 204
    assert client.get("/api/ai").json()["saved"] == {}


def test_a_conversation_stays_with_the_ai_it_began_with(app, client, gemini):
    gemini.answers = [g({"text": "Hello"})]
    first = say(client, "Hi")
    body = {"messages": first["messages"], "text": "And?", **NOW}
    assert client.post("/api/ai/chat", json={**body, "provider": "openai"}).status_code == 422
    app.state.chat.transport = httpx2.MockTransport(FakeClaude())
    assert client.put("/api/ai/key", json={"key": KEY}).status_code == 204  # as a page from before sends it
    response = client.post("/api/ai/chat", json={**body, "provider": "gemini"})
    assert response.status_code == 409 and "another AI" in response.json()["detail"]


@pytest.mark.parametrize("provider, key", [
    ("openai", KEY), ("openai", GEMINI_KEY), ("gemini", OPENAI_KEY), ("gemini", "short"), ("claude", OPENAI_KEY), ("other", KEY)])
def test_a_key_for_another_company_is_never_sent(client, claude_never, provider, key):
    assert client.put("/api/ai/key", json={"provider": provider, "key": key}).status_code == 422


def test_geminis_pieces_are_put_together(client, gemini):
    """Its text comes in parts: one again when kept, except a signed one, which goes back exactly as it came."""
    signed = {"text": " there", "thoughtSignature": "SIG"}
    bare = {"text": "", "thoughtSignature": "SIG2"}
    gemini.answers = [[g({"text": "Hel"}, reason=None), g({"text": "lo"}, reason=None), g(signed, reason=None), g(bare)], g({"text": "Bye"})]
    *way, last = listen(client, "Hi")
    assert [e["text"] for e in way] == ["Hel", "lo", " there"] and [e["new"] for e in way] == [True, False, False]
    listen(client, "Thanks", last["reply"]["messages"], provider="gemini")
    assert gemini.requests[-1]["contents"][1]["parts"] == [{"text": "Hello"}, signed, bare]
    assert client.get("/api/ai").json()["usage"]["month_dollars"] == pytest.approx(2 * (800 * 0.25 + 200 * 0.025 + 100 * 1.5) / 1e6)


def test_chatgpts_text_as_it_comes(client, openai):
    openai.answers = [o(said("Let me see."), said("Hello"))]
    *way, last = listen(client, "Hi")
    assert way == [{"text": "Let", "new": True}, {"text": " me see.", "new": False}, {"text": "Hel", "new": True}, {"text": "lo", "new": False}]
    assert [b["text"] for b in last["reply"]["messages"][-1]["content"]] == ["Let me see.", "Hello"]


@pytest.mark.parametrize("event, words", [
    ({"type": "error", "code": "server_error", "message": "x"}, "can't be reached"),
    ({"type": "error", "error": {"code": "rate_limit_exceeded", "message": "x"}}, "rate limit"),
    ({"type": "response.failed", "response": {"status": "failed", "error": {"code": "insufficient_quota", "message": "x"}}}, "out of credit"),
    ({"type": "response.in_progress"}, "cut short")])
def test_chatgpt_failing_on_the_way(client, openai, event, words):
    openai.answers = [event]
    assert words in say(client, "Hi")["error"]


def test_gemini_failing_on_the_way(client, gemini):
    gemini.answers = [[g({"text": "Hel"}, reason=None), error(503, "overloaded")]]
    assert "can't be reached" in say(client, "Hi")["error"] and len(gemini.requests) == 1
