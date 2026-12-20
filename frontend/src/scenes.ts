// The scene of each class, loaded only when it's shown: three and one scene are all the Quest tab downloads.
import type { BuildScene } from "./classScene";
import type { HeroClass } from "./gameRules";

const LOAD: Record<HeroClass, () => Promise<BuildScene>> = {
  knight: async () => (await import("./knightCamp")).buildKnightScene,
  mage: async () => (await import("./mageScene")).buildMageScene,
  archer: async () => (await import("./archerScene")).buildArcherScene,
  druid: async () => (await import("./druidScene")).buildDruidScene,
  necromancer: async () => (await import("./necromancerScene")).buildNecromancerScene,
  monk: async () => (await import("./monkScene")).buildMonkScene,
};

export const loadScene = (cls: HeroClass): Promise<BuildScene> => LOAD[cls]();
