"""The chat, with Claude played by FakeClaude: what it's sent, what it may see, and that nothing changes without a yes."""
import asyncio
import json
from types import SimpleNamespace

import httpx2
import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from conftest import add_user, login, make_settings, new_list, new_task
from taskly import admin, ai, ai_chat, ai_providers
from taskly.main import create_app

KEY = "sk-ant-api03-maria-secret-1234"
SECRET = Fernet.generate_key().decode()
NOW = {"today": "2026-12-23", "time": "18:40", "zone": "America/New_York"}


def pieces(text):
    return [text[i:i + 5] for i in range(0, len(text), 5)]


def sse(*events):
    return httpx2.Response(200, headers={"content-type": "text/event-stream"}, text="".join(
        f"event: {event.get('type', 'message')}\ndata: {json.dumps(event, ensure_ascii=False)}\n\n" for event in events))


class FakeClaude:
    def __init__(self):
        self.requests: list[dict] = []
        self.keys: list[str] = []
        self.answers: list = []  # of the messages to come: blocks, or (status, error body)
        self.refuse_key = False

    def __call__(self, request):
        self.keys.append(request.headers["authorization"].removeprefix("Bearer "))
        assert request.url.host == "api.anthropic.com"
        if request.method == "GET":
            if self.refuse_key:
                return httpx2.Response(401, json=error("authentication_error", "invalid x-api-key"))
            return httpx2.Response(200, json={"id": "claude-haiku-5-5", "type": "model", "display_name": "Haiku",
                                             "created_at": "2026-10-01T00:00:00Z"})
        self.requests.append(json.loads(request.content))
        answer = self.answers.pop(0)
        if isinstance(answer, tuple):
            return httpx2.Response(answer[0], json=answer[1], headers={"x-should-retry": "false"})
        blocks = [{"type": "text", "text": b} if isinstance(b, str) else b for b in answer]
        stop = "tool_use" if any(b["type"] == "tool_use" for b in blocks) else "end_turn"
        assert self.requests[-1]["stream"] is True
        events = [{"type": "message_start", "message": {
            "id": "msg_1", "type": "message", "role": "assistant", "model": "claude-haiku-5-5", "content": [],
            "stop_reason": None, "stop_sequence": None,
            "usage": {"input_tokens": 1000, "output_tokens": 1, "cache_creation_input_tokens": 0,
                      "cache_read_input_tokens": 0}}}]
        for i, block in enumerate(blocks):
            empty, deltas = {
                "text": lambda b: ({"text": ""}, [{"type": "text_delta", "text": t} for t in pieces(b["text"])]),
                "thinking": lambda b: ({"signature": ""}, [{"type": "signature_delta", "signature": b["signature"]}]),
                "tool_use": lambda b: ({"input": {}}, [{"type": "input_json_delta", "partial_json": t} for t in pieces(json.dumps(b["input"]))]),
            }[block["type"]](block)
            events += [{"type": "content_block_start", "index": i, "content_block": {**block, **empty}},
                       *({"type": "content_block_delta", "index": i, "delta": delta} for delta in deltas),
                       {"type": "content_block_stop", "index": i}]
        events += [{"type": "message_delta", "delta": {"stop_reason": stop, "stop_sequence": None}, "usage": {"output_tokens": 200}},
                   {"type": "message_stop"}]
        return sse(*events)

    def sent(self) -> str:
        return json.dumps(self.requests, ensure_ascii=False)


def error(kind, text):
    return {"type": "error", "error": {"type": kind, "message": text}}


def use(name, id="toolu_1", /, **arguments):
    return {"type": "tool_use", "id": id, "name": name, "input": arguments}


def thought(text="hm"):
    return {"type": "thinking", "thinking": "", "signature": text}


@pytest.fixture
def settings(tmp_path):
    return make_settings(tmp_path, ai_keys_key=SECRET)


@pytest.fixture
def claude(app):
    fake = FakeClaude()
    app.state.chat.transport = httpx2.MockTransport(fake)
    return fake


@pytest.fixture
def keyed(client, claude):
    assert client.put("/api/ai/key", json={"key": KEY}).status_code == 204
    return client


