// The 3D hero for the card in Claude and Duet (taskly/knight_card.html): vite.card.config.ts builds this with
// three and every class's scene into one script, which the server puts inside the card's HTML after the card's own
// script. A card can't load anything later, so there is no import() here, unlike the page's scenes.ts.
import { buildArcherScene } from "./archerScene";
import type { BuildScene } from "./classScene";
import { buildDruidScene } from "./druidScene";
import type { HeroClass } from "./gameRules";
import { buildKnightScene } from "./knightCamp";
import { createWorld } from "./knightWorld";
import { buildMageScene } from "./mageScene";
import { buildMonkScene } from "./monkScene";
import { buildNecromancerScene } from "./necromancerScene";

declare global {
  interface Window {
    tasklyKnight?: (make: typeof createWorld, scenes: Record<HeroClass, BuildScene>) => void;
  }
}

const SCENES: Record<HeroClass, BuildScene> = {
  knight: buildKnightScene, mage: buildMageScene, archer: buildArcherScene, druid: buildDruidScene, necromancer: buildNecromancerScene,
  monk: buildMonkScene,
};

window.tasklyKnight?.(createWorld, SCENES);
