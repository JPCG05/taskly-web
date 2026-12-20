import type { Object3D, Points, Sprite } from "three";
import { beforeAll, expect, test, vi } from "vitest";
import { buildArcherScene } from "./archerScene";
import type { BuildScene } from "./classScene";
import { buildDruidScene } from "./druidScene";
import type { HeroClass } from "./gameRules";
import { buildKnightScene } from "./knightCamp";
import { buildMageScene } from "./mageScene";
import { buildMonkScene } from "./monkScene";
import { buildNecromancerScene } from "./necromancerScene";

// Every class's scene, built without a browser. A new one goes in this list.
const SCENES: [HeroClass, BuildScene][] = [
  ["knight", buildKnightScene], ["mage", buildMageScene], ["archer", buildArcherScene], ["druid", buildDruidScene],
  ["necromancer", buildNecromancerScene], ["monk", buildMonkScene],
];

beforeAll(() => {
  // glowTexture draws on a canvas, and does without where there is no 2D context.
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
  return () => vi.unstubAllGlobals();
});

// What is drawn: groups and lights are visible too, but show nothing themselves.
function visibleIds(scene: Object3D): string {
  const ids: number[] = [];
  scene.traverseVisible((o) => {
    if ("material" in o) ids.push(o.id);
  });
  return ids.join(" ");
}

test.each(SCENES)("%s: every fifth level shows something new", (_, build) => {
  const built = build();
  let before = "";
  for (const level of [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50]) {
    built.setLevel(level);
    const shown = visibleIds(built.scene);
    expect(shown).not.toBe(before);
    before = shown;
  }
});

test.each(SCENES)("%s: what level 50 shows stays", (_, build) => {
  const built = build();
  built.setLevel(50);
  const shown = visibleIds(built.scene);
  built.setLevel(120); // levels have no end
  expect(visibleIds(built.scene)).toBe(shown);
});

// Objects whose place, or whose points' places, aren't numbers. Matrices are made anew first.
function nowhere(scene: Object3D): string[] {
  const lost: string[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    const points = (o as Points).isPoints ? (o as Points).geometry.attributes.position.array : [];
    if (!o.matrixWorld.elements.every(Number.isFinite) || !Array.from(points).every(Number.isFinite)) lost.push(`${o.type} ${o.id}`);
  });
  return lost;
}

test.each(SCENES)("%s: nothing is ever placed nowhere", (_, build) => {
  const built = build();
  built.setLevel(50);
  for (const pose of ["rest", "cheer", "stand", "victory"] as const) {
    built.setPose(pose);
    for (let i = 0; i < 90; i++) {
      built.animate({ t: i / 20, dt: 0.05, since: i / 20, fire: "roaring", boost: 1.4 });
      expect(nowhere(built.scene), `${pose}, frame ${i}`).toEqual([]);
    }
  }
});

test.each(SCENES.filter(([cls]) => cls !== "knight"))("%s: what never moves is merged", (_, build) => {
  const built = build();
  built.setLevel(50);
  let drawn = 0;
  built.scene.traverseVisible((o) => {
    if ("geometry" in o || (o as Sprite).isSprite) drawn++;
  });
  expect(drawn).toBeLessThanOrEqual(260); // 164 to 246 in the prototypes; 413 to 1,063 before merging
});
