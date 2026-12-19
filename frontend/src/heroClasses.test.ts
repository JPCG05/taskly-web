import { expect, test } from "vitest";
import type { Game } from "./api";
import { alsoPlayed, classLevels, HERO, heroClass } from "./heroClasses";
import { HERO_CLASSES } from "./gameRules";

const withClass = (hero_class: unknown): Game => ({ settings: { hero_class } }) as unknown as Game;

test("the class the game stores is the class", () => {
  for (const cls of HERO_CLASSES) expect(heroClass(withClass(cls))).toBe(cls);
});

test("no class chosen, a copy from before classes and a class this page doesn't know are the knight", () => {
  expect(heroClass(withClass(null))).toBe("knight");
  expect(heroClass({ settings: {} } as unknown as Game)).toBe("knight");
  expect(heroClass({} as unknown as Game)).toBe("knight");
  expect(heroClass(withClass("bard"))).toBe("knight");
});

const played = (hero_class: string, xp: Record<string, [xp: number, level: number]>): Game =>
  ({ settings: { hero_class }, classes: Object.entries(xp).map(([cls, [got, level]]) => ({ class: cls, xp: got, level })) }) as unknown as Game;

test("a class has a level to show once it has XP", () => {
  expect(classLevels(played("druid", { knight: [95, 3], mage: [0, 1], druid: [5, 1], bard: [40, 2] }))).toEqual({ knight: 3, druid: 1 });
  expect(classLevels({ settings: {} } as unknown as Game)).toEqual({}); // a copy from before
});

test("the other classes played are named with their levels", () => {
  expect(alsoPlayed(played("druid", { knight: [95, 3], druid: [5, 1] }))).toBe("Also: Knight, level 3");
  expect(alsoPlayed(played("druid", { knight: [95, 3], mage: [40, 2], druid: [0, 1] }))).toBe("Also: Knight, level 3 · Mage, level 2");
  expect(alsoPlayed(played("knight", { knight: [95, 3], mage: [0, 1] }))).toBe("");
  expect(alsoPlayed({ settings: {} } as unknown as Game)).toBe("");
});

test("every class has its words", () => {
  expect(HERO_CLASSES).toEqual(["knight", "mage", "archer", "druid", "necromancer"]);
  for (const cls of HERO_CLASSES) {
    for (const key of ["name", "a", "why", "earns", "place"] as const) expect(HERO[cls][key].length).toBeGreaterThan(0);
    expect(HERO[cls].still).toBe(`/classes/${cls}.webp`);
  }
  expect(HERO.archer.a).toBe("an archer");
  expect(HERO.knight.a).toBe("a knight");
  expect(HERO.necromancer.place).toBe("in the ruined chapel");
});
