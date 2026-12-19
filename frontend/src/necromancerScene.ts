// The necromancer's scene: a ruined chapel and its graveyard under a violet night, a fire of green souls and a skull for a friend.
// Ported from its three r149 prototype as it was (docs/superpowers/specs/2026-12-18-hero-classes-design.md) onto the shared stage
// (stage.ts). Every level's things are built once, in the prototype's order: the seeded randoms follow it.
import {
  AmbientLight, BoxGeometry, BufferGeometry, CatmullRomCurve3, CircleGeometry, ConeGeometry, DirectionalLight, DoubleSide,
  Float32BufferAttribute, Fog, type Group, HemisphereLight, IcosahedronGeometry, LatheGeometry, Mesh, type MeshBasicMaterial,
  NormalBlending, Object3D, OctahedronGeometry, PointLight, Shape, ShapeGeometry, type Sprite, Vector2, Vector3,
} from "three";
import { LIGHT } from "./campKit";
import type { ClassScene, Pose } from "./classScene";
import { type At, createStage, finish, type Item, type Solid, type Stage } from "./stage";

const PI = Math.PI;
const SOULRGB = "120,255,170"; // the glow of a soul
const STONE = [0x5c566e, 0x6a637c, 0x514b62, 0x746c84];
// How high the chapel's wall stands at x.
const PROFILE = (x: number) =>
  x < 0.4 ? 1.15 + Math.abs(Math.sin(x * 1.3 + 0.6)) + (x < -5 ? 0.7 : 0) : 1.5 + (x - 2.6) * 0.42 + Math.sin(x * 5) * 0.18;

type Skull = Group & { jaw: Group }; // faces +x; the jaw drops with rotation.z below 0
type Bones = Group & { head: Skull };
type Staff = Group & { glow: Sprite };
type Ghost = Group & { mat: MeshBasicMaterial }; // mat is what fades
type Things = ReturnType<typeof createThings>;

export function buildNecromancerScene(): ClassScene {
  const stage = createStage();
  const { scene, sky } = stage;
  scene.fog = new Fog(0x2c2140, 12, 46);
  sky(
    [[-0.1, 0x6a4a86], [0.03, 0x583f7c], [0.1, 0x3d2c62], [0.2, 0x261d48], [0.45, 0x171434], [1, 0x100e28]],
    [-14.5, 7.9, -45, 2.9], 0xe9efce, "200,190,255",
  );
  const things = createThings(stage);
  const lights = addLights(stage);
  addGraveyard(stage, things);
  const arch = addArch(stage, things);
  addTree(stage);
  addGraves(stage, things);
  addSoulfire(stage, things);
  addSeat(stage, things);
  const restingStaff = things.makeStaff(scene, -2.32, 0, 0.42, 0.05, 0.1, -0.12);

  addCandles(stage, things);
  addRaven(stage, things);
  addHello(stage, things);
  addLanterns(stage, things);
  addCat(stage, things);
  addGhosts(stage, things);
  addThrone(stage, things);
  addBand(stage, things);
  addRift(stage, things, arch);
  addDragon(stage, things);

  return finish(stage, addNecromancer(stage, things, restingStaff, lights));
}

// What the graveyard, the levels and the necromancer share: the seeded randoms, materials, bones, ghosts and the staff.
function createThings({ mat, steel, unlit, put, solid, group, box, cyl, seg, path, seeded, reg, halo }: Stage) {
  const rnd = seeded(17); // the wall, the grass and the flagstones, then the graves' stones
  const pick = (from: readonly number[]) => from[Math.floor(rnd() * from.length)];
  const bone = mat(0xe2d8be), bone2 = mat(0xbfb394), iron = steel(0x4a4658), wood = mat(0x4a3440);
  const ink = mat(0x120e16), silver = steel(0xb9b4cc);
  const wax = mat(0xe9dcc4, { emissive: 0x5a3a1c }), soul = unlit(0x9dffc0), moss = mat(0x4c6044);
  const gem = (p: Object3D, r: number, m: Solid, x?: number, y?: number, z?: number) =>
    put(p, solid(new OctahedronGeometry(r, 0), m), x, y, z);

  // ---------- bones ----------

  const makeSkull = (p: Object3D, s: number, x?: number, y?: number, z?: number, rx?: number, ry?: number, rz?: number): Skull => {
    const g = group(p, x, y, z, rx, ry, rz);
    g.scale.setScalar(s);
    box(g, 0.32, 0.26, 0.3, bone, 0, 0.1, 0);
    box(g, 0.24, 0.08, 0.24, bone, -0.02, 0.26, 0);
    box(g, 0.12, 0.14, 0.22, bone, 0.1, -0.04, 0);
    box(g, 0.02, 0.05, 0.045, ink, 0.165, 0.01, 0);
    for (const k of [1, -1]) {
      box(g, 0.03, 0.1, 0.1, ink, 0.155, 0.11, k * 0.075);
      box(g, 0.02, 0.045, 0.045, soul, 0.172, 0.11, k * 0.075);
    }
    for (let i = -2; i <= 2; i++) box(g, 0.02, 0.05, 0.028, bone2, 0.165, -0.1, i * 0.042);
    const jaw = group(g, -0.04, -0.1, 0);
    box(jaw, 0.2, 0.05, 0.2, bone2, 0.1, -0.05, 0);
    for (let i = -1; i <= 1; i++) box(jaw, 0.02, 0.04, 0.03, bone, 0.19, -0.015, i * 0.05);
    return Object.assign(g, { jaw });
  };
  // A skeleton from the hips up, 0.95 tall; its arms are for the caller.
  const makeBones = (p: Object3D, x: number, y: number, z: number, ry: number): Bones => {
    const g = group(p, x, y, z, 0, ry, 0);
    seg(g, [0, 0, 0], [0, 0.62, 0], 0.07, bone2);
    box(g, 0.14, 0.1, 0.28, bone, 0, 0.02, 0);
    for (const [up, width] of [[0.26, 0.28], [0.36, 0.34], [0.46, 0.38], [0.55, 0.34]]) { // the ribs
      box(g, 0.035, 0.04, width, bone, 0.12, up, 0);
      for (const k of [1, -1]) box(g, 0.2, 0.04, 0.035, bone, 0.03, up + 0.01, k * width / 2, 0, k * 0.15, 0);
    }
    box(g, 0.04, 0.34, 0.05, bone, 0.13, 0.42, 0);
    seg(g, [0, 0.62, -0.24], [0, 0.62, 0.24], 0.055, bone);
    return Object.assign(g, { head: makeSkull(g, 0.92, 0.02, 0.82, 0) });
  };
  // pts: shoulder, elbow, hand.
  const boneArm = (p: Object3D, pts: readonly At[]) => {
    path(p, pts, [0.05, 0.045], bone);
    const hand = pts[2];
    for (const z of [-0.035, 0, 0.035]) box(p, 0.02, 0.1, 0.02, bone, hand[0] + 0.01, hand[1] + 0.05, hand[2] + z);
  };
  const boneLegs = (p: Object3D) => {
    for (const z of [0.09, -0.09]) {
      path(p, [[0, 0.62, z], [0.03, 0.34, z], [0, 0.05, z]], 0.05, bone);
      box(p, 0.17, 0.04, 0.07, bone2, 0.05, 0.02, z);
    }
  };

  // ---------- the staff ----------

  const makeStaff = (p: Object3D, x?: number, y?: number, z?: number, rx?: number, ry?: number, rz?: number): Staff => {
    const g = group(p, x, y, z, rx, ry, rz);
    path(g, [[0, 0, 0], [0.03, 0.5, 0], [-0.02, 1.0, 0], [0.01, 1.45, 0]], 0.06, wood);
    cyl(g, 0.06, 0.04, 0.1, 6, silver, 0.01, 1.46, 0);
    makeSkull(g, 0.66, 0, 1.6, 0, 0, -0.5, 0);
    const grand = reg(group(g, 0, 0, 0), 35); // the horns and the rings
    for (const k of [1, -1]) path(grand, [[0, 1.66, k * 0.1], [-0.06, 1.8, k * 0.24], [0, 1.98, k * 0.22]], [0.055, 0.04], bone2);
    for (const y of [1.3, 0.9]) cyl(grand, 0.055, 0.055, 0.07, 6, silver, 0, y, 0);
    gem(grand, 0.06, unlit(0xc08aff), 0, 1.9, 0);
    return Object.assign(g, { glow: halo(g, SOULRGB, 0.55, 0.7, 0.06, 1.66, 0.06) });
  };

  // ---------- a ghost ----------

  const makeGhost = (p: Object3D, s: number, hex = 0xc9ffe2): Ghost => {
    const g = group(p, 0, 0, 0), m = unlit(hex, { transparent: true, opacity: 0.62, depthWrite: false });
    g.scale.setScalar(s);
    const outline = [[0, 0.46], [0.13, 0.43], [0.21, 0.32], [0.22, 0.12], [0.25, -0.1], [0.3, -0.32]];
    const profile = outline.map(([x, y]) => new Vector2(x, y)).reverse();
    const geometry = new LatheGeometry(profile, 10), a = geometry.attributes.position;
    for (let i = 0; i < a.count; i++) {
      if (a.getY(i) < -0.3) a.setY(i, -0.32 - Math.abs(Math.sin(Math.atan2(a.getZ(i), a.getX(i)) * 2.5)) * 0.16); // a ragged hem
    }
    put(g, new Mesh(geometry, m), 0, 0, 0);
    for (const k of [1, -1]) {
      put(g, new Mesh(new BoxGeometry(0.04, 0.1, 0.07), ink), 0.2, 0.24, k * 0.08);
      put(g, new Mesh(new ConeGeometry(0.06, 0.26, 5), m), 0.14, 0.04, k * 0.27, k, 0, -0.9);
    }
    put(g, new Mesh(new BoxGeometry(0.04, 0.07, 0.06), ink), 0.215, 0.1, 0);
    halo(g, "170,255,215", 0.3, 1.5, 0, 0.05, 0);
    return Object.assign(g, { mat: m });
  };

  return {
    rnd, pick, bone, bone2, iron, wood, ink, silver, wax, soul, moss, gem, makeSkull, makeBones, boneArm, boneLegs, makeStaff, makeGhost,
  };
}

