import { afterEach, expect, test, vi } from "vitest";
import { askLocal, checkLocalModel, localModels, OLLAMA } from "./localModel";

const play = (status: number, body: unknown) => {
  const fetched = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetched);
  return fetched;
};
afterEach(() => vi.unstubAllGlobals());

test("only this computer is asked, and only what the server reads goes back", async () => {
  const fetched = play(200, { message: { content: "Hi" }, done_reason: "stop", eval_count: 3, model: "m", created_at: "x" });
  expect(await askLocal({ model: "m" }, new AbortController().signal)).toEqual({ message: { content: "Hi" }, done_reason: "stop", eval_count: 3 });
  expect(fetched).toHaveBeenCalledWith(`${OLLAMA}/api/chat`, expect.objectContaining({ method: "POST", body: '{"model":"m"}' }));
  expect(new URL(OLLAMA).hostname).toBe("127.0.0.1");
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
