// The class test's steps (spec 2026-12-18-hero-classes-design.md): when it opens and closes by itself, and
// the way from the start through the six questions to the classes. Pure; ClassFlowScreen.tsx draws it.
import type { Game } from "./api";
import { QUESTIONS, score } from "./classTest";
import type { HeroClass } from "./gameRules";
import type { StoredGame } from "./store";
import type { Connection } from "./view";

// The test opens only as the page opens: a game that first comes later finds someone in the middle of something.
export const ASK_WITHIN_MS = 15_000;

// null is an account that hasn't chosen. A missing field is a copy or a server from before classes: never asked.
export function asksForClass(stored: StoredGame | undefined, connection: Connection, openedAt: number): boolean {
  if (!stored || connection !== "online" || stored.data.settings?.hero_class !== null) return false;
  const age = Date.parse(stored.syncedAt) - openedAt;
  return age >= 0 && age <= ASK_WITHIN_MS;
}

// Whether an open test has nothing left to ask: the class was chosen on another device. saving: this one's own
// choice is on its way; useGameCall syncs before it answers, so then the class in the game is that very choice.
export function chosenElsewhere(game: Game, saving: boolean): boolean {
  return !saving && game.settings?.hero_class !== null;
}

export const hasPlayed = (game: Game): boolean => game.hero.xp > 0 || game.areas.length > 0;

// given: the answer to each question so far, by its 2-point class. show: the class on the last step.
export type Flow = { step: "intro" | "question" | "pick"; q: number; given: HeroClass[]; show: HeroClass };

export const intro: Flow = { step: "intro", q: 0, given: [], show: "knight" };

export function begin(): Flow {
  return { ...intro, step: "question" };
}

export function answer(flow: Flow, main: HeroClass): Flow {
  const given = [...flow.given];
  given[flow.q] = main;
  if (flow.q < QUESTIONS.length - 1) return { ...flow, q: flow.q + 1, given };
  return { ...flow, step: "pick", given, show: score(given).winner };
}

export function back(flow: Flow): Flow {
  return flow.q === 0 ? { ...flow, step: "intro" } : { ...flow, q: flow.q - 1 };
}

export function pick(show: HeroClass): Flow {
  return { ...intro, step: "pick", show };
}