// ---------- lights: a violet night, a green fire ----------

// Returns the candles' light and the rift's, which come with their levels.
function addLights({ scene, put }: Stage) {
  scene.add(new HemisphereLight(0x8f80d0, 0x2a3034, 0.66 * LIGHT));
  scene.add(new AmbientLight(0x4a3a66, 0.4 * LIGHT));
  put(scene, new DirectionalLight(0xa99cff, 0.75 * LIGHT), -9, 11, -10);
  put(scene, new DirectionalLight(0xe0c8e8, 0.5 * LIGHT), 2, 4, 12);
  const candleLight = put(scene, new PointLight(0xffb066, 0, 10, 1.7), -2.6, 1.5, -1.3);
  const riftLight = put(scene, new PointLight(0xb070ff, 0, 9, 1.6), 1.5, 1.8, -3.6);
  return { candleLight, riftLight };
}

// ---------- the graveyard ----------

function addGraveyard({ scene, mat, unlit, put, solid, box, many, halo, anim }: Stage, { rnd, pick }: Things) {
  put(scene, solid(new CircleGeometry(60, 40), mat(0x343a3a)), 0, 0, 0, -PI / 2).castShadow = false;
  // hills with crosses on them, far off
  const far = unlit(0x43305f, { fog: false }), nearer = unlit(0x33264e, { fog: false });
  // x, width, height, z, colour
  for (const [x, width, height, z, look] of [
    [-20, 13, 4.6, -42, far], [6, 16, 3.9, -44, far], [28, 13, 5.4, -42, far], [-8, 10, 2.9, -30, nearer], [17, 12, 3.6, -30, nearer],
  ] as const) {
    put(scene, new Mesh(new IcosahedronGeometry(1, 2), look), x, -0.6, z).scale.set(width, height, 4);
  }
  [[-10.5, 2.3], [-8.2, 2.5], [-6, 2.35], [14.5, 2.8], [17, 3.1]].forEach(([x, y], i) => {
    box(scene, 0.14, 1.3, 0.1, nearer, x, y + 0.3, -29, 0, 0, (i % 2 - 0.5) * 0.15);
    box(scene, 0.7, 0.14, 0.1, nearer, x, y + 0.55, -29, 0, 0, (i % 2 - 0.5) * 0.15);
  });
  // the chapel walls, what is left of them
  const stones: Item[] = [];
  for (let r = 0; r < 12; r++) {
    for (let i = -13; i < 14; i++) {
      const x = i * 0.62 + (r % 2) * 0.31, y = 0.16 + r * 0.32;
      if (y > PROFILE(x) || (x > 0.05 && x < 2.95)) continue;
      stones.push({
        p: [x, y, -4.9 + (rnd() - 0.5) * 0.06], s: [0.6, 0.3, 0.46 + rnd() * 0.08], r: [0, 0, (rnd() - 0.5) * 0.03], c: pick(STONE),
      });
    }
  }
  for (let i = 0; i < 26; i++) {
    const x = -6 + rnd() * 12, s = 0.14 + rnd() * 0.2;
    stones.push({ p: [x, s * 0.35, -4.1 + rnd() * 0.8], s: [s * 1.4, s, s], r: [rnd(), rnd() * 3, rnd()], c: pick(STONE) });
  }
  many(scene, new BoxGeometry(1, 1, 1), stones).castShadow = true;
  // dry grass and flagstones
  const grass: Item[] = [];
  for (let i = 0; i < 260; i++) {
    const a = rnd() * PI * 2, r = 1.6 + Math.sqrt(rnd()) * 7, x = Math.cos(a) * r, z = Math.sin(a) * r * 0.8 - 0.6;
    if (z > 2.8 || z < -4.5) continue;
    grass.push({
      p: [x, 0.07, z], s: [0.03 + rnd() * 0.025, 0.13 + rnd() * 0.2, 0.03],
      r: [(rnd() - 0.5) * 0.8, rnd() * 3, (rnd() - 0.5) * 0.8], c: pick([0x54604e, 0x465046, 0x62665a, 0x584e66]),
    });
  }
  many(scene, new ConeGeometry(1, 1, 4), grass);
  const flags: Item[] = [];
  for (let i = 0; i < 34; i++) {
    const a = rnd() * PI * 2, r = Math.sqrt(rnd()) * 2.3;
    flags.push({
      p: [Math.cos(a) * r * 1.2, 0.006 + rnd() * 0.012, Math.sin(a) * r * 0.9], s: [0.5 + rnd() * 0.35, 0.03, 0.4 + rnd() * 0.3],
      r: [0, rnd() * 3, 0], c: pick([0x4b4a5a, 0x555266, 0x44424f]),
    });
  }
  many(scene, new BoxGeometry(1, 1, 1), flags);
  // x, y, z, size
  [[-4, 0.35, -2.2, 9], [3.4, 0.35, -2.6, 9], [0, 0.5, -4.0, 14], [-9, 0.8, -8, 14], [9, 0.8, -8, 14]].forEach(([x, y, z, size], i) => {
    const mist = halo(scene, "150,140,200", 0.2, size, x, y, z);
    mist.scale.y = 1.3;
    mist.material.blending = NormalBlending;
    anim.push((t) => { mist.position.x = x + Math.sin(t * 0.12 + i * 2) * 0.9; });
  });
}

// ---------- the arch that still stands ----------