def say(client, text=None, messages=(), **more):
    response = client.post("/api/ai/chat", json={"messages": list(messages), "text": text, **NOW, **more})
    assert response.status_code == 200, response.text
    return response.json()


def results(answer) -> list[dict]:
    """The tools' results in a conversation."""
    return [b for m in answer["messages"] for b in m["content"] if b["type"] == "tool_result"]


def test_without_the_servers_key_there_is_no_chat(tmp_path):
    app = create_app(make_settings(tmp_path))
    add_user(app.state.settings, "maria")
    with TestClient(app) as client:
        login(client, "maria")
        assert client.get("/api/ai").json()["available"] is False
        assert client.put("/api/ai/key", json={"key": KEY}).status_code == 404
        assert client.post("/api/ai/chat", json={"messages": [], "text": "hi", **NOW}).status_code == 404
    with pytest.raises(ValueError, match="python -m taskly.ai new-key"):
        make_settings(tmp_path, ai_keys_key="nope")


def test_the_key_is_checked_sealed_and_never_shown(keyed, claude, conn, caplog):
    assert claude.keys == [KEY]
    status = keyed.get("/api/ai").json()
    assert status["available"] and status["hint"] == "1234" and status["model"] == "claude-haiku-5-5"
    row = conn.execute("SELECT * FROM ai_accounts").fetchone()
    assert "maria-secret" not in json.dumps(dict(row)) and ai.unseal(SECRET, row["sealed_key"]) == KEY
    assert "maria-secret" not in keyed.get("/api/ai").text and "maria-secret" not in caplog.text
    assert keyed.delete("/api/ai/key").status_code == 204
    assert keyed.get("/api/ai").json()["hint"] is None
    assert keyed.post("/api/ai/chat", json={"messages": [], "text": "hi", **NOW}).status_code == 409


def test_a_bad_key_is_refused_without_logging_the_page_out(client, claude, conn):
    assert "start with sk-ant-" in client.put("/api/ai/key", json={"key": "hello-hello-hello-hello"}).json()["detail"]
    claude.refuse_key = True
    response = client.put("/api/ai/key", json={"key": KEY})
    assert response.status_code == 422 and "didn't accept" in response.json()["detail"]
    assert conn.execute("SELECT COUNT(*) FROM ai_accounts").fetchone()[0] == 0


def test_signed_out_people_get_nothing(anon, claude):
    assert anon.get("/api/ai").status_code == 401
    assert anon.post("/api/ai/chat", json={"messages": [], "text": "hi", **NOW}).status_code == 401


def test_a_plain_answer(keyed, claude):
    claude.answers = [[thought(), "Hello!"]]
    answer = say(keyed, "Hi")
    assert answer["pending"] == [] and answer["error"] is None
    assert answer["messages"][0]["content"] == [
        {"type": "text", "text": "<now>Wed 23 Dec 2026, 2026-12-23, 18:40 in America/New_York</now>"},
        {"type": "text", "text": "Hi"}]
    assert [b["type"] for b in answer["messages"][1]["content"]] == ["thinking", "text"]
    usage = keyed.get("/api/ai").json()["usage"]
    assert usage == {"today": 1, "limit": 100, "month_dollars": 0.0002}  # 1000 * $0.10 + 200 * $0.50, a million


def test_the_conversation_only_grows(keyed, claude):
    """Thinking blocks are valid only after exactly what came before them."""
    claude.answers = [[thought("a"), use("list_lists")], [thought("b"), "One list."], ["Bye"]]
    first = say(keyed, "What lists?")
    say(keyed, "Thanks", first["messages"])
    before = None
    for request in claude.requests:
        assert not any("today" in t["input_schema"]["properties"] for t in request["tools"])
        if before:
            assert request["messages"][:len(before["messages"])] == before["messages"]
            assert request["tools"] == before["tools"] and request["system"] == before["system"]
        before = request


