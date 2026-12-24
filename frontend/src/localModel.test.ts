import { afterEach, expect, test, vi } from "vitest";
import { askLocal, checkLocalModel, localModels, OLLAMA } from "./localModel";

const play = (status: number, body: unknown) => {
  const fetched = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetched);
  return fetched;
};
afterEach(() => vi.unstubAllGlobals());

const lines = (...pieces: object[]) => {
  const fetched = vi.fn(async () => new Response(pieces.map((piece) => JSON.stringify(piece) + "\n").join("")));
  vi.stubGlobal("fetch", fetched);
  return fetched;
};
const asking = () => askLocal({ model: "m", stream: false }, new AbortController().signal);

test("only this computer is asked, its words are heard as they come, and only what the server reads goes back", async () => {
  const call = { function: { name: "list_lists", arguments: {} } };
  const fetched = lines({ message: { thinking: "h" } }, { message: { thinking: "m", content: "" } }, { message: { content: "Hi" } }, { message: { content: " you" } },
    { message: { content: "", tool_calls: [call] } }, { message: { content: "" }, done: true, done_reason: "stop", eval_count: 3, model: "m" });
  const heard: string[] = [];
  expect(await askLocal({ model: "m", stream: false }, new AbortController().signal, (text) => heard.push(text)))
    .toEqual({ message: { content: "Hi you", thinking: "hm", tool_calls: [call] }, done_reason: "stop", eval_count: 3 });
  expect(heard).toEqual(["Hi", " you"]);
  expect(fetched).toHaveBeenCalledWith(`${OLLAMA}/api/chat`, expect.objectContaining({ method: "POST", body: '{"model":"m","stream":true}' }));
  expect(new URL(OLLAMA).hostname).toBe("127.0.0.1");
});

test("an answer that breaks off is none", async () => {
  lines({ message: { content: "Hi" } });
  await expect(asking()).rejects.toThrow("couldn't answer");
  lines({ message: { content: "Hi" } }, { error: "model requires more system memory" });
  await expect(asking()).rejects.toThrow("free memory");
});

test("finds the models, and refuses one that can't use tools", async () => {
  play(200, { models: [{ name: "qwen3:8b" }, { name: "gemma:2b" }, {}] });
  expect(await localModels()).toEqual(["gemma:2b", "qwen3:8b"]);
  play(200, { capabilities: ["completion"] });
  await expect(checkLocalModel("gemma:2b")).rejects.toThrow("can't use tools");
  play(200, { capabilities: ["completion", "tools"] });
  await checkLocalModel("qwen3:8b");
});

test("what went wrong, in words", async () => {
  const ask = () => askLocal({}, new AbortController().signal);
  vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
  await expect(ask()).rejects.toThrow("Can't reach Ollama");
  play(403, {});
  await expect(ask()).rejects.toThrow("OLLAMA_ORIGINS");
  play(404, { error: "model not found" });
  await expect(ask()).rejects.toThrow("Pick another");
  play(400, { error: "registry.ollama.ai/library/x does not support tools" });
  await expect(ask()).rejects.toThrow("can't use tools");
});