function addArch({ scene, mat, group, box, path }: Stage, { makeSkull }: Things) {
  const arch = group(scene, 1.5, 0, -4.75), light = mat(0x7a728c), dark = mat(0x645d78);
  for (const k of [1, -1]) {
    box(arch, 0.5, 0.3, 0.7, dark, k * 1.2, 0.15, 0);
    for (const i of [0, 1, 2, 3]) box(arch, 0.38 - (i % 2) * 0.03, 0.46, 0.56, i % 2 ? light : dark, k * 1.2, 0.53 + i * 0.46, 0);
    box(arch, 0.5, 0.14, 0.68, light, k * 1.2, 2.2, 0);
    path(arch, [[k * 1.2, 2.25, 0], [k * 1.1, 2.8, 0], [k * 0.74, 3.32, 0], [k * 0.1, 3.75, 0]], 0.36, k > 0 ? light : dark);
  }
  makeSkull(arch, 0.95, 0, 3.72, 0.26, 0, -PI / 2, 0);
  box(arch, 2.5, 0.1, 0.9, dark, 0, 0.05, 0.15);
  return arch;
}

// ---------- a dead tree ----------

function addTree({ scene, mat, group, seg, path }: Stage) {
  const trunk = mat(0x4a3d52), twig = mat(0x3b3044), g = group(scene, -4.85, 0, -3.5);
  path(g, [[0, 0, 0], [0.12, 1.0, 0], [-0.08, 1.9, 0.05], [0.2, 2.7, 0.1]], [0.5, 0.4, 0.32], trunk);
  for (const [x, z] of [[0.5, 0.4], [-0.5, 0.3], [0.1, 0.6], [-0.2, -0.5]]) { // the roots
    seg(g, [x * 0.3, 0.3, z * 0.3], [x * 1.5, -0.05, z * 1.5], 0.2, twig);
  }
  path(g, [[0.2, 2.7, 0.1], [0.9, 3.25, 0.3], [1.9, 3.45, 0.6], [2.8, 3.3, 0.8], [3.4, 3.5, 0.9]], [0.24, 0.17, 0.12, 0.07], trunk);
  path(g, [[0.2, 2.7, 0.1], [-0.4, 3.4, 0.1], [-0.3, 4.4, 0.1]], [0.22, 0.14], trunk);
  path(g, [[-0.08, 1.9, 0.05], [-0.8, 2.5, 0.2], [-1.2, 3.3, 0.2]], [0.18, 0.1], twig);
  for (const [from, to] of [
    [[0.9, 3.25, 0.3], [1.2, 3.9, 0.3]], [[1.9, 3.45, 0.6], [2.3, 3.95, 0.6]], [[2.8, 3.3, 0.8], [3.2, 3.0, 0.9]],
    [[-0.8, 2.5, 0.2], [-1.3, 2.5, 0.4]], [[1.2, 3.35, 0.4], [1.5, 3.0, 0.5]],
  ]) seg(g, from, to, 0.07, twig);
}

// ---------- graves: round stones and a few crosses ----------

function addGraves({ scene, mat, group, box, cyl, rock }: Stage, { pick, moss }: Things) {
  const graveAt = (x: number, z: number, h: number, cross: boolean, ry: number, tilt: number) => {
    const g = group(scene, x, 0, z, tilt * 0.6, ry, tilt), m = mat(pick(STONE)), carved = mat(0x3f3a4e);
    if (cross) {
      box(g, 0.17, h, 0.15, m, 0, h / 2, 0);
      box(g, h * 0.6, 0.17, 0.15, m, 0, h * 0.7, 0);
      box(g, 0.4, 0.14, 0.32, m, 0, 0.07, 0);
      return;
    }
    box(g, 0.56, h - 0.24, 0.16, m, 0, (h - 0.24) / 2, 0);
    cyl(g, 0.28, 0.28, 0.16, 12, m, 0, h - 0.25, 0, PI / 2);
    box(g, 0.66, 0.1, 0.28, m, 0, 0.05, 0);
    box(g, 0.05, 0.22, 0.02, carved, 0, h - 0.32, 0.085);
    box(g, 0.16, 0.05, 0.02, carved, 0, h - 0.28, 0.085);
    for (const k of [0.5, 0.4]) box(g, 0.3, 0.03, 0.02, carved, 0, h * k, 0.085);
    box(g, 0.2, 0.09, 0.18, moss, -0.17, h * 0.2, 0.01);
  };
  graveAt(-3.55, -3.0, 0.95, false, 0.3, 0.07);
  graveAt(-2.1, -3.5, 0.85, false, 0.1, -0.06);
  graveAt(-0.75, -3.2, 1.05, true, 0.1, 0.08);
  graveAt(3.25, -3.3, 0.9, false, -0.2, -0.08);
  graveAt(4.15, -1.75, 1.3, true, -0.35, 0.05);
  graveAt(5.2, -3.1, 1.1, false, -0.4, 0.06);
  graveAt(2.85, -1.15, 0.95, false, -0.35, 0.04);
  rock(scene, 0.62, mat(0x4a4248), 2.75, 0.02, -0.55, 1.05, 0.28, 1.0).rotation.y = 0.2;
}

// ---------- the soulfire, in a ring of small skulls ----------

function addSoulfire({ scene, mat, cyl, rock, makeFire }: Stage, { bone2, makeSkull }: Things) {
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * PI * 2 + 0.15;
    if (i % 3 === 0) {
      makeSkull(scene, 0.62, Math.cos(a) * 0.8, 0.12, Math.sin(a) * 0.8, 0, -a, 0);
    } else {
      const stone = rock(scene, 0.16, mat(i % 2 ? 0x5c566e : 0x6f6880), Math.cos(a) * 0.78, 0.07, Math.sin(a) * 0.78, 1.1, 0.62, 0.9);
      stone.rotation.set(i, i * 2, 0);
    }
  }
  for (const [ry, rz] of [[0.8, 1.3], [-0.96, -1.3]]) { // two crossed bones
    cyl(scene, 0.05, 0.05, 0.95, 6, bone2, 0, 0.12, 0, PI / 2, ry, rz);
  }
  makeFire({
    y: 0.08, light: 0x7dffa8, power: 3.6, pool: "90,240,150", poolSize: 6.8, poolAlpha: 0.42, coal: 0x2fe08a,
    flames: [0x1fae74, 0x4fe89a, 0xf0ffe0, 0x2cc084, 0x66f0aa], ember: 0xa0ffc8,
  });
}

// ---------- seat and spade ----------

function addSeat({ scene, mat, group, box, rock, seg, reg }: Stage, { wood, iron }: Things) {
  const seat = group(scene, -1.62, 0, 0.05, 0, -0.18, 0);
  box(seat, 0.86, 0.1, 1.0, mat(0x514b62), 0, 0.05, 0);
  box(seat, 0.74, 0.26, 0.86, mat(0x645d78), 0, 0.22, 0);
  box(seat, 0.86, 0.08, 1.0, mat(0x7a728c), 0, 0.38, 0);
  for (const x of [-0.22, 0, 0.22]) box(seat, 0.12, 0.15, 0.02, mat(0x4a445c), x, 0.22, 0.435);
  const spade = reg(group(scene, -2.75, 0, 0.85, 0.1, 0.4, -0.22), 1, 39); // until the staff comes
  seg(spade, [0, 0.2, 0], [0, 1.15, 0], 0.05, wood);
  box(spade, 0.2, 0.05, 0.05, wood, 0, 1.2, 0);
  box(spade, 0.24, 0.3, 0.03, iron, 0, 0.12, 0);
  rock(scene, 0.3, mat(0x4a4248), -2.8, 0.02, 0.9, 1.4, 0.5, 1);
}

// ---------- levels 5 to 50 ----------

