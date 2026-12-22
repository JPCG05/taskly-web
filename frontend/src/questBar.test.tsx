import { expect, test, vi } from "vitest";
import type { DayQuest, Task } from "./api";

vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
const { barQuests } = await import("./QuestBar");

const quest = (id: string, outcome: DayQuest["outcome"] = null) => ({ id, task_id: id, outcome }) as unknown as DayQuest;
const ids = (quests: DayQuest[]) => quests.map((q) => q.id);

test("the day's quests keep their order while they all fit", () => {
  expect(ids(barQuests([quest("a", "done"), quest("b")], new Map(), 2))).toEqual(["a", "b"]);
});

test("when they don't, the open ones come first, one finished here included", () => {
  const tasks = new Map([["b", { status: "done" } as Task]]);
  expect(ids(barQuests([quest("a", "done"), quest("b"), quest("c"), quest("d")], tasks, 2))).toEqual(["c", "d"]);
  expect(ids(barQuests([quest("a", "done"), quest("b"), quest("c")], tasks, 2))).toEqual(["c", "a"]);
});
