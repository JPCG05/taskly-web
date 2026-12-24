import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cut, tidy, typist } from "./typing";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test("a burst of words comes out evenly, and soon", async () => {
  const seen: string[][] = [];
  const words = typist((bubbles) => seen.push(bubbles));
  words.add("a".repeat(600), true);
  const done = vi.fn();
  void words.done().then(done);
  await vi.advanceTimersByTimeAsync(200);
  expect(seen.at(-1)![0].length).toBeGreaterThan(50);
  expect(seen.at(-1)![0].length).toBeLessThan(400);
  expect(done).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(2000);
  expect(seen.at(-1)).toEqual(["a".repeat(600)]);
  expect(done).toHaveBeenCalled();
  words.add("More", false);
  words.add("Next", true);
  await vi.advanceTimersByTimeAsync(500);
  expect(seen.at(-1)).toEqual(["a".repeat(600) + "More", "Next"]);
});

test("with nothing to show it's done, and stopping ends the wait", async () => {
  const words = typist(() => {});
  await words.done();
  words.add("Hello", true);
  const wait = words.done();
  words.stop();
  await wait;
  expect(vi.getTimerCount()).toBe(0);
});

test("cuts between characters, over the bubbles", () => {
  expect(cut(["Hello", "you"], 7)).toEqual(["Hello", "yo"]);
  expect(cut(["Hi 🎲"], 4)).toEqual(["Hi "]);
  expect(cut(["\n", "Hi"], 3)).toEqual(["Hi"]);
});

test("bold on its way shows no stars", () => {
  expect(["a *", "a **", "a **b", "a **b*", "a **b**", "**x**\n- **y"].map(tidy)).toEqual(["a ", "a ", "a **b**", "a **b**", "a **b**", "**x**\n- **y**"]);
});
