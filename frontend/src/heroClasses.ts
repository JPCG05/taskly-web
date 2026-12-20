// The classes' words (spec 2026-12-18-hero-classes-design.md). The camps' chapters and props are in gameRules.ts.
import type { Game, StoredReward } from "./api";
import { HERO_CLASSES, type HeroClass } from "./gameRules";
import { areaLabel } from "./questText";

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
  monk: {
    name: "Monk",
    a: "a monk",
    why: "You keep a calm head and practise until it’s easy.",
    earns: "Your mountain temple fills with life as you level up: paper lanterns at level 5, a koi pond and a saffron drape at 20, a cloud dragon at 50.",
    place: "in the mountain temple",
    still: "/classes/monk.webp",
  },
};

// The class a copy of the game shows: the stored one; the knight when none is chosen (null), when the copy is from
// before classes (no field) or from a newer server with a class this page doesn't know.
export function heroClass(game: Game): HeroClass {
  return knownClass(game.settings?.hero_class);
}

function knownClass(stored: unknown): HeroClass {
  return (HERO_CLASSES as readonly unknown[]).includes(stored) ? (stored as HeroClass) : "knight";
}

// The level of each class that has XP, for the classes this page knows. A class with none has never been played.
export function classLevels(game: Game): Partial<Record<HeroClass, number>> {
  const levels: Partial<Record<HeroClass, number>> = {};
  for (const cls of HERO_CLASSES) {
    const row = game.classes?.find((entry) => entry.class === cls);
    if (row && row.xp > 0) levels[cls] = row.level;
  }
  return levels;
}

// Whose level a reward waits for, in words: its area ("💼 Work", "An area" if it's gone since) or its class
// (the knight when the copy is from before classes, or the class is one this page doesn't know).
export function rewardOf(reward: StoredReward, game: Game): string {
  if (!reward.area) return HERO[knownClass(reward.hero_class)].name;
  const area = game.areas.find((a) => a.id === reward.area || a.name.toLowerCase() === reward.area!.toLowerCase());
  return area ? areaLabel(area) : "An area";
}

// "Also: Knight, level 3 · Mage, level 2": the other classes played, in the classes' order; "" when there are none.
export function alsoPlayed(game: Game): string {
  const now = heroClass(game);
  const levels = classLevels(game);
  const others = HERO_CLASSES.filter((cls) => cls !== now && levels[cls] !== undefined);
  return others.length ? `Also: ${others.map((cls) => `${HERO[cls].name}, level ${levels[cls]}`).join(" · ")}` : "";
}
