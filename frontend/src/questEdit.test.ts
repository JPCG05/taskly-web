import { expect, test } from "vitest";
import type { DayQuest, Game, GameReward, Task, TaskList, Tracker } from "./api";
import {
  bossChoices, closeBody, defaultFate, freeAreas, newReward, nextLevel, presetsLeft, questChoices, rewardsBody, toReport, trackerAreaId, undecided, wholeNumber,
} from "./questEdit";

const task = (id: string, extra: Partial<Task> = {}) =>
  ({ id, list_id: "L", title: id, status: "new", due_date: null, notes: null, repeat: null, starred: false, checklist: [], ...extra }) as Task;
const list = (id: string, ...tasks: Task[]) => ({ id, name: id, tasks }) as unknown as TaskList;
const quest = (task_id: string | null, outcome: DayQuest["outcome"] = null) => ({ task_id, title: `${task_id}`, outcome }) as DayQuest;
const game = (extra: object = {}) =>
  ({ day: { day: "2026-12-11", quests: [] }, areas: [], bosses: [], trackers: [], ...extra }) as unknown as Game;
const names = (found: { task: Task }[]) => found.map((c) => c.task.id);

test("quests are offered from every list: starred, then soonest due, without the done and the planned", () => {
  const lists = [
    list("Home", task("plain"), task("done", { status: "done" }), task("later", { due_date: "2026-12-20" })),
    list("Work", task("star", { starred: true }), task("soon", { due_date: "2026-12-11" }), task("planned")),
  ];
  const g = game({ day: { day: "2026-12-11", quests: [quest("planned")] } });
  expect(names(questChoices(lists, g, ""))).toEqual(["star", "soon", "later", "plain"]);
  expect(names(questChoices(lists, g, " LAT "))).toEqual(["later"]);
  expect(names(questChoices([list("Big", ...Array.from({ length: 20 }, (_, i) => task(`t${i}`)))], g, ""))).toHaveLength(6);
});

test("a boss is offered no repeating task and none that is one already", () => {
  const lists = [list("Home", task("weekly", { repeat: "FREQ=WEEKLY" }), task("boss"), task("free"))];
  expect(names(bossChoices(lists, game({ bosses: [{ task_id: "boss", status: "active" }] }), ""))).toEqual(["free"]);
});

test("an area with an active boss takes no other", () => {
  const areas = [{ id: "a", name: "Work" }, { id: "b", name: "Body" }];
  expect(freeAreas(game({ areas, bosses: [{ area_id: "a", status: "active" }] })).map((a) => a.id)).toEqual(["b"]);
});

test("the presets used already aren't offered, whatever their case", () => {
  expect(presetsLeft([{ name: "WORK" }]).map((p) => p.name)).not.toContain("Work");
  expect(presetsLeft([{ name: "WORK" }]).map((p) => p.name)).toContain("Body");
});

test("closing the day decides every open quest, tomorrow unless picked otherwise", () => {
  const g = game({ day: { day: "2026-12-31", quests: [quest("a"), quest("b"), quest("c"), quest("d", "done"), quest(null)] } });
  expect(undecided(g).map((q) => q.task_id)).toEqual(["a", "b", "c"]);
  expect(defaultFate("2026-12-31")).toEqual({ outcome: "carry", date: "2027-01-02" });
  const body = closeBody(g, { b: { outcome: "reschedule", date: "2027-01-05" }, c: { outcome: "drop", date: "2027-01-02" }, gone: { outcome: "drop", date: "" } },
    { reels: "25", none: "", zero: "0", odd: "1.5" }, "  fine  ");
  expect(body).toEqual({
    resolutions: [{ task_id: "a", outcome: "carry" }, { task_id: "b", outcome: "reschedule", date: "2027-01-05" }, { task_id: "c", outcome: "drop" }],
    trackers: [{ tracker_id: "reels", amount: 25 }],
    summary: "fine",
  });
  expect(closeBody(game(), {}, {}, " ")).toEqual({ resolutions: [], trackers: [], summary: null });
});

test("only a live at most tracker is reported at the close", () => {
  const trackers = [{ id: "a", direction: "at_most" }, { id: "b", direction: "at_least" }, { id: "c", direction: "at_most", archived: true }];
  expect(toReport(game({ trackers })).map((t) => t.id)).toEqual(["a"]);
});

test("numbers typed are whole and above 0", () => {
  expect(["5", " 12 ", "", " ", "0", "-1", "1.5", "x"].map(wholeNumber)).toEqual([5, 12, undefined, undefined, undefined, undefined, undefined, undefined]);
});

test("a tracker's area is found by its name", () => {
  const areas = [{ id: "a", name: "Work" }] as Game["areas"];
  expect(trackerAreaId({ area: "Work" } as Tracker, areas)).toBe("a");
  expect(trackerAreaId({ area: "Gone" } as Tracker, areas)).toBe("");
  expect(trackerAreaId({ area: null } as Tracker, areas)).toBe("");
});

test("a reward added or removed sends the whole list, without what the server works out", () => {
  const rewards: GameReward[] = [
    { id: "1", level: 2, area: null, hero_class: "druid", text: "Game", claimed_on: "2026-12-10", unlocked: true },
    { id: "2", level: 5, area: "Work", text: "Trip", claimed_on: null, unlocked: false },
  ];
  // Each kept reward sends its own class back (none from a copy before classes: null), or the server loses its claim.
  expect(rewardsBody(rewards, { remove: "2" })).toEqual({ rewards: [{ level: 2, area: null, text: "Game", hero_class: "druid" }] });
  expect(rewardsBody(rewards, { remove: "1" })).toEqual({ rewards: [{ level: 5, area: "Work", text: "Trip", hero_class: null }] });
  expect(rewardsBody(rewards, { add: newReward("Cake", 3, "knight") }).rewards.map((r) => r.text)).toEqual(["Game", "Trip", "Cake"]);
});

test("a new reward is for a class or an area", () => {
  expect(newReward(" Cake ", 5, "druid")).toEqual({ level: 5, text: "Cake", area: null, hero_class: "druid" });
  expect(newReward("Cake", 5, "a1")).toEqual({ level: 5, text: "Cake", area: "a1", hero_class: null });
});

test("a new reward's level starts at the next one of what it is for", () => {
  const g = game({
    hero: { level: 4 },
    classes: [{ class: "druid", xp: 900, level: 7 }, { class: "mage", xp: 0, level: 1 }],
    areas: [{ id: "a1", name: "Work", level: 3 }],
  });
  expect(nextLevel(g, "druid")).toBe(8);
  expect(nextLevel(g, "a1")).toBe(4);
  expect(nextLevel(g, "mage")).toBe(2); // no XP yet: level 1
  expect(nextLevel(game({ hero: { level: 4 } }), "druid")).toBe(5); // a copy from before classes: the hero's
});
