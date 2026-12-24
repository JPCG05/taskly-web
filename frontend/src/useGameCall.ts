// The Quest's changes that need a connection (an area, a tracker, a boss, closing the day…): sends what is
// still queued first, so the server decides on what the screen shows, then the change, then syncs to bring
// the game back. call answers undefined when it failed, with why in error, for the form to show.
import { useState } from "react";
import { api, ApiError } from "./api";
import { store, sync } from "./device";

export type GameCall = { busy: boolean; error: string; call: <T = unknown>(method: string, path: string, body?: unknown) => Promise<T | undefined> };

// What call does, for the hook below. limitMs bounds all of it, the waiting changes and the sync after included.
// Once the change is saved the answer is that it was, even if the sync after it runs out of time.
export function send<T>(method: string, path: string, body?: unknown, limitMs?: number): Promise<T> {
  return inStep((limit) => api<T>(method, path, body, limit), limitMs);
}

// The same around any request.
export async function inStep<T>(request: (limit?: AbortSignal) => Promise<T>, limitMs?: number): Promise<T> {
  const limit = limitMs === undefined ? undefined : AbortSignal.timeout(limitMs);
  if ((await within(store.queue(), limit)).length > 0) await within(sync.request(), limit);
  const result = await request(limit);
  await within(sync.request(), limit).catch(() => {});
  return result;
}

// The work, or the limit's error if that comes first. The work itself goes on.
export function within<T>(work: Promise<T>, limit?: AbortSignal): Promise<T> {
  if (!limit) return work;
  return Promise.race([work, new Promise<never>((_, reject) => {
    if (limit.aborted) reject(limit.reason);
    limit.addEventListener("abort", () => reject(limit.reason), { once: true });
  })]);
}

// limitMs: after how long to give up, as "couldn't reach the server"; left out, a call waits.
export function useGameCall(limitMs?: number): GameCall {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function call<T>(method: string, path: string, body?: unknown): Promise<T | undefined> {
    setBusy(true);
    setError("");
    try {
      return await send<T>(method, path, body, limitMs);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't reach the server. Try again when you're online.");
      void sync.request(); // a refusal usually means this copy is old; a 401 logs out
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, call };
}
