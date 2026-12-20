import { expect, test } from "vitest";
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