// 5: candles on every stone
function addCandles({ scene, unlit, group, cyl, cone, halo, reg, anim, noise }: Stage, { wax }: Things) {
  const all = reg(group(scene, 0, 0, 0), 5), flame = unlit(0xffd27a);
  // x, height of what they stand on, z, how many
  [
    [-3.6, 0.95, -2.98, 2], [-2.1, 0.86, -3.46, 1], [3.22, 0.9, -3.26, 2], [-2.55, 0, -0.55, 4], [0.9, 0, -1.45, 3],
    [-3.55, 0, 0.75, 3], [2.05, 0, 0.25, 3], [0.12, 1.05, -4.45, 1], [-0.9, 0, -2.6, 3],
  ].forEach(([px, py, pz, count], i) => {
    for (let k = 0; k < count; k++) {
      const h = 0.1 + ((i + k * 2) % 4) * 0.06;
      const x = px + (k ? Math.cos(k * 2.2 + i) * 0.14 : 0), z = pz + (k ? Math.sin(k * 2.2 + i) * (py ? 0.03 : 0.13) : 0);
      cyl(all, 0.04, 0.055, h, 6, wax, x, py + h / 2, z);
      const fire = cone(all, 0.03, 0.11, 5, flame, x, py + h + 0.06, z);
      if (k < 2) anim.push((t) => { fire.scale.y = 1 + noise(t * 3, i + k) * 0.28; });
    }
    halo(all, "255,180,90", 0.5, 0.85, px, py + 0.26, pz + 0.05);
  });
}

// 10: a raven on the tall cross (and a deep hood, worn)
function addRaven({ scene, mat, group, box, cone, rock, seg, reg, anim }: Stage, { ink, soul }: Things) {
  const g = reg(group(scene, 4.12, 1.36, -1.72, 0, -2.3, 0), 10), feathers = mat(0x5a5480), wing = mat(0x6f689a);
  g.scale.setScalar(1.35);
  const body = rock(g, 0.15, feathers, 0, 0.13, 0, 1.45, 0.9, 0.85);
  for (const k of [1, -1]) {
    box(g, 0.32, 0.13, 0.035, wing, -0.05, 0.15, k * 0.12, 0, 0, 0.3);
    seg(g, [0, 0.06, k * 0.05], [0.01, -0.05, k * 0.05], 0.02, ink);
  }
  box(g, 0.2, 0.035, 0.12, feathers, -0.26, 0.06, 0, 0, 0, 0.35);
  const head = group(g, 0.17, 0.26, 0);
  box(head, 0.15, 0.14, 0.14, feathers, 0, 0.02, 0);
  cone(head, 0.04, 0.16, 4, mat(0x8a7a5a), 0.14, 0, 0, 0, 0, -PI / 2);
  for (const k of [1, -1]) box(head, 0.03, 0.035, 0.01, soul, 0.03, 0.04, k * 0.073);
  anim.push((t) => {
    const look = Math.sin(t * 0.6);
    head.rotation.y = Math.sign(look) * Math.min(1, Math.max(0, (Math.abs(look) - 0.4) * 9)) * 0.6;
    head.rotation.z = Math.sin(t * 0.37) > 0.8 ? -0.35 : 0;
    body.scale.y = 0.9 + Math.sin(t * 2) * 0.03;
  });
}

// 15: somebody climbs out to say hello
function addHello({ scene, mat, group, rock, reg, anim }: Stage, { makeBones, boneArm }: Things) {
  const g = reg(group(scene, 2.72, 0.04, -0.5, 0, -1.95, 0), 15), skeleton = makeBones(g, 0, 0, 0, 0);
  skeleton.scale.setScalar(1.08);
  boneArm(skeleton, [[0, 0.6, 0.24], [0.2, 0.32, 0.32], [0.32, 0.06, 0.3]]);
  const waving = group(skeleton, 0, 0.6, -0.24);
  boneArm(waving, [[0, 0, 0], [0.06, 0.12, -0.28], [0.08, 0.46, -0.3]]);
  for (let i = 0; i < 7; i++) {
    rock(g, 0.1 + (i % 3) * 0.03, mat(0x4a4248), Math.cos(i * 0.9) * 0.42, 0.06, Math.sin(i * 0.9) * 0.42, 1.2, 0.7, 1, i);
  }
  anim.push((t) => {
    waving.rotation.x = Math.sin(t * 5) * (Math.sin(t * 0.7) > -0.2 ? 0.28 : 0.03);
    skeleton.head.rotation.x = Math.sin(t * 1.3) * 0.12;
    skeleton.head.jaw.rotation.z = -Math.max(0, Math.sin(t * 5) * Math.sin(t * 0.7)) * 0.3;
  });
}

// 20: lanterns that hold a soul each (and a long cloak, worn)
function addLanterns({ scene, group, box, cyl, cone, seg, halo, reg, anim }: Stage, { iron, soul, gem }: Things) {
  const all = reg(group(scene, 0, 0, 0), 20);
  const lamp = (p: Object3D, x: number, y: number, z: number, length: number, i: number) => {
    const g = group(p, x, y, z);
    seg(g, [0, 0, 0], [0, -length + 0.2, 0], 0.016, iron);
    const cage = group(g, 0, -length, 0);
    cyl(cage, 0.1, 0.12, 0.04, 6, iron, 0, -0.15, 0);
    cone(cage, 0.15, 0.13, 6, iron, 0, 0.19, 0);
    for (let k = 0; k < 6; k++) box(cage, 0.016, 0.28, 0.016, iron, Math.cos(k * 1.047) * 0.11, 0, Math.sin(k * 1.047) * 0.11);
    const flame = gem(cage, 0.085, soul, 0, 0, 0);
    halo(cage, "50,230,130", 0.5, 1.0, 0, 0, 0);
    anim.push((t) => {
      g.rotation.z = Math.sin(t * 0.9 + i * 1.7) * 0.05;
      flame.position.y = Math.sin(t * 1.6 + i) * 0.05;
      flame.rotation.y = t + i;
    });
  };
  lamp(all, -3.65, 3.2, -3.05, 0.6, 0);
  lamp(all, -2.4, 3.3, -2.8, 0.75, 1);
  lamp(all, -1.55, 3.45, -2.6, 0.55, 2);
}

// 25: a cat, long dead and very comfortable
function addCat({ scene, group, box, cone, path, reg, anim }: Stage, { bone, bone2, ink, soul }: Things) {
  const g = reg(group(scene, 1.62, 0, 1.05, 0, -2.35, 0), 25);
  g.scale.setScalar(1.25);
  path(g, [[-0.16, 0.13, 0], [-0.1, 0.28, 0], [0.04, 0.4, 0], [0.12, 0.5, 0]], 0.05, bone2); // the spine and its ribs
  for (const [x, y, width] of [[-0.07, 0.24, 0.17], [0, 0.31, 0.18], [0.06, 0.38, 0.16]]) {
    for (const k of [1, -1]) box(g, 0.13, 0.028, 0.028, bone, x + 0.05, y - 0.05, k * width / 2, 0, 0, -0.8);
    box(g, 0.028, 0.028, width, bone, x + 0.09, y - 0.1, 0);
  }
  for (const k of [1, -1]) {
    path(g, [[0.1, 0.4, k * 0.06], [0.14, 0.2, k * 0.07], [0.15, 0.02, k * 0.07]], 0.036, bone);
    box(g, 0.08, 0.03, 0.05, bone, 0.18, 0.015, k * 0.07);
    path(g, [[-0.14, 0.14, k * 0.08], [0.02, 0.15, k * 0.13], [-0.06, 0.02, k * 0.13]], 0.042, bone);
    box(g, 0.12, 0.03, 0.05, bone, 0, 0.015, k * 0.13);
  }
  const tail = group(g, -0.18, 0.1, 0);
  path(tail, [[0, 0, 0], [-0.16, 0, 0.1], [-0.2, 0.12, 0.2], [-0.12, 0.28, 0.24], [-0.16, 0.38, 0.2]], [0.04, 0.036, 0.032, 0.026], bone2);
  const head = group(g, 0.16, 0.58, 0);
  box(head, 0.17, 0.15, 0.2, bone, 0, 0, 0);
  box(head, 0.08, 0.08, 0.11, bone, 0.11, -0.03, 0);
  box(head, 0.015, 0.025, 0.03, ink, 0.155, -0.005, 0);
  for (const k of [1, -1]) {
    box(head, 0.02, 0.07, 0.065, ink, 0.083, 0.02, k * 0.055);
    box(head, 0.015, 0.04, 0.028, soul, 0.095, 0.02, k * 0.055);
    cone(head, 0.05, 0.13, 4, bone, -0.02, 0.13, k * 0.07);
  }
  anim.push((t) => {
    tail.rotation.x = Math.sin(t * 1.4) * 0.22;
    head.rotation.x = Math.sin(t * 0.5) * 0.2;
    head.rotation.y = Math.sin(t * 0.33) * 0.35;
  });
}

