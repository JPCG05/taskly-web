import { Group, type InstancedMesh, type Mesh, type Object3D, type PointLight, Vector3 } from "three";
import { beforeAll, expect, test, vi } from "vitest";
import { LIGHT } from "./campKit";
import type { Frame } from "./classScene";
import { createStage, finish } from "./stage";

beforeAll(() => {
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
  return () => vi.unstubAllGlobals();
});

const FIRE = {
  y: 0.1, light: 0xff9245, power: 4, pool: "255,150,80", poolSize: 6, poolAlpha: 0.5, coal: 0xff6a20,
  flames: [0xe8502a, 0xff9436, 0xfff0b0, 0xf06a2a, 0xff9a3c], ember: 0xffc070,
};
const still: Frame = { t: 0, dt: 0, since: 0, fire: "steady", boost: 1 };

function meshesIn(root: Object3D): Mesh[] {
  const found: Mesh[] = [];
  root.traverse((o) => {
    if ((o as Mesh).isMesh) found.push(o as Mesh);
  });
  return found;
}

test("what never moves is merged by kind of material, and what moves or comes with a level is not", () => {
  const stage = createStage();
  const { scene, mat, steel, box, group, reg, anim } = stage;
  const still1 = box(scene, 1, 1, 1, mat(0xff0000), 2, 0.5, 0);
  const still2 = box(group(scene, 0, 1, 0), 1, 1, 1, mat(0x0000ff), -2, 0, 0); // another colour, the same kind
  box(scene, 1, 1, 1, steel(0x888888), 0, 0.5, 2); // another kind
  const moving = box(scene, 1, 1, 1, mat(0xff0000), 0, 0, 0);
  anim.push((t) => { moving.position.x = Math.sin(t); });
  const gear = reg(group(scene), 5);
  box(gear, 1, 1, 1, mat(0xff0000), 0, 0.5, -2);
  box(gear, 1, 1, 1, mat(0x00ff00), 0, 1.5, -2);
  const built = finish(stage, { dress: () => {}, onPose: () => {} });

  const all = meshesIn(scene);
  expect(all).toHaveLength(4); // the two still ones, the steel one, the moving one, the gear's two
  expect(all).toContain(moving);
  expect(all).not.toContain(still1);
  expect(all).not.toContain(still2);
  const merged = all.find((m) => m.parent === scene && m !== moving && m.geometry.attributes.position.count === 72)!;
  const colors = merged.geometry.attributes.color;
  expect([colors.getX(0), colors.getZ(0), colors.getX(36), colors.getZ(36)]).toEqual([1, 0, 0, 1]);
  merged.geometry.computeBoundingBox();
  expect(merged.geometry.boundingBox!.min.toArray()).toEqual([-2.5, 0, -0.5]);
  expect(merged.geometry.boundingBox!.max.toArray()).toEqual([2.5, 1.5, 0.5]);
  expect(merged.geometry.attributes.normal).toBeDefined();

  expect(gear.children).toHaveLength(1);
  built.setLevel(4);
  expect(gear.visible).toBe(false);
  built.setLevel(5);
  expect(gear.visible).toBe(true);
});

test("gear without an upper level stays at every level above its own; with one, it goes", () => {
  const stage = createStage();
  const { scene, group, reg } = stage;
  const kept = reg(group(scene), 5), outgrown = reg(group(scene), 1, 49);
  const built = finish(stage, { dress: () => {}, onPose: () => {} });
  const shown = [4, 49, 50, 99, 100, 120].map((level) => {
    built.setLevel(level);
    return [kept.visible, outgrown.visible];
  });
  expect(shown).toEqual([[false, true], [true, true], [true, false], [true, false], [true, false], [true, false]]);
});

test("a thing only a celebration moves stays itself", () => {
  const stage = createStage();
  const { scene, mat, box, state, anim } = stage;
  const leaps = box(scene, 1, 1, 1, mat(0xff0000), 0, 0, 0);
  const hides = box(scene, 1, 1, 1, mat(0xff0000), 2, 0, 0);
  anim.push(() => { leaps.position.y = state.pose === "victory" && state.poseT > 2 ? 1 : 0; });
  finish(stage, { dress: () => {}, onPose: (pose) => { hides.visible = pose !== "cheer"; } });
  expect(meshesIn(scene)).toEqual([leaps, hides]);
  expect(state).toMatchObject({ pose: "rest", poseT: 0 });
});

