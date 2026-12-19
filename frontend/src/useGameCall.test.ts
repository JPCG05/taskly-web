import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { store, sync } from "./device";
import { send, within } from "./useGameCall";

// device.ts opens the device's database, which Node doesn't have.
vi.mock("./device", () => ({ store: { queue: vi.fn(async () => []) }, sync: { request: vi.fn(async () => {}) } }));

const never = new Promise<never>(() => {});
const SAVED = { settings: { hero_class: "archer" } };
const save = (limitMs?: number) => send("PATCH", "/api/game/settings", SAVED, limitMs);

// A server that takes the request and never answers; only giving up ends it.
const silent = () => vi.fn((_path: string, init: RequestInit) => new Promise<Response>((_, reject) => {
  init.signal?.addEventListener("abort", () => reject(init.signal!.reason));
}));

beforeEach(() => {
  vi.mocked(store.queue).mockResolvedValue([]);
  vi.mocked(sync.request).mockResolvedValue(undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test("a save the server never answers ends at its time limit", async () => {
  vi.stubGlobal("fetch", silent());
  await expect(save(20)).rejects.toMatchObject({ name: "TimeoutError" });
});

test("the time limit covers the waiting changes too, and the save isn't sent after it", async () => {
  const fetch = silent();
  vi.stubGlobal("fetch", fetch);
  vi.mocked(store.queue).mockResolvedValue([{ method: "POST", path: "/api/tasks", queuedAt: "" }]);
  vi.mocked(sync.request).mockReturnValue(never);
  await expect(save(20)).rejects.toMatchObject({ name: "TimeoutError" });
  expect(fetch).not.toHaveBeenCalled();
});

test("what was saved stays saved when the sync after it hangs", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(SAVED)));
  vi.mocked(sync.request).mockReturnValue(never);
  expect(await save(20)).toEqual(SAVED);
});

test("without a limit a call waits as before", async () => {
  const fetch = silent();
  vi.stubGlobal("fetch", fetch);
  expect(await Promise.race([save().catch(() => "gave up"), new Promise((resolve) => setTimeout(resolve, 60, "waiting"))])).toBe("waiting");
  expect(fetch.mock.calls[0][1]).not.toHaveProperty("signal");
});

test("within ends with the work, whatever it does, or at the limit", async () => {
  expect(await within(Promise.resolve(1), AbortSignal.timeout(50))).toBe(1);
  await expect(within(Promise.reject(new Error("broken")), AbortSignal.timeout(50))).rejects.toThrow("broken");
  await expect(within(never, AbortSignal.timeout(10))).rejects.toMatchObject({ name: "TimeoutError" });
  await expect(within(never, AbortSignal.abort())).rejects.toMatchObject({ name: "AbortError" });
});
