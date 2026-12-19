// What the knight celebrates on the Quest tab, pure (KnightScene plays it): the day, once its last quest is
// done, a boss that fell, and a tracker's week once the server says it's met. Each once per event:
// "day:<date>", "boss:<id>" and "tracker:<id>:<ISO week>", kept as seen on the device. And a class just chosen
// ("joined:<class>"), which the page asks for and nobody keeps.
import type { Boss, Game } from "./api";
import { localDay } from "./due";
import { bossXp, dayAwards, type HeroClass, isoWeek, TRACKER_WEEK_XP } from "./gameRules";

export type Celebration = {
  kind: "day" | "boss" | "tracker" | "joined";
  event: string;
  settles: string[]; // the events that count as seen once it has played
  xp: number;
  name?: string; // the tracker's
};

// How long each plays; the boss's sword goes up BOSS_RISE_MS in, once he's on his feet.
export const CELEBRATION_MS = { day: 2500, boss: 4200, tracker: 2500, joined: 2500 };
export const BOSS_RISE_MS = 500;

// A boss whose task was finished here has fallen before any answer: it comes first.
function bossesToday(game: Game): Boss[] {
  return [...game.bosses.filter((boss) => boss.fell), ...trophiesToday(game)];
}

// The server's victory pose is the word that a boss fell today (or the day was cleared); the trophies say
// which. Its "today" is the user's day; a trophy's moment read by the device's clock can fall on another
// date near midnight, so with none dated today the latest trophy is named.
function trophiesToday(game: Game): Boss[] {
  if (game.knight.pose !== "victory" || game.trophies.length === 0) return [];
  const today = game.trophies.filter((boss) => boss.ended_at && localDay(new Date(boss.ended_at)) === game.today);
  return today.length > 0 ? today : game.day.cleared ? [] : [game.trophies[0]];
}

export const bossFellToday = (game: Game): boolean => bossesToday(game).length > 0;

// A boss comes before the day, and the day's own celebration is settled with it: never two in a row for one tick.
// Trackers come after, one at a time, each settling only itself.
export function celebrationFor(game: Game, seen: string[]): Celebration | null {
  const dayEvent = `day:${game.day.day}`;
  const days = game.day.cleared && !seen.includes(dayEvent) ? [dayEvent] : [];
  const boss = bossesToday(game).find((b) => !seen.includes(`boss:${b.id}`));
  if (boss) return { kind: "boss", event: `boss:${boss.id}`, settles: [`boss:${boss.id}`, ...days], xp: bossXp(boss.max_hp) };
  if (days.length > 0) {
    const areas = game.day.quests.filter((q) => q.kind === "quest" && q.outcome === "done").map((q) => q.area_id);
    const xp = dayAwards(game.day.id, areas).reduce((sum, [, , amount]) => sum + amount, 0);
    return { kind: "day", event: dayEvent, settles: days, xp };
  }
  const week = isoWeek(game.today);
  for (const tracker of game.trackers ?? []) { // an older copy has none
    const event = `tracker:${tracker.id}:${week}`;
    if (tracker.week_met && !tracker.archived && !seen.includes(event)) {
      return { kind: "tracker", event, settles: [event], xp: TRACKER_WEEK_XP, name: tracker.name };
    }
  }
  return null;
}

// Right after someone chose a class. It settles nothing: what there is to celebrate today still plays after it.
export const joinedCelebration = (cls: HeroClass): Celebration => ({ kind: "joined", event: `joined:${cls}`, settles: [], xp: 0 });

// localStorage taskly.questSeen: the celebrations already played on this device.
const KEEP = 50;

export function parseSeen(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((e): e is string => typeof e === "string") : [];
  } catch {
    return [];
  }
}

export function addSeen(seen: string[], events: string[]): string[] {
  return [...seen, ...events.filter((e) => !seen.includes(e))].slice(-KEEP);
}