test("a scene hears of the level, the pose and the seconds in it", () => {
  const stage = createStage();
  const { state, anim } = stage;
  const levels: number[] = [], poses: string[] = [], seen: unknown[] = [];
  const built = finish(stage, { dress: (level) => levels.push(level), onPose: (pose) => poses.push(pose) });
  anim.push((t, dt) => seen.push([t, dt, state.pose, state.poseT]));
  levels.length = poses.length = 0;
  built.setLevel(20);
  built.setPose("victory");
  built.animate({ t: 9, dt: 0.02, since: 0.5, fire: "steady", boost: 1.4 });
  expect(levels).toEqual([20]);
  expect(poses).toEqual(["victory"]);
  expect(seen).toEqual([[9, 0.02, "victory", 0.5]]);
});

test("the fire burns as in the prototypes: r149's light, the streak's size, the celebration's boost", () => {
  const stage = createStage();
  stage.makeFire(FIRE);
  const built = finish(stage, { dress: () => {}, onPose: () => {} });
  const light = stage.scene.children.find((o) => (o as PointLight).isPointLight) as PointLight;
  const fire = stage.scene.children.find((o) => o instanceof Group)!;
  const flicker = 1 + stage.noise(0, 0) * 0.12;
  built.animate(still);
  expect(fire.scale.y).toBe(1);
  expect(light.intensity).toBeCloseTo(4 * LIGHT * flicker, 10);
  built.animate({ ...still, fire: "embers" });
  expect(fire.scale.y).toBe(0.55);
  built.setPose("victory");
  built.animate({ ...still, fire: "roaring", boost: 1.4 });
  expect(fire.scale.y).toBeCloseTo(1.75, 10);
  expect(light.intensity).toBeCloseTo(4 * LIGHT * flicker * (0.65 + 1.75 * 0.35) * 1.25, 10);
});

test("the fire's shadows begin as close behind things as in r149, at a wall 5 away", () => {
  const stage = createStage();
  stage.makeFire(FIRE);
  const { distance, shadow } = stage.scene.children.find((o) => (o as PointLight).isPointLight) as PointLight;
  const near = 0.5, range = distance - near; // three's shadow camera for a point light reaches as far as the light
  const r149 = 0.004 * range; // the bias was a share of the range, the same at every distance
  const now = (-shadow.bias * 5 ** 2 * range) / (near * distance); // now it is one of perspective depth, and grows with the square
  expect(now).toBeCloseTo(r149, 2);
});

test("small and far things throw no shadow, and many() keeps its own colours and places", () => {
  const stage = createStage();
  const { scene, mat, box, many, anim } = stage;
  const near = box(scene, 1, 1, 1, mat(0xff0000), 0, 0, 0), tiny = box(scene, 0.05, 0.05, 0.05, mat(0xff0000), 1, 0, 0);
  const far = box(scene, 1, 1, 1, mat(0xff0000), 6, 0, 0);
  anim.push((t) => [near, tiny, far].forEach((o) => { o.rotation.y = t; })); // so none is merged
  const lot: InstancedMesh = many(scene, near.geometry, [{ p: [1, 2, 3], s: [1, 1, 1], c: 0xff0000 }, { p: [4, 5, 6], s: [2, 2, 2], r: [0, 1, 0], c: 0x0000ff }]);
  finish(stage, { dress: () => {}, onPose: () => {} });
  expect([near, tiny, far].map((o) => o.castShadow)).toEqual([true, false, false]);
  expect(lot.parent).toBe(scene);
  const matrix = near.matrix.clone();
  lot.getMatrixAt(1, matrix);
  expect(new Vector3().setFromMatrixPosition(matrix).toArray()).toEqual([4, 5, 6]);
  expect(Array.from(lot.instanceColor!.array)).toEqual([1, 0, 0, 0, 0, 1]);
});
