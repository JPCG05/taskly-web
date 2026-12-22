import { expect, test } from "vitest";
import type { Game, Task, TaskList } from "./api";
import { areaOfTask, focusEntry, focusGroups } from "./focusPick";
import type { QuestMarks } from "./questMarks";
import { focusOn, initialTimer, setMode, toggle } from "./timer";

const now = new Date(2026, 9, 19, 10);
const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id, list_id: "", title: id, status: "new", done: false, due_date: null, due_time: null, due_zone: null, notes: null, repeat: null, starred: false, checklist: [],
  created_by: "maria", done_by: null, created_at: "2026-10-01T12:00:00Z", updated_at: "2026-10-01T12:00:00Z", ...extra,
});
const list = (name: string, tasks: Task[]): TaskList => ({ id: name, name, owner: "maria", role: "owner", members: ["maria"], tasks });
const lists = [
  list("Home", [task("eggs", { due_date: "2026-10-19" }), task("paint"), task("old", { status: "done", done: true })]),
  list("Work", [task("report", { status: "progress" }), task("move"), task("call")]),
];
const marks: QuestMarks = { quests: new Map([["call", "open"], ["old", "done"]]), bosses: new Set(["move", "call"]), day: null };
const names = (query = "") => focusGroups(lists, marks, now, query).map(({ name, entries }) => [name, entries.map((e) => e.task.id)]);

test("the window's task: the picked one in any list, else the chosen list's, else any", () => {
  expect(focusEntry(lists, "move", "Home")?.list.name).toBe("Work");
  expect(focusEntry(lists, null, "Work")?.task.id).toBe("report");
  expect(focusEntry(lists, "old", "Home")?.task.id).toBe("eggs"); // finished: not that one
  expect(focusEntry([list("Empty", []), ...lists], null, "Empty")?.task.id).toBe("eggs");
  expect(focusEntry([], null, null)).toBeUndefined();
});

test("to change to: today's first, then each list's others, each once and none finished", () => {
  expect(names()).toEqual([["Today's quests", ["call"]], ["Bosses", ["move"]], ["For today", ["eggs", "report"]], ["Home", ["paint"]]]);
});

test("words typed find open tasks in every list", () => {
  expect(names("e")).toEqual([["Home", ["eggs"]], ["Work", ["report", "move"]]]);
  expect(names("old")).toEqual([]);
});

test("a task's area is its quest's, else its boss's", () => {
  const game = { areas: [{ id: "a" }, { id: "b" }], day: { quests: [{ task_id: "call", area_id: "a" }] }, bosses: [{ task_id: "call", area_id: "b" }, { task_id: "move", area_id: "b" }] } as unknown as Game;
  expect(["call", "move", "eggs"].map((id) => areaOfTask(game, task(id))?.id)).toEqual(["a", "b", undefined]);
});

test("a task's timer button starts a focus session, and leaves a running timer as it is", () => {
  const started = focusOn(setMode(initialTimer(), "short"), "eggs", 1000);
  expect(started).toMatchObject({ mode: "focus", running: true, taskId: "eggs", endsAt: 1000 + 25 * 60_000 });
  const pausing = toggle(setMode(initialTimer(), "short"), 1000);
  expect(focusOn(pausing, "eggs", 5000)).toEqual({ ...pausing, taskId: "eggs" });
});
