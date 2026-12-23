import { expect, test } from "vitest";
import type { Game, Recap } from "./api";
import { goals, LIGHT_AFTER_S, LIGHT_EVERY_S } from "./lanterns";
import {
  areasTitle, beatsOf, bossesTitle, daysText, daysTitle, recapReady, suggestionText, tell, trackersTitle, trackerShare, trackerWeek, weekDates,
  weekToWatch,
} from "./recapBeats";

const day = (light: "off" | "some" | "full") => ({ day: "2026-12-21", planned: 1, done: 0, cleared: light === "full", closed: true, light });
const area = (name: string, xp: number) => ({ name, xp, quests_done: 1 });
const tracker = { id: "t", name: "Pages", unit: "pages", direction: "at_least", period: "week", target: 50, week_days: null, total: 20, hits: 0, met: false, xp: 0 };
const make = (over: object = {}) => ({
  week: "2026-W52", days: ["off", "full", "some", "off", "off", "off", "off"].map((l) => day(l as "off")),
  cleared_days: 1, planned_days: 3, quests_done: 4, xp: 0, hero: { level: 3, level_before: 2 }, areas: [], bosses: [], trackers: [],
  suggestion: { now: 3, daily_quest_count: 2, cleared: 1, planned: 3 }, knight: { fire: "steady" }, ...over,
}) as unknown as Recap;
const keys = (recap: Recap) => beatsOf(recap).map((b) => b.key);

test("a part with nothing to tell is left out", () => {
  expect(keys(make())).toEqual(["open", "days", "close"]);
  expect(keys(make({ areas: [area("Work", 5)], bosses: [{}], trackers: [tracker] }))).toEqual(["open", "days", "areas", "bosses", "trackers", "close"]);
});

test("the lanterns light on the second part, and the level is gained on the last", () => {
  expect(tell(make(), "open")).toMatchObject({ level: 2, act: null, week: { lit: false, lights: ["off", "full", "some", "off", "off", "off", "off"] } });
  expect(tell(make(), "days").week?.lit).toBe(true);
  expect(tell(make(), "close").level).toBe(3);
});

test("the hero celebrates a boss, and trackers only when one was met", () => {
  expect(tell(make(), "bosses")).toMatchObject({ act: "boss", event: "recap:2026-W52:bosses" });
  expect(tell(make({ trackers: [tracker] }), "trackers").act).toBeNull();
  expect(tell(make({ trackers: [{ ...tracker, met: true }] }), "trackers").act).toBe("day");
});

test("each lantern in its turn, and all at once in a still scene", () => {
  const week = { lights: ["full", "some", "off", "full", "off", "off", "off"] as ("full" | "some" | "off")[], lit: true };
  expect(goals(week, 0)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  expect(goals(week, LIGHT_AFTER_S + LIGHT_EVERY_S)).toEqual([1, 0.5, 0, 0, 0, 0, 0]);
  expect(goals(week, Infinity)).toEqual([1, 0.5, 0, 1, 0, 0, 0]);
  expect(goals({ ...week, lit: false }, Infinity)).toEqual([0, 0, 0, 0, 0, 0, 0]);
});

test("this week's from Sunday's debrief on, last week's before", () => {
  expect(weekToWatch(new Date(2026, 11, 27, 19, 59), "20:00")).toBe("2026-W51");
  expect(weekToWatch(new Date(2026, 11, 27, 20, 0), "20:00")).toBe("2026-W52");
  expect(weekToWatch(new Date(2026, 11, 28, 9, 0), "20:00")).toBe("2026-W52");
  expect(weekToWatch(new Date(2027, 0, 4, 9, 0), "20:00")).toBe("2026-W53");
});

test("a week is offered once, and only when it has something to tell", () => {
  const game = { recap_weeks: ["2026-W51", "2026-W52"], settings: { debrief_at: "20:00" } } as unknown as Game;
  const sunday = new Date(2026, 11, 27, 20, 30);
  expect(recapReady(game, null, sunday)).toBe("2026-W52");
  expect(recapReady(game, "2026-W51", sunday)).toBe("2026-W52");
  expect(recapReady(game, "2026-W52", sunday)).toBeNull();
  expect(recapReady({ ...game, recap_weeks: ["2026-W51"] }, null, sunday)).toBeNull();
  expect(recapReady({ ...game, recap_weeks: undefined }, null, sunday)).toBeNull(); // a server from before
  expect(recapReady(undefined, null, sunday)).toBeNull();
});

test("the week's dates, also over the end of a month and a year", () => {
  expect(weekDates("2026-W52", "en-US")).toBe("Dec 21 to 27");
  expect(weekDates("2026-W53", "en-US")).toBe("Dec 28 to Jan 3");
  expect(weekDates("2027-W01", "en-US")).toBe("Jan 4 to 10");
});

test("the days, never as a zero", () => {
  expect(daysTitle(make())).toBe("1 day cleared");
  expect(daysText(make())).toBe("4 quests done this week");
  expect(daysTitle(make({ cleared_days: 0 }))).toBe("4 quests done");
  expect(daysTitle(make({ cleared_days: 0, quests_done: 0 }))).toBe("A quiet week");
});

test("who led the week, if anyone did", () => {
  expect(areasTitle(make({ areas: [area("Work", 20), area("Body", 5)] }))).toBe("Work led the week");
  expect(areasTitle(make({ areas: [area("Work", 5), area("Body", 5)] }))).toBe("XP by area");
  expect(areasTitle(make({ areas: [area("Work", 0)] }))).toBe("Where your quests went");
  expect(bossesTitle(make({ bosses: [{}] }))).toBe("Boss defeated");
  expect(bossesTitle(make({ bosses: [{}, {}] }))).toBe("2 bosses defeated");
});

test("a tracker's week", () => {
  const t = tracker as Recap["trackers"][number];
  expect([trackerWeek(t), trackerShare(t)]).toEqual(["20 of 50 pages", 0.4]);
  expect(trackerWeek({ ...t, period: "day", week_days: 5, hits: 3 })).toBe("3 of 5 days");
  expect(trackerShare({ ...t, period: "day", week_days: 5, hits: 7 })).toBe(1);
  expect([trackerWeek({ ...t, direction: "at_most", unit: "minutes" }), trackerShare({ ...t, direction: "at_most" })]).toEqual(["20 min, at most 50 min", null]);
  expect(trackersTitle(make({ trackers: [t] }))).toBe("Your trackers");
  expect(trackersTitle(make({ trackers: [{ ...t, met: true }] }))).toBe("1 tracker met");
});

test("the suggestion", () => {
  const says = (now: number, daily_quest_count: number, cleared: number, planned: number) => suggestionText(make({ suggestion: { now, daily_quest_count, cleared, planned } }));
  expect(says(3, 2, 2, 5)).toBe("You cleared 2 of 5 planned days. Try 2 quests a day next week?");
  expect(says(3, 3, 4, 5)).toBe("You cleared 4 of 5 planned days. 3 quests a day suits you.");
  expect(says(3, 3, 1, 2)).toBeNull();
});