// 30: ghosts, just passing through
function addGhosts({ scene, group, reg, anim }: Stage, { makeGhost }: Things) {
  const all = reg(group(scene, 0, 0, 0), 30), ghosts = [0, 1, 2].map((i) => makeGhost(all, 1.0 - i * 0.1));
  // x, y, z, how far they drift, how fast
  const paths = [[-0.75, 2.45, -2.6, 0.75, 0.35], [1.6, 1.45, -3.7, 0.6, 0.28], [-3.4, 1.95, -2.2, 0.7, 0.31]];
  anim.push((t) => {
    paths.forEach(([x, y, z, reach, speed], i) => {
      const a = t * speed + i * 2.1;
      ghosts[i].position.set(x + Math.sin(a) * reach, y + Math.sin(t * 1.1 + i) * 0.12, z + Math.cos(a) * 0.3);
      ghosts[i].rotation.y = -PI / 2 + Math.cos(a) * 0.8;
      ghosts[i].rotation.z = Math.sin(t * 0.8 + i) * 0.1;
    });
  });
}

// 35: a throne of bone (and the crown, worn)
function addThrone({ scene, mat, group, box, cone, path, reg }: Stage, { bone, makeSkull }: Things) {
  const g = reg(group(scene, -1.5, 0, 0.05, 0, -0.25, 0), 35);
  box(g, 0.14, 1.5, 0.84, mat(0x3a2a56), -0.52, 0.85, 0, 0, 0, 0.1);
  for (const k of [1, -1]) {
    path(g, [[-0.5, 0.2, k * 0.46], [-0.6, 1.2, k * 0.5], [-0.82, 1.75, k * 0.58], [-0.72, 2.15, k * 0.6]], [0.12, 0.1, 0.07], bone);
    path(g, [[-0.5, 0.66, k * 0.5], [-0.1, 0.7, k * 0.54], [0.18, 0.62, k * 0.5]], [0.1, 0.085], bone);
    makeSkull(g, 0.5, 0.2, 0.68, k * 0.5);
  }
  for (const [z, y] of [[0, 2.25], [0.2, 2.05], [-0.2, 2.05]]) cone(g, 0.07, 0.6, 5, bone, -0.64, y - 0.25, z, 0, 0, 0.15);
  makeSkull(g, 0.9, -0.58, 1.68, 0);
}

// 40: the band
function addBand({ scene, mat, unlit, group, box, cyl, torus, seg, path, reg, anim }: Stage, things: Things) {
  const { bone, bone2, wood, ink, silver, makeBones, boneArm, boneLegs } = things;
  const all = reg(group(scene, 0, 0, 0), 40);
  // the fiddler
  const fiddler = group(all, -3.2, 0, -0.15, 0, -0.7, 0), fb = makeBones(fiddler, 0, 0.62, 0, 0);
  boneLegs(fiddler);
  fb.head.rotation.x = 0.25;
  const hat = group(fb.head, -0.02, 0.3, 0, 0, 0, 0.1);
  cyl(hat, 0.24, 0.24, 0.03, 10, ink, 0, 0, 0);
  cyl(hat, 0.17, 0.15, 0.26, 10, mat(0x2c2840), 0, 0.14, 0);
  cyl(hat, 0.158, 0.156, 0.05, 10, mat(0xa03a5a), 0, 0.05, 0);
  const fiddle = group(fb, 0.2, 0.62, 0.26, 0.2, -0.5, 0.1);
  box(fiddle, 0.24, 0.05, 0.17, mat(0xb0602c), 0, 0, 0);
  box(fiddle, 0.15, 0.052, 0.12, mat(0xc87a3c), 0.02, 0.004, 0);
  seg(fiddle, [0.1, 0.02, 0], [0.42, 0.03, 0], 0.03, ink);
  boneArm(fb, [[0, 0.6, 0.24], [0.26, 0.4, 0.46], [0.5, 0.58, 0.46]]);
  const bow = group(fb, 0, 0.6, -0.24);
  boneArm(bow, [[0, 0, 0], [0.22, -0.16, -0.1], [0.36, 0.04, 0.16]]);
  seg(bow, [0.3, 0.1, -0.12], [0.3, 0.14, 0.62], 0.018, wood);
  // the drummer
  const drummer = group(all, -4.65, 0, -1.15, 0, -0.75, 0), db = makeBones(drummer, 0, 0.42, 0, 0);
  box(drummer, 0.4, 0.4, 0.4, mat(0x5c566e), -0.04, 0.2, 0);
  for (const z of [0.12, -0.12]) {
    path(drummer, [[0, 0.42, z], [0.32, 0.42, z * 1.8], [0.34, 0.04, z * 2]], 0.05, bone);
    box(drummer, 0.16, 0.04, 0.07, bone2, 0.4, 0.02, z * 2);
  }
  cyl(drummer, 0.25, 0.22, 0.4, 10, mat(0x8a3a50), 0.58, 0.24, 0);
  for (const y of [0.05, 0.43]) torus(drummer, 0.25, 0.022, 4, 10, silver, 0.58, y, 0, PI / 2);
  cyl(drummer, 0.235, 0.235, 0.02, 10, bone, 0.58, 0.45, 0);
  const sticks = [1, -1].map((k) => {
    const a = group(db, 0, 0.58, k * 0.24);
    boneArm(a, [[0, 0, 0], [0.16, -0.26, k * 0.1], [0.34, -0.2, -k * 0.04]]);
    seg(a, [0.34, -0.14, -k * 0.04], [0.58, -0.3, -k * 0.14], 0.026, wood);
    return a;
  });
  const notes = [0, 1, 2, 3].map((i) => {
    const n = group(all, 0, 0, 0), look = unlit(i % 2 ? 0xc9a0ff : 0x9dffc0);
    box(n, 0.07, 0.05, 0.02, look, 0, 0, 0);
    box(n, 0.018, 0.19, 0.02, look, 0.03, 0.09, 0);
    box(n, 0.07, 0.03, 0.02, look, 0.06, 0.17, 0);
    return n;
  });
  anim.push((t) => {
    const beat = t * 7;
    bow.rotation.y = Math.sin(beat) * 0.3;
    fiddler.position.y = Math.abs(Math.sin(beat / 2)) * 0.035;
    fb.head.jaw.rotation.z = -Math.max(0, Math.sin(beat / 2)) * 0.25;
    fb.head.rotation.z = Math.sin(beat / 2) * 0.08;
    sticks.forEach((a, i) => { a.rotation.z = Math.max(0, Math.sin(beat + i * PI)) * 0.55; });
    db.head.rotation.z = Math.sin(beat) * 0.12;
    db.head.jaw.rotation.z = -0.12;
    notes.forEach((n, i) => {
      const k = (t * 0.28 + i / 4) % 1;
      n.position.set(-3.9 + (i % 2) * 0.5 + Math.sin(t * 1.5 + i) * 0.14, 1.75 + k * 0.9, -0.8);
      n.rotation.z = Math.sin(t * 2 + i) * 0.25;
      n.scale.setScalar(Math.sin(k * PI) * 1.35 + 0.01);
    });
  });
}

