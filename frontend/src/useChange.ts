// List and member changes go straight to the server and need a connection; then the page syncs. error: why the
// last one failed.
import { useState } from "react";
import { ApiError } from "./api";
import { sync } from "./device";
import { isLoggedOut } from "./messages";

export type Change = <T>(request: () => Promise<T>) => Promise<T | undefined>;

export function useChange(onSessionLost: () => void): { change: Change; error: string | null } {
  const [error, setError] = useState<string | null>(null);

  async function change<T>(request: () => Promise<T>): Promise<T | undefined> {
    let result: T | undefined;
    try {
      result = await request();
      setError(null);
    } catch (e) {
      if (isLoggedOut(e)) {
        onSessionLost();
        return undefined;
      }
      setError(e instanceof ApiError ? e.message : "That needs a connection.");
    }
    await sync.request();
    return result;
  }

  return { change, error };
}