def test_nothing_changes_until_yes(keyed, claude):
    groceries = new_list(keyed)
    claude.answers = [["Sure.", use("add_tasks", list="groceries", tasks=[
        {"title": "Eggs", "due_date": "2026-12-24", "repeat": "FREQ=WEEKLY;BYDAY=TH", "checklist": ["Go", "Buy"]}])],
        ["Added."]]
    asked = say(keyed, "Eggs every Thursday")
    assert asked["pending"] == [{"id": "toolu_1", "title": "Add 1 task to Groceries",
                                 "details": ["Eggs (Due Thu 24 Dec 2026. Repeats every week on Thu. Steps: Go; Buy)"]}]
    mine = lambda: [t["title"] for l in keyed.get("/api/sync").json()["lists"] if l["id"] == groceries["id"]
                    for t in l["tasks"]]
    assert mine() == []
    done = say(keyed, None, asked["messages"], approvals={"toolu_1": True})
    assert mine() == ["Eggs"] and done["messages"][-1]["content"][0]["text"] == "Added."
    # The answer got lost, so the page sends the yes again: the change isn't made twice.
    claude.answers = [["Added."]]
    again = say(keyed, None, asked["messages"], approvals={"toolu_1": True})
    assert mine() == ["Eggs"] and results(again) == results(done)


def test_no_and_writing_something_else(keyed, claude):
    task = new_task(keyed, new_list(keyed)["id"])
    claude.answers = [[use("delete_task", task_id=task["id"])], ["Fine."], ["OK, eggs."]]
    asked = say(keyed, "Clean up")
    assert asked["pending"][0]["title"] == "Delete “Milk” for good"
    refused = say(keyed, None, asked["messages"], approvals={"toolu_1": False})
    assert "said no" in results(refused)[0]["content"] and results(refused)[0]["is_error"]
    other = say(keyed, "No, eggs", asked["messages"])
    assert "wrote something else" in results(other)[0]["content"]
    assert [b["type"] for b in other["messages"][-2]["content"]] == ["tool_result", "text", "text"]
    assert len(keyed.get("/api/sync").json()["lists"][0]["tasks"]) == 1


def test_every_write_asks_first():
    """A new tool has to be put on one side or the other."""
    import asyncio
    from taskly import mcp_server
    from taskly.settings import Settings
    tools = asyncio.run(mcp_server.build(Settings(_env_file=None)).list_tools())
    reading = {t.name for t in tools if t.annotations.read_only_hint}
    assert set(ai_chat.READS) == reading
    assert {t.name for t in tools} - reading - set(ai_chat.WRITES) == {
        "delete_list", "clear_done", "rename_list", "update_game_settings", "offer_encounters", "update_encounter"}


@pytest.fixture
def shared(app, settings, keyed):
    """bob's list, which maria is on, with a secret task that is also one of her quests."""
    add_user(settings, "bob")
    with TestClient(app) as bob:
        login(bob, "bob")
        theirs = new_list(bob, "Bobs plans")
        assert bob.post(f"/api/lists/{theirs['id']}/members", json={"username": "maria"}).status_code < 300
        task = new_task(bob, theirs["id"], "Surprise party")
    assert keyed.put(f"/api/game/days/2026-12-23/quests/{task['id']}", json={}).status_code < 300
    return SimpleNamespace(list=theirs, task=task)


def test_other_peoples_lists_stay_out(keyed, claude, shared, monkeypatch):
    from taskly import game
    monkeypatch.setattr(game, "today_for", lambda conn, user_id, given: given)
    mine = new_task(keyed, new_list(keyed)["id"])
    id = shared.task["id"]
    claude.answers = [[use("list_lists", "a"), use("list_tasks", "b"), use("get_game", "c"),
                       use("list_tasks", "d", list="Bobs plans"), use("complete_task", "e", task_id=id),
                       use("plan_day", "f", remove=[id]), use("close_day", "g", resolutions=[]),
                       use("add_tasks", "h", list=shared.list["id"], titles=["x"])], ["Done."]]
    answer = say(keyed, "Everything?")
    assert answer["pending"] == []  # none of those writes could run, so none is asked about
    text = json.dumps(results(answer))
    assert "Surprise" not in text and "bob" not in text
    assert "maria" not in claude.sent()
    by_id = {r["tool_use_id"]: r for r in results(answer)}
    assert json.loads(by_id["c"]["content"])["day"]["quests_not_shown"] == 1
    assert mine["id"] in by_id["b"]["content"] and all(by_id[x]["is_error"] for x in "defgh")
    assert "Quest's page" in by_id["g"]["content"]


