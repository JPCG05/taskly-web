import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SCREENS, saveCamp, savedCamp, savedScreen, savedView, saveScreen, saveView } from "./screen";

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test("the Quest is the middle one of the phone's five tabs (Focus, the last, isn't a screen)", () => {
  expect(SCREENS.map((s) => s.screen)).toEqual(["today", "list", "quest", "board"]);
});

test("the Quest screen is remembered like the others", () => {
  saveScreen("quest");
  expect(savedScreen()).toBe("quest");
});

test("a new device, or a screen that isn't one, starts on List", () => {
  expect(savedScreen()).toBe("list");
  for (const old of ["castle", "focus"]) {
    localStorage.setItem("taskly.screen", old);
    expect(savedScreen()).toBe("list");
  }
});

test("wide: the board and a folded Quest, until changed", () => {
  expect([savedView(), savedCamp()]).toEqual(["board", false]);
  saveView("list");
  saveCamp(true);
  expect([savedView(), savedCamp()]).toEqual(["list", true]);
});

test("wide, a new device starts on Today", () => {
  expect(savedScreen(true)).toBe("today");
  saveScreen("board");
  expect(savedScreen(true)).toBe("board");
});
