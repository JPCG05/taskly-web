// The classes' words (spec 2026-12-18-hero-classes-design.md). The camps' chapters and props are in gameRules.ts.
import type { Game } from "./api";
import { HERO_CLASSES, type HeroClass } from "./gameRules";

export const HERO: Record<HeroClass, { name: string; a: string; why: string; earns: string; place: string; still: string }> = {
  knight: {
    name: "Knight",
    a: "a knight",
    why: "You start, and keep going until it’s done.",
    earns: "Your camp on the road grows as you level up: a tent at level 5, a red cape at 20, a dragon’s skull at 50.",
    place: "at camp",
    still: "/classes/knight.webp",
  },
  mage: {
    name: "Mage",
    a: "a mage",
    why: "You understand a thing before you touch it.",
    earns: "Your old library wakes up as you level up: floating candles at level 5, a cloak of stars at 20, a dragon hatchling at 50.",
    place: "in the old library",
    still: "/classes/mage.webp",
  },
  archer: {
    name: "Archer",
    a: "an archer",
    why: "You pick one target and wait for the right shot.",
    earns: "Your forest glade comes alive as you level up: a leaf shelter at level 5, lanterns and a cloak at 20, a white stag at 50.",
    place: "in the elven wood",
    still: "/classes/archer.webp",
  },
  druid: {
    name: "Druid",
    a: "a druid",
    why: "You give things a little care every day, and they grow.",
    earns: "Your stone circle wakes up as you level up: a meadow in flower at level 5, a bearskin cloak at 20, and at 50 the great tree blossoms.",
    place: "in the stone circle",
    still: "/classes/druid.webp",
  },
  necromancer: {
    name: "Necromancer",
    a: "a necromancer",
    why: "You bring back what everyone else gave up on.",
    earns: "Your graveyard gets livelier as you level up: candles on the graves at level 5, soul lanterns at 20, a bone dragon at 50.",
    place: "in the ruined chapel",
    still: "/classes/necromancer.webp",
  },
};

// The class a copy of the game shows: the stored one; the knight when none is chosen (null), when the copy is from
// before classes (no field) or from a newer server with a class this page doesn't know.
export function heroClass(game: Game): HeroClass {
  const stored: unknown = game.settings?.hero_class;
  return (HERO_CLASSES as readonly unknown[]).includes(stored) ? (stored as HeroClass) : "knight";
}