def test_a_boss_in_the_way_isnt_named_when_its_not_yours(keyed, claude, shared, monkeypatch):
    from taskly import game
    monkeypatch.setattr(game, "today_for", lambda conn, user_id, given: given)
    area = keyed.post("/api/areas", json={"name": "Home"}).json()
    response = keyed.post("/api/bosses", json={"task_id": shared.task["id"], "area_id": area["id"], "today": "2026-12-23", "steps": [
        {"id": "7b0c0b5e-3b0a-4c39-9b35-0d6f1f6f4a11", "text": "Cake", "done": False}]})
    assert response.status_code < 300, response.text
    task = new_task(keyed, new_list(keyed)["id"])
    claude.answers = [[use("start_boss", task_id=task["id"], area="home", steps=["Go"])], ["Oh."]]
    asked = say(keyed, "Make milk a boss")
    assert asked["pending"][0] == {"id": "toolu_1", "title": "Make “Milk” the boss of Home", "details": ["Steps: Go"]}
    answer = say(keyed, None, asked["messages"], approvals={"toolu_1": True})
    assert results(answer)[0]["is_error"] and "Surprise" not in results(answer)[0]["content"]


def test_notes_go_only_for_the_lists_ticked(keyed, claude):
    groceries = new_list(keyed)
    task = new_task(keyed, groceries["id"])
    keyed.patch(f"/api/tasks/{task['id']}", json={"notes": "door code 4711"})
    claude.answers = [[use("list_tasks")], ["ok"], [use("update_task", task_id=task["id"], notes="new")], ["ok"]]
    answer = say(keyed, "Look")
    assert "4711" not in claude.sent() and '"has_notes": true' in results(answer)[0]["content"]
    answer = say(keyed, "Change the notes")
    assert answer["pending"] == [] and "can't read" in results(answer)[0]["content"]
    assert keyed.patch("/api/ai", json={"note_lists": [groceries["id"]]}).status_code == 204
    claude.answers = [[use("list_tasks")], ["ok"]]
    assert "4711" in results(say(keyed, "Look"))[0]["content"]


def test_only_your_own_lists_notes_can_be_ticked(keyed, shared):
    assert keyed.patch("/api/ai", json={"note_lists": [shared.list["id"]]}).status_code == 422
    assert keyed.patch("/api/ai", json={"model": "gpt-6-luna"}).status_code == 422
    assert keyed.patch("/api/ai", json={"model": "claude-sonnet-5-6"}).status_code == 204
    assert keyed.get("/api/ai").json()["model"] == "claude-sonnet-5-6"


def test_a_failure_after_a_change_keeps_the_conversation(keyed, claude):
    new_list(keyed)
    claude.answers = [[use("add_tasks", list="Groceries", titles=["Eggs"])], (529, error("overloaded_error", "secret"))]
    asked = say(keyed, "Eggs")
    answer = say(keyed, None, asked["messages"], approvals={"toolu_1": True})
    assert "can't be reached" in answer["error"] and answer["messages"][-1]["content"][0]["type"] == "tool_result"
    claude.answers = [["Added."]]
    again = say(keyed, None, answer["messages"])  # Try again
    assert again["error"] is None and again["messages"][-1]["role"] == "assistant"
    assert [m["role"] for m in again["messages"]] == ["user", "assistant", "user", "assistant"]
    assert say(keyed, None, again["messages"])["messages"] == again["messages"]


@pytest.mark.parametrize("status, kind, text, said", [
    (401, "authentication_error", "invalid x-api-key", "didn't accept your API key"),
    (400, "invalid_request_error", "Your credit balance is too low", "out of credit"),
    (429, "rate_limit_error", "slow down", "rate limit"),
    (400, "invalid_request_error", "quoting: door code", "couldn't answer"),
])
def test_claudes_errors_in_words(keyed, claude, caplog, status, kind, text, said):
    claude.answers = [(status, error(kind, text))]
    answer = say(keyed, "Hi")
    assert said in answer["error"] and "door code" not in answer["error"] + caplog.text


