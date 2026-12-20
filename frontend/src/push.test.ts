import { expect, test, vi } from "vitest";
import { ApiError } from "./api";
import { reminderMessage } from "./messages";
import { deviceHint, keyBytes } from "./push";

test("the server's key becomes the bytes subscribe wants", () => {
  expect([...keyBytes("AQID_-8")]).toEqual([1, 2, 3, 255, 239]);
  expect(keyBytes("BNc").length).toBe(2);
});

test("what to say about this device", () => {
  const android = "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/143.0 Mobile Safari/537.36";
  const windows = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0 Safari/537.36 Edg/143.0";
  expect(deviceHint("off", android)).toMatch(/even when Taskly is closed/);
  expect(deviceHint("on", windows)).toMatch(/while Chrome or Edge is running/);
  expect(deviceHint("blocked", windows)).toMatch(/blocked/);
  expect(deviceHint("unsupported", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)")).toMatch(/Home Screen/);
});

test("why turning reminders on failed", () => {
  expect(reminderMessage(new ApiError(409, "The browser's push service didn't take it."))).toBe("The browser's push service didn't take it.");
  expect(reminderMessage(new DOMException("Registration failed", "AbortError"))).toMatch(/couldn't turn on notifications: Registration failed/);
  expect(reminderMessage(new TypeError("Failed to fetch"))).toMatch(/Can't reach Taskly/);
});

test("logging out unsubscribes this device whatever the server answers, but not offline", async () => {
  const { forget } = await import("./push");
  for (const [answer, unsubscribed] of [[204, true], [401, true], ["network", false]] as const) {
    let gone = false;
    const sub = { endpoint: "https://fcm.googleapis.com/x", unsubscribe: async () => (gone = true) };
    vi.stubGlobal("window", { PushManager: {}, Notification: {} });
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => sub } }) } });
    vi.stubGlobal("fetch", async () => {
      if (answer === "network") throw new TypeError("Failed to fetch");
      return new Response(answer === 204 ? null : JSON.stringify({ detail: "Not logged in" }), { status: answer });
    });
    await forget();
    expect([answer, gone]).toEqual([answer, unsubscribed]);
    vi.unstubAllGlobals();
  }
});
