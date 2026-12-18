import { expect, test } from "vitest";
import type { Game } from "./api";
import { HERO, heroClass } from "./heroClasses";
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