def test_thinking_that_no_longer_fits_is_left_out(keyed, claude):
    claude.answers = [[thought(), "Hello!"], (400, error("invalid_request_error", "thinking blocks bound to a different conversation")), ["Fine."]]
    first = say(keyed, "Hi")
    second = say(keyed, "And?", first["messages"])
    assert second["error"] is None and "signature" in json.dumps(claude.requests[1]) and "signature" not in json.dumps(claude.requests[2])


def test_it_stops_after_many_steps_and_many_messages(keyed, claude, conn):
    claude.answers = [[use("list_lists", str(i))] for i in range(ai_chat.MAX_STEPS)]
    assert "a lot of steps" in say(keyed, "Loop")["error"]
    conn.execute("UPDATE ai_usage SET messages = ?", (ai.DAILY_MESSAGES,))
    conn.commit()
    response = keyed.post("/api/ai/chat", json={"messages": [], "text": "Hi", **NOW})
    assert response.status_code == 409 and "tomorrow" in response.json()["detail"]


def test_wrong_arguments_go_back_to_claude(keyed, claude):
    new_list(keyed)
    claude.answers = [[use("add_tasks", "a", list="Groceries", tasks="Eggs"), use("plan_day", "b", add=[{"title": "x"}], day="soon"),
                       use("drop_table", "c"), use("add_tasks", "d", list="Groceries", tasks=[{"title": "x", "repeat": "FREQ=HOURLY"}])], ["Sorry."]]
    answer = say(keyed, "Eggs")
    assert answer["pending"] == [] and all(r["is_error"] for r in results(answer))


def test_strange_histories_are_refused(keyed):
    for content in ([{"type": "image"}], [{"type": "tool_use", "id": 1, "name": "x", "input": {}}], [{"type": []}]):
        body = {"messages": [{"role": "assistant", "content": content}], "text": "hi", **NOW}
        assert keyed.post("/api/ai/chat", json=body).status_code == 422
    huge = [{"role": "user", "content": [{"type": "text", "text": "x" * 400_001}]}]
    assert keyed.post("/api/ai/chat", json={"messages": huge, "text": "hi", **NOW}).status_code == 422


def test_the_whole_quest_from_the_chat(keyed, claude):
    from datetime import datetime, timezone
    today = datetime.now(timezone.utc).date().isoformat()
    now = {**NOW, "today": today}
    keyed.get("/api/game", params={"today": today})
    claude.answers = [[use("set_area", "a", name="Home", emoji="🏠"),
                       use("set_tracker", "b", name="Pages", unit="pages", direction="at_least", target=20, period="day")], ["ok"]]
    asked = say(keyed, "Set up", **now)
    assert [p["title"] for p in asked["pending"]] == [
        "Make the area Home, or bring it back if it was archived", "Make the tracker Pages, or bring it back if it was archived"]
    assert asked["pending"][1]["details"] == ["Counts: pages", "Direction: at least", "Target: 20", "Per: day"]
    answer = say(keyed, None, asked["messages"], approvals={"a": True, "b": True}, **now)
    assert not any(r["is_error"] for r in results(answer)), results(answer)
    claude.answers = [[use("plan_day", "c", add=[{"title": "Water plants", "area": "home"}])], ["ok"]]
    asked = say(keyed, "Plan", **now)
    assert asked["pending"][0]["details"] == ["New quest: Water plants (Home), in Quests"]
    answer = say(keyed, None, asked["messages"], approvals={"c": True}, **now)
    planned = json.loads(results(answer)[-1]["content"])
    claude.answers = [[use("log_tracker", "d", tracker="pages", amount=5),
                       use("close_day", "e", resolutions=[{"task_id": planned["quests"][0]["task_id"], "outcome": "carry"}],
                           trackers=[{"tracker": "Pages", "amount": 3}], summary="Fine")], ["ok"]]
    asked = say(keyed, "Close", **now)
    assert asked["pending"][0]["title"] == "Log +5 on Pages"
    assert asked["pending"][1]["details"] == ["Carry to the next day: Water plants", "Pages: +3", "Summary: Fine"]
    answer = say(keyed, None, asked["messages"], approvals={"d": True, "e": True}, **now)
    assert not any(r["is_error"] for r in results(answer)), results(answer)
    game = keyed.get("/api/game", params={"today": today}).json()
    assert game["day"]["closed"] and game["trackers"][0]["today_total"] == 8