// 45: the arch opens on the other side
function addRift({ unlit, put, group, seg, halo, reg, anim }: Stage, { gem }: Things, arch: Group) {
  const g = reg(group(arch, 0, 0, 0.02), 45);
  const opening = [[-1.02, 0.1], [1.02, 0.1], [1.02, 2.25], [0.92, 2.75], [0.6, 3.2], [0, 3.6], [-0.6, 3.2], [-0.92, 2.75], [-1.02, 2.25]];
  put(g, new Mesh(new ShapeGeometry(new Shape(opening.map(([x, y]) => new Vector2(x, y)))), unlit(0x3a1672, { fog: false })), 0, 0, -0.05);
  const hues = [0xfff0ff, 0xe6c4ff, 0xc890ff, 0xa060f0, 0x7a3cd0, 0x5a28a8].map((c) => unlit(c, { fog: false }));
  const turning: [Group, number, number][] = []; // the swirl, its start and its speed
  for (const q of [0, 1]) {
    const w = group(g, 0, 1.78, q * 0.03);
    for (let k = 0; k < 3; k++) {
      for (let i = 0; i < 15; i++) {
        const at = (n: number): At => {
          const r = 0.05 + n * 0.062, a = k * 2.094 + q * 1.05 + n * 0.27;
          return [Math.cos(a) * r, Math.sin(a) * r, 0.02];
        };
        seg(w, at(i), at(i + 1), q ? 0.035 : 0.095 - i * 0.003, hues[Math.min(5, Math.floor(i / 2.6) + (q ? 0 : 1))]);
      }
    }
    turning.push([w, 0, -(0.55 + q * 0.5)]);
  }
  gem(g, 0.12, hues[0], 0, 1.78, 0.05);
  halo(g, "190,120,255", 0.6, 4.4, 0, 1.8, 0.4);
  const motes = [0, 1, 2, 3, 4, 5, 6].map((i) => gem(g, 0.05, unlit(i % 2 ? 0xdcb4ff : 0x9dffc0), 0, 0, 0));
  anim.push((t) => {
    turning.forEach(([w, from, speed]) => { w.rotation.z = from + t * speed; });
    motes.forEach((m, i) => {
      const k = (t * 0.22 + i / 7) % 1, a = i * 2.4 + t * 0.4;
      m.position.set(Math.cos(a) * (0.2 + k * 0.9), 1.7 + Math.sin(a) * (0.2 + k * 0.8), 0.1 + k * 1.5);
      m.rotation.set(t + i, t, 0);
      m.scale.setScalar(Math.sin(k * PI) * 1.2 + 0.01);
    });
  });
}

// 50: the bone dragon, curled round the ruins
function addDragon({ scene, mat, unlit, group, box, cone, rock, seg, path, halo, reg, anim }: Stage, { ink, soul }: Things) {
  const g = reg(group(scene, 0, 0, 0), 50), skin = mat(0xe8dfc8, { emissive: 0x2c2a30 }), skin2 = mat(0xc4b89c, { emissive: 0x24222c });
  const line = new CatmullRomCurve3([
    [-5.1, 0.12, -1.9], [-5.9, 0.3, -2.8], [-6.3, 1.0, -4.3], [-5.2, 2.4, -6.0], [-3.4, 2.95, -6.5], [-1.4, 3.3, -6.6], [0.8, 3.7, -6.6],
    [2.7, 3.85, -6.2], [4.0, 3.75, -5.2], [4.3, 3.2, -4.2], [3.95, 2.6, -3.6],
  ].map(([x, y, z]) => new Vector3(x, y, z)));
  // the spine, a vertebra at a time, each turned along the curve
  const N = 58, look = new Object3D();
  g.add(look);
  for (let i = 0; i <= N; i++) {
    const k = i / N, p = line.getPointAt(k), d = line.getTangentAt(k), s = 0.07 + Math.sin(Math.min(1, k * 1.25) * PI * 0.62) * 0.15;
    const v = group(g, p.x, p.y, p.z);
    look.position.copy(p);
    look.lookAt(p.clone().add(d));
    v.quaternion.copy(look.quaternion);
    rock(v, s, i % 2 ? skin : skin2, 0, 0, 0, 1, 0.9, 1.15);
    if (i > 5) cone(v, s * 0.36, s * 1.9, 4, skin2, 0, s * 1.35, -s * 0.3, -0.45, 0, 0);
  }
  for (let i = 0; i < 9; i++) { // the ribs
    const p = line.getPointAt(0.37 + i * 0.026), r = 0.62 + Math.sin((i + 1) / 10 * PI) * 0.5;
    for (const k of [1, -1]) {
      path(g, [
        [p.x, p.y - 0.05, p.z], [p.x - 0.05, p.y - r * 0.45, p.z + k * r * 0.62],
        [p.x - 0.1, p.y - r * 1.15, p.z + k * r * 0.55], [p.x - 0.14, p.y - r * 1.6, p.z + k * r * 0.2],
      ], [0.1, 0.085, 0.06], i % 2 ? skin : skin2);
    }
  }
  // S: the shoulder, E: the elbow, tips: the fingers' ends; between them a thin violet skin
  const wing = (S: At, E: At, tips: readonly At[]) => {
    const w = group(g, S[0], S[1], S[2]), e = [E[0] - S[0], E[1] - S[1], E[2] - S[2]];
    seg(w, [0, 0, 0], e, 0.17, skin);
    const q = tips.map((p) => [p[0] - S[0], p[1] - S[1], p[2] - S[2]]);
    for (const p of q) path(w, [e, [(e[0] + p[0]) / 2, (e[1] + p[1]) / 2 + 0.22, (e[2] + p[2]) / 2], p], [0.1, 0.065], skin2);
    const corners: number[] = [];
    for (let i = 0; i < q.length - 1; i++) {
      const m = [(q[i][0] + q[i + 1][0]) / 2 * 0.75 + e[0] * 0.25, (q[i][1] + q[i + 1][1]) / 2 * 0.75 + e[1] * 0.25, q[i][2]];
      corners.push(...e, ...q[i], ...m, ...e, ...m, ...q[i + 1]);
    }
    const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(corners, 3));
    w.add(new Mesh(geometry, unlit(0x6a4a9c, { side: DoubleSide, transparent: true, opacity: 0.55, depthWrite: false })));
    return w;
  };
  const left = wing([-1.6, 3.5, -6.8], [-3.0, 4.75, -7.0], [[-8.2, 4.9, -7.2], [-7.9, 3.7, -7.2], [-6.6, 2.7, -7.2], [-4.6, 2.5, -7.1]]);
  const right = wing([0.4, 3.75, -6.9], [2.4, 4.9, -7.2], [[8.4, 4.6, -7.4], [7.9, 3.3, -7.4], [6.4, 2.5, -7.4]]);
  // the head, bent down to the fire
  const head = group(g, 3.95, 2.6, -3.3, 0, -2.75, 0), q = group(head, 0, 0, 0, 0, 0, -0.22);
  q.scale.setScalar(1.5);
  box(q, 0.42, 0.3, 0.44, skin, 0, 0.06, 0);
  box(q, 0.5, 0.17, 0.3, skin, 0.42, 0.02, 0);
  box(q, 0.16, 0.2, 0.26, skin, 0.66, 0.03, 0);
  box(q, 0.5, 0.06, 0.12, skin2, 0.36, 0.14, 0);
  for (const k of [1, -1]) {
    box(q, 0.2, 0.15, 0.04, ink, 0.08, 0.09, k * 0.215);
    box(q, 0.09, 0.09, 0.04, soul, 0.1, 0.09, k * 0.228);
    halo(q, "60,240,140", 0.45, 0.4, 0.1, 0.09, k * 0.26);
    box(q, 0.05, 0.05, 0.03, ink, 0.7, 0.09, k * 0.125);
    path(q, [[-0.14, 0.18, k * 0.16], [-0.42, 0.36, k * 0.28], [-0.72, 0.36, k * 0.34]], [0.1, 0.065], skin2);
    cone(q, 0.06, 0.26, 4, skin2, -0.2, 0.02, k * 0.3, k * 1.2, 0, 0);
    for (let i = 0; i < 4; i++) cone(q, 0.028, 0.12, 4, skin, 0.28 + i * 0.13, -0.1, k * 0.12, PI, 0, 0);
  }
  const jaw = group(q, -0.02, -0.1, 0);
  box(jaw, 0.68, 0.07, 0.26, skin2, 0.36, -0.07, 0);
  for (const k of [1, -1]) for (const i of [0, 1, 2]) cone(jaw, 0.025, 0.1, 4, skin, 0.38 + i * 0.13, 0, k * 0.1);
  const breath = [0, 1, 2].map(() => halo(head, SOULRGB, 0.5, 0.2, 0, 0, 0));
  anim.push((t) => {
    head.rotation.y = -2.75 + Math.sin(t * 0.35) * 0.14;
    head.rotation.z = Math.sin(t * 0.5) * 0.05;
    jaw.rotation.z = -0.12 - Math.max(0, Math.sin(t * 0.5)) * 0.18;
    left.rotation.z = Math.sin(t * 0.6) * 0.03;
    right.rotation.z = -Math.sin(t * 0.6) * 0.03;
    breath.forEach((b, i) => {
      const k = (t * 0.3 + i / 3) % 1;
      b.position.set(0.95 + k * 0.5, -0.28 - k * 0.12, 0);
      b.scale.setScalar(0.12 + k * 0.5);
      b.material.opacity = 1 - k;
    });
  });
}

