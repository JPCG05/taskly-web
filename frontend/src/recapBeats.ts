// The weekly recap, pure: which week waits to be watched, the parts the story has (one with nothing to tell is left
// out), how the scene stands in each, and their words. It reports and never scolds: a boss that got away or a
// tracker nobody touched isn't mentioned. RecapWindow.tsx draws it.
import type { Game, Recap } from "./api";
import { addDays, localDay } from "./due";
import { isoWeek } from "./gameRules";
import type { Told } from "./KnightScene";
import { afterDebrief, amount } from "./questText";

export type BeatKey = "open" | "days" | "areas" | "bosses" | "trackers" | "close";
export type Beat = { key: BeatKey; ms: number }; // how long it shows before the next one; 0: it stays

const SHOTS = { open: "wide", days: "days", areas: "near", bosses: "near", trackers: "sit", close: "sit" } as const;

export function beatsOf(recap: Recap): Beat[] {
  const beats: Beat[] = [{ key: "open", ms: 3600 }, { key: "days", ms: 7000 }];
  if (recap.areas.length > 0) beats.push({ key: "areas", ms: 7500 });
  if (recap.bosses.length > 0) beats.push({ key: "bosses", ms: 6800 });
  if (recap.trackers.length > 0) beats.push({ key: "trackers", ms: 5600 });
  return [...beats, { key: "close", ms: 0 }];
}

// The hero starts at the level of the Monday and gains the week's levels at the end.
export function tell(recap: Recap, beat: BeatKey): Told {
  const act = beat === "bosses" ? "boss" : beat === "trackers" && recap.trackers.some((t) => t.met) ? "day" : null;
  return {
    level: beat === "close" ? recap.hero.level : recap.hero.level_before, fire: recap.knight.fire,
    act, event: act ? `recap:${recap.week}:${beat}` : undefined,
    week: { lights: recap.days.map((day) => day.light), lit: beat !== "open", shot: SHOTS[beat] },
  };
}

// ---------- Which week ----------

// This week's from Sunday's debrief time on, else last week's: both as "2026-W52".
export function weekToWatch(now: Date, debriefAt: string): string {
  const today = localDay(now);
  return isoWeek(now.getDay() === 0 && afterDebrief(now, debriefAt) ? today : addDays(today, -7));
}

// The week "Your week is ready" offers: it has something to tell and hasn't been watched (or put away) on this
// device. ISO weeks sort as text.
export function recapReady(game: Game | undefined, watched: string | null, now: Date): string | null {
  if (!game?.recap_weeks) return null;
  const week = weekToWatch(now, game.settings.debrief_at);
  return game.recap_weeks.includes(week) && (watched === null || week > watched) ? week : null;
}

// "Dec 21 to 27", "Dec 28 to Jan 3".
export function weekDates(week: string, locale?: string): string {
  const [year, number] = [Number(week.slice(0, 4)), Number(week.slice(6))];
  const fourth = new Date(year, 0, 4); // always in week 1
  const monday = new Date(year, 0, 4 - ((fourth.getDay() + 6) % 7) + (number - 1) * 7);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  const long = (date: Date) => date.toLocaleDateString(locale, { month: "short", day: "numeric" });
  return `${long(monday)} to ${monday.getMonth() === sunday.getMonth() ? sunday.getDate() : long(sunday)}`;
}

// ---------- The words ----------

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function daysTitle(recap: Recap): string {
  if (recap.cleared_days > 0) return `${plural(recap.cleared_days, "day")} cleared`;
  return recap.quests_done > 0 ? `${plural(recap.quests_done, "quest")} done` : "A quiet week";
}

export function daysText(recap: Recap): string {
  if (recap.cleared_days > 0) return `${plural(recap.quests_done, "quest")} done this week`;
  return recap.quests_done > 0 ? "A warm lantern for each day you got something done." : "The fire kept going.";
}

export function areasTitle({ areas }: Recap): string {
  const [first, second] = areas;
  if (first.xp === 0) return "Where your quests went";
  return second?.xp === first.xp ? "XP by area" : `${first.name} led the week`;
}

export const bossesTitle = ({ bosses }: Recap): string => (bosses.length === 1 ? "Boss defeated" : `${bosses.length} bosses defeated`);

export function trackersTitle({ trackers }: Recap): string {
  const met = trackers.filter((t) => t.met).length;
  return met > 0 ? `${plural(met, "tracker")} met` : "Your trackers";
}

type WeekTracker = Recap["trackers"][number];

// "3 of 5 days", "20 of 50 pages", "45 min, at most 60 min".
export function trackerWeek(t: WeekTracker): string {
  if (t.period === "day") return `${t.hits} of ${plural(t.week_days ?? 7, "day")}`;
  return t.direction === "at_most" ? `${amount(t.total, t.unit)}, at most ${amount(t.target, t.unit)}` : `${t.total} of ${amount(t.target, t.unit)}`;
}

// How far its bar goes, from 0 to 1. A limit has none: a full bar would be the wrong way round.
export function trackerShare(t: WeekTracker): number | null {
  if (t.period === "day") return Math.min(1, t.hits / (t.week_days ?? 7));
  return t.direction === "at_most" ? null : Math.min(1, t.total / t.target);
}

// "You cleared 2 of 5 planned days. Try 2 quests a day next week?", or nothing when too few days say anything.
export function suggestionText({ suggestion: { now, daily_quest_count: next, cleared, planned } }: Recap): string | null {
  if (planned < 3) return null;
  const how = `You cleared ${cleared} of ${planned} planned days.`;
  return next === now ? `${how} ${plural(now, "quest")} a day suits you.` : `${how} Try ${plural(next, "quest")} a day next week?`;
}