def test_disabling_an_account_forgets_its_key(keyed, settings, conn, monkeypatch):
    monkeypatch.setattr(admin, "Settings", lambda: settings)
    admin.main(["disable-user", "maria"])
    assert conn.execute("SELECT COUNT(*) FROM ai_accounts").fetchone()[0] == 0


def test_what_an_answer_costs():
    usage = ai.Usage
    assert ai.cost_micros("claude", "claude-haiku-5-5", usage(10_000, 10_000, 50_000, 1_000)) == 1000 + 1250 + 500 + 500
    assert ai.cost_micros("claude", "claude-haiku-5-5", usage(100_000, 0, 10_000)) == 50_000 + 500  # over 100,000 in all
    assert ai.cost_micros("claude", "claude-sonnet-5-6", usage(1_000, 0, 1_000, 1_000)) == 2000 + 100 + 10_000
    assert ai.cost_micros("gemini", "gemini-3.1-flash-lite", usage(100_000, 0, 100_000, 1_000)) == 25_000 + 2_500 + 1_500
    assert ai.cost_micros("openai", "gpt-6-luna", usage(200_000, 0, 0, 1_000)) == 20_000 + 500
    assert ai.cost_micros("local", "qwen3:8b", usage(200_000)) == 0


def test_the_weeks_recap_leaves_out_bosses_from_other_peoples_lists(keyed, claude, shared, monkeypatch):
    from taskly import game
    monkeypatch.setattr(game, "today_for", lambda conn, user_id, given: given)
    monkeypatch.setattr(game, "_today_readonly", lambda conn, user_id: "2026-12-23")
    mine = new_task(keyed, new_list(keyed)["id"], "My dragon")
    for name, task in (("Home", shared.task), ("Body", mine)):
        area = keyed.post("/api/areas", json={"name": name}).json()
        assert keyed.post("/api/bosses", json={"task_id": task["id"], "area_id": area["id"], "today": "2026-12-23",
                                               "steps": [{"id": "7b0c0b5e-3b0a-4c39-9b35-0d6f1f6f4a11", "text": "One", "done": False}]}).status_code == 201
        assert keyed.patch(f"/api/tasks/{task['id']}", json={"done": True}).status_code == 200
    claude.answers = [[use("get_recap", "a")], ["A fine week."]]
    answer = say(keyed, "How was my week?")
    assert answer["pending"] == []
    text = json.dumps(results(answer))
    assert "My dragon" in text and "Surprise" not in text


def test_what_is_asked_is_what_is_done(keyed, claude):
    """The MCP SDK would read "false" as false, and the card would have said "Finish" for a change that reopens."""
    task = new_task(keyed, new_list(keyed)["id"])
    claude.answers = [[use("complete_task", "a", task_id=task["id"], done="false"),
                       use("update_task", "b", task_id=task["id"], starred="false")], ["Sorry."]]
    answer = say(keyed, "Reopen it")
    assert answer["pending"] == [] and all("don't fit" in r["content"] for r in results(answer))


def test_two_changes_never_share_a_yes(keyed, claude):
    new_list(keyed)
    eggs, milk = (use("add_tasks", "same", list="Groceries", titles=[t]) for t in ("Eggs", "Milk"))
    claude.answers = [[eggs, milk]]
    assert "Try again" in say(keyed, "Both")["error"]
    claude.answers = [[eggs], [milk]]  # nor does a later one get an earlier one's
    asked = say(keyed, "Eggs")
    answer = say(keyed, None, asked["messages"], approvals={"same": True})
    assert answer["pending"] == [] and "Try again" in answer["error"]


def test_another_ai_chosen_meanwhile_ends_the_turn(keyed, claude, conn):
    new_list(keyed)
    play = claude.__class__.__call__

    def switch(request):  # as from another device, while Claude answers
        response = play(claude, request)
        conn.execute("UPDATE ai_accounts SET chosen = 0")
        conn.execute("INSERT OR IGNORE INTO ai_accounts (user_id, provider, chosen, hint, model) SELECT user_id, 'local', 1, '', 'm' FROM ai_accounts")
        conn.commit()
        return response
    keyed.app.state.chat.transport = httpx2.MockTransport(switch)
    claude.answers = [[use("list_tasks")]]
    assert "another AI" in say(keyed, "Look")["error"] and len(claude.requests) == 1