// ---------- the necromancer ----------

function addNecromancer(
  stage: Stage, things: Things, restingStaff: Staff, { candleLight, riftLight }: { candleLight: PointLight; riftLight: PointLight },
) {
  const { scene, mat, own, unlit, group, box, cyl, cone, rock, seg, path, halo, reg, anim, state, person, makeSparks, makeRing } = stage;
  const { bone, bone2, ink, silver, soul, gem, makeSkull, makeStaff, makeGhost } = things;
  // Their own, as the level changes their colours.
  const robe = own(0x6a4a8c), robe2 = own(0x50386e), trim = own(0x8a7f9c);
  const hair = mat(0xd9d4e0), skin = mat(0xcdbfb8), shoe = mat(0x2c2434), cloak = mat(0x3d2a5c);
  const me = person({
    tunic: robe, sleeve: robe, cuff: robe2, skin, belt: shoe, buckle: bone,
    head(p) {
      box(p, 0.33, 0.34, 0.32, skin, 0, 0.17, 0);
      for (const z of [0.08, -0.08]) {
        box(p, 0.04, 0.08, 0.09, mat(0x6a5070), 0.152, 0.2, z);
        box(p, 0.03, 0.045, 0.05, soul, 0.17, 0.2, z);
        box(p, 0.04, 0.03, 0.1, ink, 0.165, 0.265, z, z * 4, 0, 0);
      }
      box(p, 0.07, 0.08, 0.06, skin, 0.185, 0.12, 0);
      box(p, 0.02, 0.02, 0.12, mat(0x6a4058), 0.168, 0.05, 0);
      box(p, 0.12, 0.52, 0.36, hair, -0.13, 0.12, 0);
      reg(box(p, 0.36, 0.09, 0.35, hair, -0.01, 0.37, 0), 1, 9); // bare-headed until the hood
      for (const k of [1, -1]) box(p, 0.08, 0.5, 0.05, hair, 0, 0.04, k * 0.18);
      const hood = reg(group(p, 0, 0, 0), 10);
      box(hood, 0.36, 0.1, 0.46, robe2, -0.05, 0.42, 0);
      box(hood, 0.14, 0.5, 0.46, robe2, -0.2, 0.2, 0);
      for (const k of [1, -1]) {
        box(hood, 0.2, 0.46, 0.05, robe2, -0.12, 0.19, k * 0.215);
        box(hood, 0.045, 0.48, 0.06, trim, 0, 0.19, k * 0.22);
      }
      box(hood, 0.05, 0.06, 0.47, trim, 0.15, 0.43, 0);
      cone(hood, 0.2, 0.34, 4, robe2, -0.14, 0.52, 0, 0, PI / 4, 0.75);
      const crown = reg(group(p, 0, 0, 0), 35);
      box(crown, 0.47, 0.06, 0.5, bone, 0, 0.48, 0);
      [[0.2, 0], [0.2, 0.16], [0.2, -0.16], [0, 0.23], [0, -0.23]].forEach(([x, z], i) => {
        cone(crown, 0.045, i ? 0.24 : 0.34, 4, bone, x, i ? 0.6 : 0.65, z, 0, 0, x ? -0.12 : 0);
      });
      gem(crown, 0.05, unlit(0xc08aff), 0.25, 0.49, 0);
    },
    torso(p, h, seated) {
      box(p, 0.06, h, 0.1, trim, 0.18, h / 2, 0);
      [0.5, 0.64, 0.78].forEach((k, i) => box(p, 0.03, 0.035, 0.32 - i * 0.04, bone, 0.205, h * k, 0));
      const mantle = reg(group(p, 0, 0, 0), 10);
      box(mantle, 0.46, 0.1, 0.62, robe2, 0, h * 0.97, 0);
      for (const k of [1, -1]) {
        for (const i of [0, 1, 2]) cone(mantle, 0.05, 0.24, 4, bone, 0.12 - i * 0.13, h * 1.04, k * 0.36, k * 0.9, 0, 0);
      }
      const cape = reg(group(p, 0, 0, 0), 20), length = seated ? 0.98 : 1.36;
      box(cape, 0.06, length, 0.66, cloak, -0.26, h - length / 2, 0, 0, 0, -0.04);
      for (const k of [1, -1]) box(cape, 0.2, length * 0.82, 0.04, cloak, -0.16, h - length * 0.43, k * 0.34);
      for (let i = -2; i <= 2; i++) cone(cape, 0.08, 0.16, 3, cloak, -0.23, h - length - 0.05, i * 0.135, PI, 0, 0);
      makeSkull(cape, 0.36, 0.2, h * 0.93, 0);
      const pauldrons = reg(group(p, 0, 0, 0), 35);
      for (const k of [1, -1]) {
        rock(pauldrons, 0.17, silver, 0, h * 0.97, k * 0.36, 1.2, 0.7, 0.9);
        cone(pauldrons, 0.06, 0.28, 4, bone, 0, h * 1.12, k * 0.42, k * 0.5, 0, 0);
      }
    },
    seatedLegs(p) {
      box(p, 0.64, 0.2, 0.5, robe, 0.24, 0.45, 0);
      box(p, 0.22, 0.42, 0.5, robe2, 0.5, 0.25, 0, 0, 0, 0.1);
      box(p, 0.24, 0.05, 0.53, trim, 0.53, 0.07, 0);
      for (const z of [0.13, -0.13]) box(p, 0.24, 0.1, 0.16, shoe, 0.66, 0.06, z);
    },
    standingLegs(p) {
      cyl(p, 0.27, 0.37, 0.84, 8, robe, 0, 0.46, 0);
      cyl(p, 0.375, 0.385, 0.06, 8, trim, 0, 0.07, 0);
      for (const z of [0.12, -0.12]) box(p, 0.24, 0.09, 0.16, shoe, 0.3, 0.02, z);
    },
  });

  // resting: a chat with an old friend; day complete: the friend, held high, cackles
  const pal = makeSkull(me.fwd, 0.92, 0.63, 0.53, 0, 0, PI - 0.35, 0.1);
  const high = makeSkull(me.raised, 1.0, 0.69, 0.66, 0.2, 0, -0.85, 0.1), highGlow = halo(me.raised, SOULRGB, 0.75, 1.3, 0.69, 0.74, 0.16);
  const crest = group(high, -0.02, 0.28, 0);
  [[0.1, 0.34, 0], [0.07, 0.24, 0.08], [0.07, 0.22, -0.08]].forEach(([radius, height, z], i) => {
    cone(crest, radius, height, 5, unlit(i ? 0x4fe89a : 0xd8ffd8), 0, height / 2, z);
  });
  const wisps = [0, 1, 2, 3, 4, 5].map((i) => {
    const w = group(me.raised, 0, 0, 0);
    gem(w, 0.035, i % 2 ? unlit(0xc9a0ff) : soul, 0, 0, 0);
    halo(w, i % 2 ? "190,140,255" : SOULRGB, 0.6, 0.28, 0, 0, 0);
    return w;
  });
  // victory: the dead get up to cheer
  me.arm(me.sChest, -0.31, [[0, 0.54, -0.31], [0.14, 0.5, -0.54], [0.2, 0.82, -0.64]], [0.2, 0.9, -0.65]);
  const armL = me.sChest.children.slice(-3), palm = halo(me.sChest, SOULRGB, 0.85, 0.6, 0.22, 1.06, -0.66);
  const restArm = group(me.sChest, 0, 0, 0);
  me.arm(restArm, -0.31, [[0, 0.54, -0.31], [0.1, 0.26, -0.38], [0.2, 0, -0.36]], [0.22, -0.06, -0.36]);
  me.arm(restArm, 0.31, [[0, 0.54, 0.31], [0.08, 0.28, 0.48], [0.24, 0.24, 0.62]], [0.28, 0.25, 0.65]);
  makeStaff(restArm, 0.3, -0.86, 0.68);
  const armUp = group(me.sChest, 0, 0.54, 0.31);
  me.arm(armUp, 0, [[0, 0, 0], [0.1, 0.08, 0.28], [0.18, 0.36, 0.46]], [0.18, 0.43, 0.48]);
  const highStaff = makeStaff(armUp, 0.18, -0.62, 0.48);
  const spirits = [0, 1, 2, 3, 4].map((i) => makeGhost(scene, 0.8, i % 2 ? 0xd9c0ff : 0xc9ffe2));
  // x, z, turn
  const hands = [
    [-2.35, 1.15, 0.2], [-0.35, 1.55, 1.3], [0.75, 1.3, 2.1], [1.75, 0.35, 0.6], [-3.2, -0.35, 2.8], [1.25, -1.25, 1.7], [-2.6, -1.2, 0.9],
    [0.2, -1.6, 2.4],
  ].map(([x, z, turn]) => { // a hand of bone, up out of the ground
    const g = group(scene, x, 0, z, 0, turn, 0);
    seg(g, [0, -0.3, 0], [0, 0.32, 0], 0.06, bone);
    seg(g, [0.05, -0.3, 0.02], [0.04, 0.3, 0.02], 0.04, bone2);
    box(g, 0.05, 0.1, 0.15, bone, 0, 0.38, 0);
    [-0.06, -0.02, 0.02, 0.06].forEach((across, i) => { // the fingers
      const mid = i % 3 ? 0.03 : 0, tip = i % 3 ? 0.04 : 0; // the long fingers rise higher
      path(g, [[0, 0.42, across], [0.015, 0.52 + mid, across * 1.5], [0.06, 0.6 + tip, across * 1.7]], 0.026, bone);
    });
    seg(g, [0, 0.36, 0.07], [0.04, 0.45, 0.15], 0.026, bone);
    rock(g, 0.13, mat(0x4a4248), 0.02, 0.02, 0, 1.4, 0.5, 1.3);
    g.scale.setScalar(1.15);
    return g;
  });
  const sparks = makeSparks(0x9dffc0, 46, 0.11), gold = makeSparks(0xc9a0ff, 30, 0.1), ring = makeRing(0x7dffb0);
  const burst = halo(scene, "170,255,205", 0.9, 1, -1.1, 2.4, 0.9);

  anim.push((t) => {
    const { pose, poseT: u } = state, talk = Math.sin(t * 0.45);
    me.head.rotation.z = pose === "rest" ? -0.14 + (talk < 0 ? Math.sin(t * 4) * 0.035 : 0) : 0.14;
    me.head.rotation.x = pose === "rest" ? Math.sin(t * 0.6) * 0.08 : 0;
    pal.jaw.rotation.z = talk > 0 ? -Math.max(0, Math.sin(t * 9)) * 0.4 : 0;
    pal.rotation.x = Math.sin(t * 0.9) * 0.12;
    restingStaff.glow.material.opacity = 0.75 + Math.sin(t * 1.4) * 0.25;
    if (pose === "cheer") {
      me.raised.rotation.z = 0.05 + Math.sin(u * 9) * 0.08;
      high.jaw.rotation.z = -0.1 - Math.abs(Math.sin(u * 11)) * 0.45;
      high.rotation.z = 0.1 + Math.sin(u * 11) * 0.07;
      crest.scale.set(1, Math.min(1, u * 4) * (1 + Math.sin(u * 17) * 0.18), 1);
      highGlow.scale.setScalar(1.2 + Math.sin(u * 9) * 0.2);
      wisps.forEach((w, i) => {
        const a = u * 3 + i * 1.047, r = 0.22 + Math.min(0.2, u * 0.4);
        w.position.set(0.69 + Math.cos(a) * r, 0.74 + Math.sin(u * 2 + i) * 0.2, 0.2 + Math.sin(a) * r);
      });
    }
    if (pose === "victory") {
      const up = Math.min(1, u / 0.45);
      me.standing.rotation.y = -0.75 + Math.sin(u * 1.3) * 0.06;
      me.sHead.rotation.z = 0.28 * up;
      armUp.rotation.z = Math.sin(u * 4) * 0.06;
      highStaff.glow.scale.setScalar(1.4 + Math.sin(u * 9) * 0.3);
      palm.scale.setScalar(0.6 + Math.sin(u * 7) * 0.12);
      spirits.forEach((g, i) => {
        const a = u * 2.0 + i * 1.257, k = (u * 0.28 + i * 0.2) % 1, r = 0.75 + k * 0.55;
        g.position.set(-1.0 + Math.cos(a) * r, 0.35 + k * 2.3, 0.35 + Math.sin(a) * r);
        g.rotation.y = -a - PI / 2;
        g.rotation.z = 0.35;
        g.mat.opacity = Math.min(1, Math.sin(k * PI) * 1.5) * 0.8;
      });
      hands.forEach((g, i) => {
        const k = Math.max(0, Math.min(1, (u - 0.05 - i * 0.07) / 0.22));
        g.position.y = -0.85 * (1 - k) + Math.sin(k * PI) * 0.1;
        g.rotation.x = Math.sin(u * 7 + i * 1.3) * 0.24;
      });
      burst.material.opacity = Math.max(0, 0.9 - u * 1.4);
      burst.scale.setScalar(1.5 + u * 4);
      sparks.at([-1.42, 2.5, 1.05], 0.6, 0.3, (o) => (u + o) % 1.2);
      gold.at([0, 0.9, 0], 1, 1.5, (o) => (u + o) % 1.4);
      ring.at((u % 1.4) / 1.4);
    } else {
      me.standing.rotation.y = -0.75;
      me.sHead.rotation.z = 0;
    }
    me.body.position.y = pose === "stand" ? Math.min(0, -0.2 + u * 0.8) : 0; // getting up
  });

  return {
    dress(level: number) {
      const lich = level >= 35;
      robe.color.set(lich ? 0x3a3350 : 0x6a4a8c);
      robe2.color.set(lich ? 0x6a35a8 : 0x50386e);
      trim.color.set(lich ? 0xcfcade : 0x8a7f9c);
      trim.metalness = lich ? 0.45 : 0;
      trim.roughness = lich ? 0.4 : 0.9;
      candleLight.intensity = level >= 5 ? 0.9 * LIGHT : 0;
      riftLight.intensity = level >= 45 ? 1.3 * LIGHT : 0;
    },
    onPose(pose: Pose) {
      const sits = pose === "rest" || pose === "cheer", won = pose === "victory";
      me.seated.visible = restingStaff.visible = sits;
      me.standing.visible = !sits;
      me.fwd.visible = pose === "rest";
      me.cheer.visible = pose === "cheer";
      restArm.visible = pose === "stand";
      armUp.visible = palm.visible = won;
      for (const o of armL) o.visible = won;
      sparks.pts.visible = gold.pts.visible = ring.o.visible = burst.visible = won;
      for (const o of [...spirits, ...hands]) o.visible = won;
    },
  };
}
