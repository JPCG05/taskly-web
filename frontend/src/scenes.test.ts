import type { Object3D } from "three";
import { beforeAll, expect, test, vi } from "vitest";
import type { BuildScene } from "./classScene";
import type { HeroClass } from "./gameRules";
import { buildKnightScene } from "./knightCamp";

// Every class's scene, built without a browser. A new one goes in this list.
const SCENES: [HeroClass, BuildScene][] = [["knight", buildKnightScene]];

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

test.each(SCENES)("%s: nothing is ever placed nowhere", (_, build) => {
  const built = build();
  built.setLevel(50);
  for (const pose of ["rest", "cheer", "stand", "victory"] as const) {
    built.setPose(pose);
    for (let i = 0; i < 90; i++) built.animate({ t: i / 20, dt: 0.05, since: i / 20, fire: "roaring", boost: 1.4 });
    built.scene.updateMatrixWorld(true);
    built.scene.traverse((o) => expect(o.matrixWorld.elements.every(Number.isFinite)).toBe(true));
  }
});