def listen(client, text, messages=(), **more):
    """What a page that shows the answer as it comes hears: the events."""
    response = client.post("/api/ai/chat", json={"messages": list(messages), "text": text, "stream": True, **NOW, **more})
    assert response.status_code == 200 and response.headers["content-type"].startswith("text/event-stream")
    assert response.headers["cache-control"] == "no-store"
    return [json.loads(line[6:]) for line in response.text.split("\n") if line]


def test_the_answer_comes_as_it_is_written(keyed, claude):
    new_list(keyed)
    claude.answers = [["Let me look.", use("list_lists")], [thought(), "One list.\u2028Yours.", "Bye"]]
    *way, last = listen(keyed, "Lists?")
    assert way[0] == {"text": "Let m", "new": True} and way[1] == {"text": "e loo", "new": False}
    at = way.index({"reading": True})
    bubbles = []
    for event in way[at + 1:]:
        bubbles[len(bubbles) if event["new"] else -1:] = [(("" if event["new"] else bubbles[-1]) + event["text"])]
    assert bubbles == ["One list.\u2028Yours.", "Bye"]
    assert last["reply"]["error"] is None and [b["text"] for b in last["reply"]["messages"][-1]["content"] if b["type"] == "text"] == bubbles


def test_a_change_waits_for_a_yes_when_streamed_too(keyed, claude):
    new_list(keyed)
    claude.answers = [["Sure.", use("add_tasks", list="Groceries", titles=["Eggs"])]]
    last = listen(keyed, "Eggs")[-1]["reply"]
    assert last["pending"][0]["title"] == "Add 1 task to Groceries"
    assert keyed.get("/api/sync").json()["lists"][0]["tasks"] == []
    claude.answers = [["Added."]]
    made, *_, end = listen(keyed, None, last["messages"], approvals={last["pending"][0]["id"]: True})
    assert [r["is_error"] for r in results(made)] == [False] and end["reply"]["messages"][:-1] == made["messages"]


def test_an_answer_that_breaks_off_is_not_kept(keyed, claude):
    begun = [{"type": "message_start", "message": {"id": "m", "type": "message", "role": "assistant", "model": "x", "content": [],
                                                   "stop_reason": None, "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1}}},
             {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}},
             {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "Hel"}}]
    for end, words in (([error("overloaded_error", "secret")], "can't be reached"), ([], "cut short")):
        keyed.app.state.chat.transport = httpx2.MockTransport(lambda request: sse(*begun, *end))
        *way, last = listen(keyed, "Hi")
        assert way == [{"text": "Hel", "new": True}]
        assert words in last["reply"]["error"] and len(last["reply"]["messages"]) == 1


def test_a_refusal_on_the_way_and_before_it(keyed, claude, monkeypatch):
    claude.answers = [["Hello"]]
    first = say(keyed, "Hi")
    body = {"messages": first["messages"], "text": "And?", "stream": True, **NOW}
    assert keyed.post("/api/ai/chat", json={**body, "today": "x"}).status_code == 422
    assert "another AI" in listen(keyed, "And?", first["messages"], provider="local")[-1]["failed"]

    async def broken(*args):
        raise KeyError("a secret")
    monkeypatch.setattr(keyed.app.state.chat, "_reply", broken)
    assert listen(keyed, "Hi") == [{"failed": "Something went wrong. Try again."}]


def test_a_turn_goes_on_when_nobody_listens(settings, monkeypatch):
    """An approved change whose page went away must still be made whole, and remembered."""
    async def scenario():
        chat, ended, go = ai_chat.Chat(settings, None), [], asyncio.Event()

        async def reply(*turn, tell):
            tell({"text": "Hel", "new": True})
            await go.wait()
            ended.append(True)
            return {}
        monkeypatch.setattr(chat, "reply", reply)
        events = chat.stream({"id": 1})
        assert (await anext(events))["text"] == "Hel"
        await events.aclose()
        go.set()
        await asyncio.gather(*chat._turns)
        return ended
    assert asyncio.run(scenario()) == [True]
