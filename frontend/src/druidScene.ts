// The druid's scene: a stone circle at daybreak, a meadow, a great tree and a fire of mushrooms. Ported from its three
// r149 prototype as it was (docs/superpowers/specs/2026-12-18-hero-classes-design.md) onto the shared stage (stage.ts).
// Every level's things are built once, in the prototype's order: the seeded randoms follow it. On a boss the druid
// turns into a bear, and back.
import {
  AdditiveBlending, AmbientLight, BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, ConeGeometry, DirectionalLight, DoubleSide,
  Float32BufferAttribute, Fog, type Group, HemisphereLight, IcosahedronGeometry, Mesh, NormalBlending, type Object3D, OctahedronGeometry, Points,
  PointsMaterial, RingGeometry, type Sprite, TorusGeometry, Vector3,
} from "three";
import { LIGHT } from "./campKit";
import type { ClassScene, Pose } from "./classScene";
import { createStage, finish, type Item, type Place, type Solid, type Stage } from "./stage";

const PI = Math.PI;
const GREENS = [0x5d7d38, 0x6d8f3e, 0x7f9f46, 0x4f7034];
const BLOOMS = [0xf2789a, 0xffd35a, 0xf6f0e2, 0xb48ae6, 0xff9a5a];
// x, z, height and width of each standing stone
const STONES = [
  [-5.0, -1.5, 2.1, 0.72], [-4.25, -3.35, 2.45, 0.8], [-2.55, -4.6, 2.5, 0.78], [-0.45, -5.1, 2.35, 0.8], [4.15, -3.6, 2.5, 0.82], [5.05, -2.0, 2.2, 0.74],
];
const LIFE = "190,255,130"; // the glow of the staff

type Staff = Group & { glow: Sprite };
type Fly = Group & { flap(angle: number): void }; // a butterfly; flap turns its two wings
type Things = ReturnType<typeof createThings>;

export function buildDruidScene(): ClassScene {
  const stage = createStage();
  const { scene, sky } = stage;
  scene.fog = new Fog(0xd9a7a6, 15, 62);
  sky(
    [[-0.1, 0xffdca6], [0.02, 0xffcf96], [0.07, 0xf6a98e], [0.13, 0xcf8fae], [0.22, 0x8a86c2], [0.45, 0x5570b4], [1, 0x3d5aa0]],
    [-13.5, 5.0, -45, 2.5], 0xfff3cf, "255,222,160",
  );
  for (const stars of scene.children.filter((o): o is Points => (o as Points).isPoints)) scene.remove(stars); // no stars: it is morning
  const things = createThings(stage);
  addLights(stage);
  addMeadow(stage, things);
  addStones(stage, things);
  addGreatTree(stage, things);
  addFire(stage, things);
  addFireflies(stage, things);
  addSeat(stage, things);
  const restingStaff = things.makeStaff(scene, -2.3, 0, 0.38, 0.05, 0.5, -0.13);

  addBlooms(stage, things);
  addSapling(stage, things);
  addHive(stage, things);
  addCub(stage, things);
  addSpring(stage, things);
  addButterflies(stage, things);
  addTotem(stage, things);
  addLintels(stage, things);

  return finish(stage, addDruid(stage, things, restingStaff));
}

// What the stones, the levels and the druid share: the seeded randoms, materials, and the staff and the butterflies.
function createThings({ mat, steel, unlit, put, solid, group, box, cone, torus, seg, path, seeded, reg, halo }: Stage) {
  const rnd = seeded(13); // the firs and the grass, the great tree, the fireflies and the meadow's flowers
  const pick = (from: readonly number[]) => from[Math.floor(rnd() * from.length)];
  const bark = mat(0x5e5148), darkBark = mat(0x463b36), moss = mat(0x5f7f3a), leaf = mat(0x5c8a3e), leafLight = mat(0x7fa648);
  const bone = mat(0xe6d9bc), gold = steel(0xdcae4a), clay = mat(0xa85f3c), rope = mat(0xc9b184), ink = mat(0x2a1a14);
  const rune = unlit(0xc6ff7a, { transparent: true }), seed = unlit(0xc8ff8a);
  const gem = (p: Object3D, r: number, m: Solid, x?: number, y?: number, z?: number) => put(p, solid(new OctahedronGeometry(r, 0), m), x, y, z);
  // A rough block: narrower at the top, its corners a little off.
  const slab = (p: Object3D, w: number, h: number, d: number, m: Solid, top: number, ...at: Place) => {
    const g = new BoxGeometry(w, h, d, 1, 3, 1), a = g.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const X = a.getX(i), Y = a.getY(i), Z = a.getZ(i), f = Y / h + 0.5, k = 1 - f * (1 - top);
      const n = Math.sin(X * 91 + Y * 47 + Z * 23 + w * 310 + h * 77);
      a.setXYZ(i, X * k + n * w * 0.05, Y + (f > 0.9 ? n * h * 0.035 : 0), Z * k);
    }
    return put(p, solid(g, m), ...at);
  };
  // One side's antler, s times its size.
  const antler = (p: Object3D, k: number, s: number, m: Solid) => {
    path(p, [[0, 0, k * 0.1], [-0.07 * s, 0.22 * s, k * (0.1 + 0.12 * s)], [0.0, 0.46 * s, k * (0.1 + 0.2 * s)]], [0.05, 0.038], m);
    seg(p, [-0.05 * s, 0.18 * s, k * (0.1 + 0.1 * s)], [0.12 * s, 0.32 * s, k * (0.1 + 0.13 * s)], 0.034, m);
    seg(p, [-0.05 * s, 0.3 * s, k * (0.1 + 0.15 * s)], [-0.17 * s, 0.46 * s, k * (0.1 + 0.17 * s)], 0.032, m);
  };

  // ---------- the staff ----------

  const makeStaff = (p: Object3D, ...at: Place): Staff => {
    const g = group(p, ...at);
    path(g, [[0, 0, 0], [0.04, 0.5, 0], [-0.02, 1.0, 0], [0.02, 1.42, 0]], 0.065, bark);
    path(g, [[0.02, 1.42, 0], [0.2, 1.56, 0], [0.2, 1.78, 0], [0.02, 1.88, 0], [-0.12, 1.76, 0]], [0.055, 0.05, 0.045, 0.035], bark);
    gem(g, 0.075, seed, 0.04, 1.67, 0);
    for (const [x, y, turn] of [[-0.05, 1.36, 0.5], [0.1, 1.44, -0.7], [0.0, 1.1, 0.8]]) cone(g, 0.05, 0.16, 4, leafLight, x, y, 0.02, 0, 0, turn);
    const grand = reg(group(g, 0, 0, 0), 35); // in bloom
    [[0.22, 1.8], [0.02, 1.92], [0.21, 1.58], [-0.12, 1.74]].forEach(([x, y], i) => gem(grand, 0.055, mat(BLOOMS[i % 2 ? 0 : 2]), x, y, 0.02));
    torus(grand, 0.05, 0.015, 4, 8, gold, 0.02, 1.4, 0, PI / 2);
    torus(grand, 0.05, 0.015, 4, 8, gold, -0.02, 1.0, 0, PI / 2);
    return Object.assign(g, { glow: halo(g, LIFE, 0.7, 0.6, 0.04, 1.67, 0) });
  };

  // ---------- a butterfly ----------

  const makeFly = (p: Object3D, hex: number): Fly => {
    const g = group(p, 0, 0, 0), wing = unlit(hex, { side: DoubleSide });
    box(g, 0.1, 0.018, 0.018, ink, 0, 0, 0);
    const wings = [1, -1].map((k) => {
      const shape = new BufferGeometry();
      const corners = [0.04, 0, 0, 0.1, 0, k * 0.13, -0.01, 0, k * 0.09, 0, 0, 0, -0.01, 0, k * 0.08, -0.07, 0, k * 0.09];
      shape.setAttribute("position", new Float32BufferAttribute(corners, 3));
      const o = new Mesh(shape, wing);
      g.add(o);
      return o;
    });
    return Object.assign(g, { flap: (angle: number) => wings.forEach((o, i) => { o.rotation.x = (i ? 1 : -1) * angle; }) });
  };

  return { rnd, pick, bark, darkBark, moss, leaf, leafLight, bone, gold, clay, rope, ink, rune, seed, gem, slab, antler, makeStaff, makeFly };
}

// ---------- lights: a low sun behind, a soft sky ----------

function addLights({ scene, put }: Stage) {
  scene.add(new HemisphereLight(0xc8b8e0, 0x6a6a3a, 0.78 * LIGHT));
  scene.add(new AmbientLight(0xffd8c0, 0.16 * LIGHT));
  put(scene, new DirectionalLight(0xffc088, 1.0 * LIGHT), -9, 5.5, -12);
  put(scene, new DirectionalLight(0xffe2cc, 0.42 * LIGHT), 3, 5, 12);
}

// ---------- hills, mist and meadow ----------

function addMeadow({ scene, mat, unlit, put, solid, many, halo, anim }: Stage, { rnd, pick }: Things) {
  put(scene, solid(new CircleGeometry(60, 40), mat(0x587a3a)), 0, 0, 0, -PI / 2).castShadow = false;
  // x, width, height, z, colour
  const hills = [
    [-30, 12, 7.0, -50, 0xd79ca6], [-4, 15, 5.6, -52, 0xcd98ac], [24, 14, 8.4, -50, 0xc08eaa], [-22, 11, 4.6, -40, 0xa8839c],
    [10, 13, 4.6, -40, 0x9a7f9c], [33, 12, 5.6, -40, 0x947a98], [-30, 12, 3.6, -30, 0x7f7a82], [-9, 9, 2.3, -30, 0x8a8480],
    [19, 11, 3.4, -30, 0x787684],
  ];
  for (const [x, width, height, z, hex] of hills) {
    put(scene, new Mesh(new IcosahedronGeometry(1, 2), unlit(hex, { fog: false })), x, -0.6, z).scale.set(width, height, 5);
  }
  [[-13, 1.7, -27, 26], [8, 1.5, -25, 26], [24, 1.6, -26, 22], [-3, 1.1, -13, 15]].forEach(([x, y, z, size], i) => {
    const mist = halo(scene, "255,226,206", 0.4, size, x, y, z);
    mist.scale.y = 3.0;
    mist.material.blending = NormalBlending;
    anim.push((t) => { mist.position.x = x + Math.sin(t * 0.07 + i * 2) * 1.4; });
  });
  // a line of firs in the valley
  const firs: Item[] = [];
  for (let i = 0; i < 46; i++) {
    const x = -26 + i * 1.18 + rnd(), h = 1.5 + rnd() * 1.8;
    firs.push({ p: [x, h / 2 - 0.1, -20 - rnd() * 4], s: [0.55 + rnd() * 0.3, h, 0.55], c: pick([0x59705c, 0x64786a, 0x6c7c74]) });
  }
  many(scene, new ConeGeometry(1, 1, 5), firs);
  const tufts: Item[] = [];
  for (let i = 0; i < 420; i++) {
    const a = rnd() * PI * 2, r = 1.45 + Math.sqrt(rnd()) * 8.5, x = Math.cos(a) * r, z = Math.sin(a) * r * 0.8 - 0.6;
    if (z > 2.9) continue;
    tufts.push({
      p: [x, 0.07, z], s: [0.035 + rnd() * 0.03, 0.14 + rnd() * 0.2, 0.035],
      r: [(rnd() - 0.5) * 0.6, rnd() * 3, (rnd() - 0.5) * 0.6], c: pick(GREENS),
    });
  }
  many(scene, new ConeGeometry(1, 1, 4), tufts);
  // worn earth round the fire
  for (const [radius, hex, y] of [[1.9, 0x7d7a40, 0.006], [1.5, 0x80663c, 0.012]]) {
    const earth = put(scene, solid(new CircleGeometry(radius, 13), mat(hex)), -0.2, y, 0.05, -PI / 2);
    earth.castShadow = false;
    earth.scale.x = 1.25;
  }
}

// ---------- the standing stones; their marks wake at level 20 ----------

function addStones({ scene, mat, group, box, rock, halo, reg, anim }: Stage, { moss, rune, slab }: Things) {
  STONES.forEach(([x, z, height, width], i) => {
    const g = group(scene, x, 0, z, 0, Math.atan2(-x, -z) * 0.8, i % 2 ? 0.02 : -0.025), depth = 0.46, top = 0.76;
    slab(g, width, height, depth, mat(i % 2 ? 0x686a7c : 0x727386), top, 0, height / 2, 0);
    box(g, width * 0.8, 0.07, depth * 0.82, moss, 0.02, height + 0.01, 0);
    box(g, width * 0.4, 0.42, 0.03, moss, -width * 0.18, height - 0.2, depth * 0.39, 0, 0, 0.1);
    rock(g, 0.22, moss, width * 0.5, 0.04, 0.12, 1.3, 0.5, 1);
    const marks = reg(group(g, 0, 0, 0), 20);
    [0.62, 1.05, 1.48].forEach((y, k) => {
      const front = (depth / 2) * (1 - (y / height) * (1 - top)) + 0.02;
      // x, how far up, width, height, turn
      [[0, 0, 0.045, 0.28, 0], [0.07, 0.05 * (k - 1), 0.04, 0.17, 0.8], [-0.07, -0.05 * ((i + k) % 2), 0.04, 0.16, (i + k) % 2 ? -0.8 : 1.57]]
        .forEach(([dx, up, w, h, turn]) => { box(marks, w, h, 0.02, rune, dx, y + up, front, 0, 0, turn).castShadow = false; });
    });
    halo(marks, "120,255,110", 0.16, 1.7, 0, 1.05, 0.34);
  });
  anim.push((t) => { rune.opacity = 0.78 + Math.sin(t * 1.0) * 0.22; });
}

// ---------- the great tree: asleep until level 50 ----------

function addGreatTree({ scene, mat, unlit, group, box, cyl, cone, rock, seg, path, many, halo, reg, anim }: Stage, things: Things) {
  const { rnd, pick, bark, darkBark, moss, leaf, ink, gem } = things;
  const g = group(scene, 1.95, 0, -6.0, 0, -0.18, 0);
  cyl(g, 0.98, 1.32, 4.6, 10, bark, 0, 2.3, 0);
  cyl(g, 1.34, 1.85, 0.7, 10, bark, 0, 0.3, 0);
  for (let i = 0; i < 8; i++) { // the roots
    const a = i * 0.785 + 0.3, c = Math.cos(a), s = Math.sin(a);
    path(g, [[c * 1.2, 0.8, s * 1.2], [c * 1.9, 0.28, s * 1.9], [c * 2.8, -0.08, s * 2.8]], [0.5, 0.34], i % 2 ? darkBark : bark);
  }
  for (let i = 0; i < 7; i++) { // ridges of bark and moss, with a gap for the face
    const a = 0.15 + i * 0.47;
    if (i === 3) continue;
    box(g, 0.2, 1.5 + (i % 3) * 0.5, 0.14, i % 2 ? darkBark : moss, Math.cos(a) * 1.16, 1.5 + (i % 2) * 0.7, Math.sin(a) * 1.16, 0, -a + PI / 2, 0);
  }
  path(g, [[-0.6, 3.6, 0], [-1.7, 4.2, 0.3], [-3.0, 4.5, 0.4]], [0.5, 0.32], bark);
  path(g, [[0.6, 3.6, 0], [1.8, 4.1, 0.2], [3.0, 4.5, 0.3]], [0.5, 0.32], bark);
  // the face: brow, nose, a beard of moss
  const face = group(g, 0, 2.62, 1.06, -0.07, 0, 0);
  for (const k of [1, -1]) {
    seg(face, [k * 0.1, 0.2, 0.1], [k * 0.66, 0.36, -0.1], 0.17, darkBark);
    rock(face, 0.2, bark, k * 0.52, -0.2, -0.02, 1.1, 0.75, 0.7);
  }
  rock(face, 0.2, darkBark, 0, -0.1, 0.13, 0.75, 1.35, 0.9);
  [[-0.34, -0.72, 0.5], [-0.12, -0.86, 0.72], [0.12, -0.84, 0.66], [0.35, -0.7, 0.46]].forEach(([x, y, length], i) => {
    cone(face, 0.17, length, 5, i % 2 ? moss : leaf, x, y, 0.1, PI, 0, 0);
  });
  const asleep = reg(group(face, 0, 0, 0), 1, 49);
  for (const k of [1, -1]) {
    box(asleep, 0.32, 0.17, 0.08, bark, k * 0.34, 0.06, 0.02);
    box(asleep, 0.32, 0.035, 0.1, ink, k * 0.34, -0.03, 0.03, 0, 0, k * 0.1);
  }
  box(asleep, 0.42, 0.04, 0.06, ink, 0, -0.47, 0.13);
  const blob = (list: Item[], x: number, y: number, z: number, s: number, c: number) => {
    list.push({ p: [x, y, z], s: [s * 1.35, s * 0.75, s], r: [rnd(), rnd() * 3, rnd() * 0.4], c });
  };
  const crown: Item[] = [];
  for (let i = 0; i < 40; i++) {
    const a = rnd() * PI * 2, r = Math.sqrt(rnd()) * 3.3;
    blob(crown, Math.cos(a) * r, 4.75 + rnd() * 0.9 - r * 0.1, Math.sin(a) * r * 0.5 + 0.3, 0.5 + rnd() * 0.35,
      pick([0x5d7d38, 0x6f9040, 0x547434]));
  }
  many(g, new IcosahedronGeometry(1, 0), crown);

  // 50: awake, in blossom, its arms lifted to the morning
  const awake = reg(group(g, 0, 0, 0), 50), blossom: Item[] = [], iris = unlit(0xffc83a);
  for (let i = 0; i < 74; i++) {
    const a = rnd() * PI * 2, r = Math.sqrt(rnd()) * 4.0;
    blob(blossom, Math.cos(a) * r, 4.6 + rnd() * 0.9 - r * 0.13, Math.sin(a) * r * 0.5 + 0.75, 0.36 + rnd() * 0.3,
      pick([0xf7a6c0, 0xffc9d6, 0xf08cae, 0xffe3e4, 0x8fb04c]));
  }
  many(awake, new IcosahedronGeometry(1, 0), blossom);
  const eyes = group(awake, 0, 2.62, 1.06, -0.07, 0, 0);
  const lids = [1, -1].map((k) => {
    box(eyes, 0.36, 0.28, 0.06, ink, k * 0.34, 0.03, 0.0);
    box(eyes, 0.26, 0.21, 0.08, iris, k * 0.34, 0.03, 0.02);
    halo(eyes, "255,205,90", 0.55, 0.95, k * 0.34, 0.03, 0.16);
    return box(eyes, 0.36, 0.28, 0.12, bark, k * 0.34, 0.03, 0.03);
  });
  const pupils = group(eyes, 0, 0, 0);
  for (const k of [1, -1]) box(pupils, 0.08, 0.15, 0.04, ink, k * 0.34, 0.03, 0.06);
  const mouth = group(eyes, 0, -0.46, 0.1);
  box(mouth, 0.5, 0.15, 0.08, ink, 0, 0, 0);
  for (const k of [1, -1]) box(mouth, 0.14, 0.08, 0.08, ink, k * 0.28, 0.06, 0, 0, 0, k * 0.5);
  const arms = [1, -1].map((k) => {
    const a = group(awake, k * 1.0, 2.5, 0.5);
    path(a, [[0, 0, 0], [k * 0.75, -0.25, 0.5], [k * 1.35, 0.35, 0.8]], [0.36, 0.28], bark);
    for (const [x, y, z] of [[0.15, 0.55, 0.05], [0.42, 0.48, 0.1], [0.55, 0.2, 0.15], [-0.12, 0.45, 0.2]]) { // the fingers
      seg(a, [k * 1.35, 0.35, 0.8], [k * (1.35 + x), 0.35 + y, 0.8 + z], 0.11, darkBark);
    }
    gem(a, 0.13, mat(0xf7a6c0), k * 1.8, 0.86, 0.95);
    gem(a, 0.11, mat(0xffc9d6), k * 1.5, 0.95, 0.9);
    return a;
  });
  const petals = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => box(awake, 0.1, 0.01, 0.07, unlit(i % 2 ? 0xffc9d6 : 0xf7a6c0), 0, 0, 0));
  anim.push((t) => {
    const lid = Math.sin(t * 0.8) > 0.985 ? 1 : 0.14;
    for (const o of lids) {
      o.scale.y = lid;
      o.position.y = 0.17 - lid * 0.14;
    }
    pupils.position.x = -0.05 + Math.sin(t * 0.3) * 0.05;
    mouth.scale.y = 1 + Math.max(0, Math.sin(t * 0.5)) * 0.35;
    arms.forEach((a, i) => { a.rotation.z = (i ? -1 : 1) * (0.05 + Math.sin(t * 0.7 + i) * 0.08); });
    petals.forEach((o, i) => {
      const k = (t * 0.07 + i * 0.1) % 1;
      o.position.set(-5.2 + i * 0.95 + Math.sin(t * 0.8 + i) * 0.5, 4.3 * (1 - k), 1.6 + (i % 4) * 1.1);
      o.rotation.set(Math.sin(t * 1.6 + i), t * 0.8 + i, Math.cos(t * 1.3 + i));
    });
  });
}

// ---------- the fire, in a ring of glowing mushrooms ----------

function addFire({ scene, mat, unlit, cyl, cone, rock, halo, makeFire }: Stage, { darkBark, bone }: Things) {
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * PI * 2;
    rock(scene, 0.15, mat(i % 2 ? 0x9a948c : 0x857f7c), Math.cos(a) * 0.68, 0.07, Math.sin(a) * 0.68, 1.1, 0.62, 0.9).rotation.set(i, i * 2, 0);
  }
  for (const [ry, rz] of [[0.8, 1.3], [-0.96, -1.3]]) cyl(scene, 0.07, 0.08, 1.0, 6, darkBark, 0, 0.12, 0, PI / 2, ry, rz);
  const caps = [unlit(0xbdf58a), unlit(0x8fe6b0), unlit(0xf0f59a)];
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * PI * 2 + (i % 3) * 0.06, r = 1.0 + (i % 2) * 0.12, h = 0.1 + (i % 4) * 0.04, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (x < -0.75 && Math.abs(z) < 0.5) continue; // the druid's seat
    cyl(scene, 0.022, 0.03, h, 5, bone, x, h / 2, z);
    cone(scene, 0.085, 0.08, 7, caps[i % 3], x, h + 0.035, z);
    if (i % 2) halo(scene, "190,245,140", 0.4, 0.5, x, h + 0.04, z);
  }
  makeFire({
    y: 0.08, light: 0xffa850, power: 3.1, pool: "255,190,90", poolSize: 5.6, poolAlpha: 0.42, coal: 0xff8a2a,
    flames: [0xf2812c, 0xffb740, 0xfff6c0, 0xf79a34, 0xffc452], ember: 0xe6ff8a,
  });
}

// ---------- fireflies, up late ----------

function addFireflies({ scene, glowTex, anim }: Stage, { rnd }: Things) {
  const N = 26, flies: number[][] = [], at = new BufferAttribute(new Float32Array(N * 3), 3);
  for (let i = 0; i < N; i++) flies.push([rnd() * 6.3, 0.9 + rnd() * 1.4, 0.35 + rnd() * 1.6, 0.25 + rnd() * 0.3]);
  const look = new PointsMaterial({
    map: glowTex("235,255,150", 1), size: 0.15, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
  });
  const dots = new Points(new BufferGeometry().setAttribute("position", at), look);
  dots.frustumCulled = false;
  scene.add(dots);
  anim.push((t) => {
    flies.forEach(([phase, radius, y, speed], i) => {
      const q = phase + t * speed;
      at.setXYZ(i, Math.cos(q) * radius, y + Math.sin(t * 0.8 + i) * 0.15, Math.sin(q) * radius);
    });
    at.needsUpdate = true;
    look.opacity = 0.75 + Math.sin(t * 2) * 0.2;
  });
}

// ---------- seat, basket, staff ----------

function addSeat({ scene, mat, group, cyl, rock, seg, torus, path, cone }: Stage, { darkBark, moss, leaf, leafLight }: Things) {
  cyl(scene, 0.38, 0.46, 0.4, 8, darkBark, -1.56, 0.2, 0.05);
  cyl(scene, 0.36, 0.36, 0.03, 8, mat(0xc49a66), -1.56, 0.41, 0.05);
  for (const a of [0.6, 2.4, 4.4]) { // the roots it sits on
    const c = Math.cos(a), s = Math.sin(a);
    seg(scene, [-1.56 + c * 0.36, 0.2, 0.05 + s * 0.36], [-1.56 + c * 0.72, -0.03, 0.05 + s * 0.72], 0.16, darkBark);
  }
  rock(scene, 0.14, moss, -1.85, 0.36, -0.12, 1.3, 0.5, 1);
  const basket = group(scene, -2.62, 0, 0.95);
  cyl(basket, 0.27, 0.2, 0.26, 9, mat(0xa87c48), 0, 0.13, 0);
  torus(basket, 0.27, 0.025, 4, 9, mat(0xc9a064), 0, 0.26, 0, PI / 2);
  path(basket, [[-0.26, 0.26, 0], [-0.14, 0.5, 0], [0.14, 0.5, 0], [0.26, 0.26, 0]], 0.03, mat(0xc9a064));
  const herbs: [number, number, Solid][] = [
    [-0.1, 0.05, leaf], [0.08, -0.06, leafLight], [0.02, 0.1, leaf], [0.13, 0.07, mat(0xb48ae6)], [-0.09, -0.1, mat(0xf2789a)],
  ];
  herbs.forEach(([x, z, m], i) => cone(basket, 0.07, 0.24, 4, m, x, 0.34, z, (i - 2) * 0.15, 0, (2 - i) * 0.15));
}

// ---------- levels 5 to 50 ----------

// 5: the meadow blooms
function addBlooms({ scene, group, many, reg }: Stage, { rnd, pick }: Things) {
  const flowers: Item[] = [], stems: Item[] = [];
  for (let i = 0; i < 190; i++) {
    const a = rnd() * PI * 2, r = 1.7 + Math.sqrt(rnd()) * 5.4, x = Math.cos(a) * r, z = Math.sin(a) * r * 0.75 - 0.5;
    if (z > 2.1 || (Math.abs(x + 1.5) < 0.6 && Math.abs(z) < 0.6)) continue; // not on the druid
    const y = 0.16 + rnd() * 0.2, q = 0.05 + rnd() * 0.035;
    flowers.push({ p: [x, y, z], s: [q, q * 0.6, q], r: [0.3, rnd() * 3, 0], c: pick(BLOOMS) });
    stems.push({ p: [x, y / 2, z], s: [0.012, y, 0.012], c: 0x5d7d38 });
  }
  const g = reg(group(scene, 0, 0, 0), 5);
  many(g, new IcosahedronGeometry(1, 0), flowers, { emissive: 0x2a1a1a });
  many(g, new BoxGeometry(1, 1, 1), stems);
}

// 10: a bent sapling holds a clay pot (and an antlered hood, worn)
function addSapling({ scene, mat, group, cyl, cone, seg, path, halo, reg, anim }: Stage, { darkBark, leafLight, clay, rope, bone }: Things) {
  const g = reg(group(scene, 0, 0, 0), 10);
  path(g, [[1.12, 0, -0.35], [1.2, 0.9, -0.3], [0.95, 1.65, -0.2], [0.45, 2.0, -0.08], [0, 1.94, 0]], [0.1, 0.085, 0.07, 0.05], darkBark);
  for (const [x, y, turn] of [[1.2, 1.0, -0.9], [1.05, 1.5, -0.6], [0.6, 2.0, 0.3], [0.3, 2.06, 0.2], [0.85, 1.85, -0.3]]) {
    cone(g, 0.07, 0.22, 4, leafLight, x + 0.06, y + 0.06, -0.15, 0, 0, turn);
  }
  seg(g, [0, 1.94, 0], [0, 1.62, 0], 0.018, rope);
  path(g, [[-0.18, 1.42, 0], [0, 1.64, 0], [0.18, 1.42, 0]], 0.016, rope);
  cyl(g, 0.15, 0.22, 0.12, 9, clay, 0, 1.4, 0);
  cyl(g, 0.22, 0.13, 0.17, 9, clay, 0, 1.26, 0);
  cyl(g, 0.18, 0.17, 0.04, 9, mat(0xc9794e), 0, 1.47, 0);
  cyl(g, 0.225, 0.225, 0.03, 9, bone, 0, 1.345, 0);
  const steam = [0, 1, 2].map(() => halo(g, "255,250,240", 0.4, 0.2, 0, 0, 0));
  for (const s of steam) s.material.blending = NormalBlending;
  anim.push((t) => steam.forEach((s, i) => {
    const k = (t * 0.32 + i / 3) % 1;
    s.position.set(Math.sin(t + i) * 0.04 + k * 0.08, 1.52 + k * 0.6, 0);
    s.scale.setScalar(0.14 + k * 0.35);
    s.material.opacity = 1 - k;
  }));
}

// 15: a straw hive and its bees
function addHive({ scene, mat, unlit, group, box, cyl, reg, anim }: Stage, { darkBark, rope, ink }: Things) {
  const g = reg(group(scene, -3.85, 0, -0.35, 0, 0.5, 0), 15), straw = mat(0xd9ab52), darkStraw = mat(0xc0903e);
  cyl(g, 0.36, 0.4, 0.5, 8, darkBark, 0, 0.25, 0);
  cyl(g, 0.42, 0.42, 0.06, 8, mat(0xa87c48), 0, 0.52, 0);
  [0.33, 0.35, 0.33, 0.28, 0.2, 0.1].forEach((r, i) => cyl(g, r * 0.94, r, 0.115, 11, i % 2 ? darkStraw : straw, 0, 0.61 + i * 0.11, 0));
  box(g, 0.14, 0.12, 0.06, ink, 0, 0.62, 0.33);
  cyl(g, 0.1, 0.1, 0.18, 8, mat(0xf0a52c, { emissive: 0x6a3a08 }), 0.52, 0.1, 0.28);
  cyl(g, 0.11, 0.11, 0.04, 8, rope, 0.52, 0.2, 0.28);
  const bees = [0, 1, 2, 3, 4, 5, 6].map(() => {
    const b = group(g, 0, 0, 0);
    box(b, 0.075, 0.05, 0.05, unlit(0xffc63a), 0, 0, 0);
    box(b, 0.02, 0.054, 0.054, ink, 0, 0, 0);
    box(b, 0.03, 0.008, 0.12, unlit(0xffffff), 0.005, 0.035, 0);
    return b;
  });
  anim.push((t) => bees.forEach((b, i) => {
    const a = t * (0.9 + i * 0.12) + i * 1.3, r = 0.5 + (i % 3) * 0.2;
    b.position.set(Math.cos(a) * r, 0.95 + Math.sin(t * 1.7 + i * 2) * 0.28, Math.sin(a) * r * 0.8 + 0.15);
    b.rotation.y = -a - PI / 2;
  }));
}

// 25: a bear cub with its own honey
function addCub({ scene, mat, group, box, cyl, rock, seg, path, reg, anim }: Stage, { clay, ink }: Things) {
  const fur = mat(0x7a4c2e), lightFur = mat(0xb98a5c);
  const g = reg(group(scene, 1.62, 0, 0.98, 0, -2.2, 0), 25);
  g.scale.setScalar(1.12);
  const body = rock(g, 0.27, fur, 0, 0.25, 0, 0.95, 1.05, 1.0);
  rock(g, 0.18, lightFur, 0.14, 0.23, 0, 0.7, 1.1, 0.95);
  for (const k of [1, -1]) {
    seg(g, [0.06, 0.1, k * 0.17], [0.36, 0.08, k * 0.22], 0.14, fur);
    box(g, 0.05, 0.13, 0.12, lightFur, 0.43, 0.1, k * 0.23);
    path(g, [[0.05, 0.4, k * 0.2], [0.24, 0.28, k * 0.2], [0.34, 0.27, k * 0.09]], 0.11, fur);
  }
  cyl(g, 0.1, 0.11, 0.2, 8, clay, 0.36, 0.22, 0);
  cyl(g, 0.085, 0.085, 0.02, 8, mat(0xf0a52c, { emissive: 0x8a4a08 }), 0.36, 0.325, 0);
  const head = group(g, 0.06, 0.58, 0);
  box(head, 0.28, 0.27, 0.32, fur, 0, 0.04, 0);
  box(head, 0.15, 0.13, 0.17, lightFur, 0.18, -0.02, 0);
  box(head, 0.04, 0.05, 0.08, ink, 0.26, 0.03, 0);
  for (const k of [1, -1]) {
    box(head, 0.02, 0.05, 0.045, ink, 0.145, 0.085, k * 0.085);
    cyl(head, 0.065, 0.065, 0.05, 7, fur, -0.02, 0.19, k * 0.13, 0, 0, PI / 2);
    cyl(head, 0.035, 0.035, 0.06, 7, lightFur, -0.01, 0.19, k * 0.13, 0, 0, PI / 2);
  }
  anim.push((t) => {
    body.scale.y = 1.05 + Math.sin(t * 1.7) * 0.025;
    const k = Math.max(0, Math.sin(t * 0.55));
    head.rotation.z = -0.1 - k * 0.3;
    head.rotation.x = Math.sin(t * 0.43) * 0.18;
    head.position.x = 0.06 + k * 0.06;
  });
}

// 30: a spring, with lilies and a frog
function addSpring({ scene, mat, unlit, put, group, box, cyl, cone, ball, rock, reg, anim }: Stage, { moss, ink, gem }: Things) {
  const g = reg(group(scene, 3.35, 0, -0.35, 0, -0.1, 0), 30), water = unlit(0x86c4cf), pad = mat(0x5c9a4a);
  for (const [radius, hex, y] of [[1.12, 0x5f6a4a, 0.016], [1.0, 0, 0.026]]) {
    put(g, new Mesh(new CircleGeometry(radius, 16), hex ? mat(hex) : water), 0, y, 0, -PI / 2).scale.y = 0.62;
  }
  put(g, new Mesh(new CircleGeometry(0.62, 12), unlit(0xb6dfe0)), -0.15, 0.032, 0.05, -PI / 2).scale.y = 0.4;
  for (let i = 0; i < 13; i++) { // the stones round it
    const a = (i / 13) * PI * 2;
    rock(g, 0.14 + (i % 3) * 0.03, mat(i % 2 ? 0x98939a : 0x857f86), Math.cos(a) * 1.08, 0.05, Math.sin(a) * 0.68, 1.2, 0.65, 1, i);
  }
  rock(g, 0.34, mat(0x8d8a92), 0.35, 0.22, -0.78, 1.3, 0.9, 0.9, 0.4);
  rock(g, 0.28, mat(0x98939a), 0.42, 0.6, -0.82, 1.2, 0.8, 0.9, 1.2);
  rock(g, 0.15, moss, 0.5, 0.82, -0.82, 1.5, 0.5, 1);
  box(g, 0.2, 0.62, 0.05, unlit(0xc9ecec), 0.32, 0.34, -0.5, 0.12, 0, 0);
  const drops = [0, 1, 2, 3, 4].map(() => box(g, 0.045, 0.09, 0.03, unlit(0xffffff), 0, 0, 0));
  const ripples = [0, 1].map(() => {
    return put(g, new Mesh(new RingGeometry(0.9, 1, 20), unlit(0xe6fafa, { transparent: true, depthWrite: false })), 0.3, 0.04, -0.3, -PI / 2);
  });
  // x, z and radius of each lily pad; every other one flowers
  [[-0.5, 0.2, 0.17], [-0.15, 0.36, 0.14], [0.55, 0.22, 0.16], [-0.62, -0.12, 0.12]].forEach(([x, z, r], i) => {
    cyl(g, r, r, 0.02, 9, pad, x, 0.045, z);
    if (i % 2) return;
    for (let k = 0; k < 6; k++) {
      const a = k * 1.05;
      const c = Math.cos(a), s = Math.sin(a);
      cone(g, 0.04, 0.13, 4, mat(i ? 0xffc9d6 : 0xf7a6c0), x + c * 0.05, 0.11, z + s * 0.05, s * 0.6, 0, -c * 0.6);
    }
    gem(g, 0.035, unlit(0xffd35a), x, 0.12, z);
  });
  const frog = group(g, -0.15, 0.06, 0.36, 0, 2.6, 0), green = mat(0x86b838);
  const belly = rock(frog, 0.09, green, 0, 0.06, 0, 1.2, 0.8, 1);
  for (const k of [1, -1]) {
    ball(frog, 0.033, green, 0.05, 0.13, k * 0.045, 6, 4);
    box(frog, 0.02, 0.025, 0.025, ink, 0.08, 0.135, k * 0.047);
    rock(frog, 0.05, green, -0.03, 0.03, k * 0.09, 1.4, 0.7, 0.8);
  }
  anim.push((t) => {
    belly.scale.y = 0.8 + Math.sin(t * 4) * 0.06;
    drops.forEach((d, i) => {
      const k = (t * 1.3 + i * 0.2) % 1;
      d.position.set(0.27 + (i % 3) * 0.05, 0.64 - k * 0.6, -0.46 + k * 0.03);
    });
    ripples.forEach((r, i) => {
      const k = (t * 0.4 + i * 0.5) % 1;
      r.scale.set(0.08 + k * 0.42, 0.05 + k * 0.26, 1);
      r.material.opacity = (1 - k) * 0.8;
    });
  });
}

// 35: butterflies (and the archdruid's robe and great antlers, worn)
function addButterflies({ scene, group, reg, anim }: Stage, { makeFly }: Things) {
  const g = reg(group(scene, 0, 0, 0), 35);
  const flies = [0xffb23a, 0x6ab8ff, 0xff8ab0, 0xfff0a0, 0xb48ae6, 0x6ab8ff, 0xffb23a].map((hex) => {
    const b = makeFly(g, hex);
    b.scale.setScalar(1.25);
    return b;
  });
  anim.push((t) => flies.forEach((b, i) => {
    const a = t * (0.35 + (i % 3) * 0.06) + i * 0.9;
    b.position.set(
      -1.7 + Math.cos(a) * (1.0 + (i % 3) * 0.45), 1.95 + Math.sin(t * 1.1 + i * 1.7) * 0.25 + (i % 3) * 0.2, -0.4 + Math.sin(a) * 0.8,
    );
    b.rotation.y = -a - PI / 2;
    b.rotation.z = 0.3;
    b.flap(0.5 + Math.sin(t * 11 + i) * 0.6);
  }));
}

// 40: a totem of the wild shapes
function addTotem({ scene, mat, group, box, cyl, cone, reg }: Stage, { ink }: Things) {
  const g = reg(group(scene, -3.0, 0, -2.35, 0, 0.3, 0), 40);
  const wood = mat(0x9a5a34), darkWood = mat(0x7a4228), red = mat(0xc04a34), teal = mat(0x3f9a92), white = mat(0xf0e6d0), ochre = mat(0xe0a03c);
  cyl(g, 0.46, 0.52, 0.14, 8, mat(0x8d8a92), 0, 0.07, 0);
  const eye = (y: number, x: number, s: number, m = white) => {
    for (const k of [1, -1]) {
      box(g, s, s, 0.05, m, k * x, y, 0.36);
      box(g, s * 0.5, s * 0.5, 0.05, ink, k * x, y, 0.375);
    }
  };
  // the bear
  box(g, 0.66, 0.78, 0.66, wood, 0, 0.53, 0);
  box(g, 0.34, 0.24, 0.2, ochre, 0, 0.42, 0.38);
  box(g, 0.14, 0.09, 0.05, ink, 0, 0.5, 0.5);
  eye(0.7, 0.18, 0.14);
  for (const k of [1, -1]) {
    box(g, 0.16, 0.16, 0.14, darkWood, k * 0.36, 0.86, 0.1);
    box(g, 0.05, 0.1, 0.04, white, k * 0.09, 0.27, 0.36);
  }
  box(g, 0.68, 0.06, 0.68, red, 0, 0.94, 0);
  // the eagle
  box(g, 0.6, 0.7, 0.6, darkWood, 0, 1.32, 0);
  eye(1.42, 0.15, 0.2, ochre);
  cone(g, 0.08, 0.2, 4, white, 0, 1.24, 0.36, PI - 0.5, 0, 0);
  for (const k of [1, -1]) {
    for (const i of [0, 1, 2]) {
      box(g, 0.62 - i * 0.13, 0.14, 0.08, i % 2 ? ochre : teal, k * (0.58 - i * 0.05), 1.5 - i * 0.16, 0, 0, 0, k * (0.28 - i * 0.05));
    }
  }
  box(g, 0.62, 0.06, 0.62, teal, 0, 1.69, 0);
  // the wolf
  box(g, 0.52, 0.5, 0.54, wood, 0, 1.97, 0);
  box(g, 0.22, 0.18, 0.34, white, 0, 1.88, 0.36);
  box(g, 0.1, 0.07, 0.05, ink, 0, 1.95, 0.54);
  for (const k of [1, -1]) {
    box(g, 0.11, 0.05, 0.05, ochre, k * 0.14, 2.06, 0.285, 0, 0, k * 0.4);
    cone(g, 0.11, 0.28, 4, red, k * 0.17, 2.34, 0, 0, PI / 4, 0);
  }
}

// 45: the circle is whole again: lintels that float
function addLintels({ scene, mat, group, box, halo, reg, anim }: Stage, { moss, rune, slab }: Things) {
  const g = reg(group(scene, 0, 0, 0), 45), lift: { q: Group; y: number }[] = [];
  [[0, 1], [1, 2], [4, 5]].forEach(([from, to], i) => {
    const [ax, az, ah] = STONES[from], [bx, bz, bh] = STONES[to], dx = bx - ax, dz = bz - az;
    const length = Math.hypot(dx, dz) + 0.55, y = Math.max(ah, bh) + 0.36;
    const q = group(g, (ax + bx) / 2, y, (az + bz) / 2, 0, Math.atan2(-dz, dx), 0);
    slab(q, length, 0.34, 0.56, mat(i % 2 ? 0x747588 : 0x6a6c80), 0.94, 0, 0, 0);
    box(q, length * 0.6, 0.06, 0.5, moss, 0.1, 0.18, 0);
    for (let k = -2; k <= 2; k++) box(q, 0.2, 0.05, 0.02, rune, k * length * 0.17, 0, 0.29, 0, 0, k % 2 ? 0.7 : -0.7).castShadow = false;
    for (const k of [1, -1]) halo(q, "130,255,110", 0.4, 0.9, k * (length / 2 - 0.3), -0.26, 0).scale.y = 0.4;
    lift.push({ q, y });
  });
  anim.push((t) => lift.forEach(({ q, y }, i) => { q.position.y = y + Math.sin(t * 0.9 + i * 1.4) * 0.045; }));
}

// ---------- the bear ----------

// What the druid turns into on a boss: the whole bear, and the parts that move.
function addBear({ scene, mat, unlit, group, box, cyl, cone, rock, path }: Stage, { bone, ink, antler, gold }: Things) {
  const beast = group(scene, -1.5, 0, 0.45, 0, -1.22, 0);
  const fur = mat(0x7d4e30), darkFur = mat(0x5f3a24), lightFur = mat(0xb98a5c), mark = unlit(0xc8ff8a);
  rock(beast, 0.62, fur, 0, 0.98, 0, 0.86, 1.15, 1.0);
  rock(beast, 0.55, fur, 0.02, 1.48, 0, 0.9, 0.85, 1.18, 0.5);
  rock(beast, 0.42, lightFur, 0.26, 1.02, 0, 0.75, 1.25, 0.95);
  rock(beast, 0.3, darkFur, -0.22, 1.72, 0, 1.0, 0.9, 1.5);
  for (const k of [1, -1]) {
    path(beast, [[0, 0.75, k * 0.34], [0.16, 0.42, k * 0.4], [0.04, 0.12, k * 0.4]], [0.4, 0.32], darkFur);
    box(beast, 0.46, 0.16, 0.34, darkFur, 0.14, 0.08, k * 0.4);
    for (const z of [-0.1, 0, 0.1]) cone(beast, 0.035, 0.13, 4, bone, 0.4, 0.06, k * 0.4 + z, 0, 0, -PI / 2); // claws, as bone
    for (const [x, y, side, turn] of [[0.08, 1.62, 0.6, 0.5], [0.2, 1.5, 0.585, -0.4], [0.02, 1.44, 0.62, 0.9]]) { // the marks on its flanks
      box(beast, 0.05, 0.22, 0.03, mark, x, y, k * side, 0, 0, turn);
    }
  }
  const paws = [1, -1].map((k) => {
    const a = group(beast, 0.06, 1.62, k * 0.48);
    path(a, [[0, 0, 0], [0.2, 0.12, k * 0.34], [0.36, 0.56, k * 0.42]], [0.32, 0.28], darkFur);
    box(a, 0.2, 0.26, 0.3, darkFur, 0.4, 0.7, k * 0.43);
    for (const z of [-0.1, 0, 0.1]) cone(a, 0.04, 0.2, 4, bone, 0.5, 0.86, k * 0.43 + z, 0, 0, -0.7);
    return a;
  });
  const head = group(beast, 0.24, 1.96, 0);
  box(head, 0.46, 0.4, 0.5, fur, 0, 0.06, 0);
  box(head, 0.32, 0.17, 0.27, lightFur, 0.34, 0.06, 0);
  box(head, 0.08, 0.09, 0.14, ink, 0.5, 0.12, 0);
  for (const k of [1, -1]) {
    cyl(head, 0.11, 0.11, 0.08, 7, darkFur, -0.06, 0.32, k * 0.2, 0, 0, PI / 2);
    box(head, 0.03, 0.07, 0.08, mark, 0.235, 0.14, k * 0.15);
    box(head, 0.06, 0.04, 0.12, darkFur, 0.23, 0.2, k * 0.15, k * 0.3, 0, 0);
    cone(head, 0.028, 0.1, 4, bone, 0.46, -0.06, k * 0.09, PI, 0, 0);
    antler(head, k, 1.15, gold);
    for (const o of head.children.slice(-4)) o.position.y += 0.26; // the antler's four bars, lifted
  }
  const jaw = group(head, 0.16, -0.06, 0);
  box(jaw, 0.34, 0.09, 0.24, lightFur, 0.17, -0.05, 0);
  box(jaw, 0.28, 0.02, 0.16, mat(0xc0405a), 0.16, 0.0, 0);
  for (const k of [1, -1]) cone(jaw, 0.025, 0.09, 4, bone, 0.3, 0.04, k * 0.08);
  box(head, 0.2, 0.04, 0.2, mat(0x5a1a20), 0.26, -0.04, 0);
  return { beast, head, jaw, paws };
}

// ---------- the druid ----------

function addDruid(stage: Stage, things: Things, restingStaff: Staff) {
  const { scene, mat, own, unlit, glowing, put, group, box, cyl, cone, rock, seg, path, halo, reg, anim, state, person, eyes } = stage;
  const { makeSparks, makeRing } = stage;
  const { leaf, leafLight, bone, gold, rope, ink, seed, gem, antler, makeStaff, makeFly } = things;
  // Their own, as the level changes their colours.
  const tunic = own(0x8a6a3c), sleeve = own(0xa88a58), trim = own(0x5c8a3e);
  const hair = mat(0x4a2a1c), skin = mat(0xa8714a), boot = mat(0x5a3a26), pelt = mat(0x6a442c), pelt2 = mat(0x8a5f3e);
  const me = person({
    tunic, sleeve: tunic, cuff: sleeve, skin, belt: boot, buckle: gold,
    head(p) {
      box(p, 0.33, 0.34, 0.32, skin, 0, 0.17, 0);
      eyes(p, ink);
      box(p, 0.07, 0.07, 0.07, skin, 0.19, 0.13, 0);
      for (const z of [0.12, -0.12]) box(p, 0.02, 0.03, 0.07, leafLight, 0.168, 0.1, z);
      box(p, 0.12, 0.42, 0.36, hair, -0.13, 0.16, 0);
      reg(box(p, 0.36, 0.1, 0.36, hair, -0.01, 0.36, 0), 1, 9); // bare-headed until the hood
      for (const k of [1, -1]) { // a braid and a gold bead
        path(p, [[0.06, 0.26, k * 0.18], [0.08, -0.02, k * 0.2], [0.12, -0.24, k * 0.17]], 0.065, hair);
        box(p, 0.075, 0.035, 0.075, gold, 0.12, -0.2, k * 0.17);
      }
      const hood = reg(group(p, 0, 0, 0), 10);
      box(hood, 0.4, 0.12, 0.41, trim, -0.02, 0.38, 0);
      box(hood, 0.12, 0.46, 0.41, trim, -0.17, 0.18, 0);
      for (const k of [1, -1]) box(hood, 0.24, 0.3, 0.04, trim, -0.08, 0.24, k * 0.195);
      cone(hood, 0.12, 0.2, 4, trim, -0.2, 0.46, 0, 0, 0, 0.7);
      const antlers = reg(group(p, -0.02, 0.42, 0), 10, 34);
      for (const k of [1, -1]) antler(antlers, k, 0.85, bone);
      const great = reg(group(p, -0.02, 0.42, 0), 35);
      for (const k of [1, -1]) {
        antler(great, k, 1.3, gold);
        gem(great, 0.05, mat(0xf2789a), 0.02, 0.62, k * 0.36);
        gem(great, 0.045, mat(0xffc9d6), 0.16, 0.44, k * 0.27);
      }
      for (const i of [0, 1, 2, 3, 4]) gem(great, 0.05, mat(BLOOMS[i]), 0.17, 0.0, (i - 2) * 0.085);
    },
    torso(p, h, seated) {
      seg(p, [0.2, h * 0.95, 0.2], [0.21, 0.12, -0.2], 0.05, rope);
      gem(p, 0.05, seed, 0.22, h * 0.56, 0.0);
      const vest = reg(group(p, 0, 0, 0), 10);
      box(vest, 0.44, 0.1, 0.6, trim, -0.01, h * 0.99, 0);
      for (let r = 0; r < 2; r++) {
        for (let i = -2; i <= 2; i++) {
          gem(vest, 0.1, (r + i) % 2 ? leafLight : leaf, 0.17, h * 0.92 - r * 0.12, i * 0.12 + (r ? 0.05 : 0)).scale.set(0.4, 1.2, 0.8);
        }
      }
      for (const k of [1, -1]) {
        for (const i of [0, 1, 2]) gem(vest, 0.12, i % 2 ? leafLight : leaf, 0.1 - i * 0.12, h * 0.93, k * 0.33).scale.set(0.8, 1.1, 0.5);
      }
      const cloak = reg(group(p, 0, 0, 0), 20), length = seated ? 0.92 : 1.25;
      box(cloak, 0.1, length, 0.62, pelt, -0.26, h - length / 2, 0, 0, 0, -0.05);
      for (const k of [1, -1]) rock(cloak, 0.18, pelt2, -0.08, h * 1.0, k * 0.3, 1.3, 0.75, 0.9, k);
      for (let i = -2; i <= 2; i++) cone(cloak, 0.08, 0.2, 4, pelt2, -0.27, h - length - 0.04, i * 0.13, PI, 0, 0);
      rock(cloak, 0.2, pelt, -0.26, h * 1.02, 0, 0.8, 0.7, 1.5);
      const robe = reg(group(p, 0, 0, 0), 35);
      box(robe, 0.02, h * 0.5, 0.09, gold, 0.2, h * 0.32, 0.1);
      box(robe, 0.02, h * 0.5, 0.09, gold, 0.2, h * 0.32, -0.1);
    },
    seatedLegs(p) {
      box(p, 0.62, 0.18, 0.5, tunic, 0.22, 0.46, 0);
      box(p, 0.2, 0.3, 0.5, tunic, 0.49, 0.31, 0, 0, 0, 0.1);
      box(p, 0.21, 0.05, 0.52, trim, 0.51, 0.17, 0);
      for (const z of [0.13, -0.13]) {
        box(p, 0.13, 0.2, 0.13, skin, 0.54, 0.14, z);
        box(p, 0.28, 0.09, 0.15, boot, 0.62, 0.05, z);
      }
    },
    standingLegs(p) {
      cyl(p, 0.26, 0.34, 0.6, 8, tunic, 0, 0.6, 0);
      cyl(p, 0.345, 0.355, 0.06, 8, trim, 0, 0.32, 0);
      for (const z of [0.12, -0.12]) {
        box(p, 0.14, 0.26, 0.14, skin, 0, 0.2, z);
        box(p, 0.28, 0.1, 0.16, boot, 0.05, 0.05, z);
      }
    },
  });

  // resting: grinding herbs; day complete: a seed opens in the raised hand
  const bowl = group(me.fwd, 0.62, 0.42, 0);
  cyl(bowl, 0.15, 0.09, 0.13, 9, mat(0x9a948c), 0, 0.03, 0);
  cyl(bowl, 0.12, 0.12, 0.02, 9, leafLight, 0, 0.09, 0);
  const pestle = group(bowl, 0, 0.08, 0);
  seg(pestle, [0, 0, 0], [-0.05, 0.26, 0.03], 0.045, bone);
  const flower = group(me.raised, 0.69, 0.5, 0.2);
  seg(flower, [0, 0, 0], [0.02, 0.26, 0], 0.025, leaf);
  for (const a of [0.6, -0.7]) cone(flower, 0.045, 0.17, 4, leafLight, a * 0.1, 0.13, 0, 0, 0, -a * 1.7);
  const bud = group(flower, 0.02, 0.28, 0, 0.5, 0.3, 0);
  for (let i = 0; i < 7; i++) {
    const petal = group(bud, 0, 0, 0, 0, i * 0.9, 0);
    cone(petal, 0.075, 0.24, 4, mat(i % 2 ? 0xff9ac0 : 0xf2789a, { emissive: 0x7a2040 }), 0.12, 0.06, 0, 0, 0, -1.05);
  }
  gem(bud, 0.07, unlit(0xffe27a), 0, 0.06, 0);
  const bloomGlow = halo(flower, "255,200,150", 0.4, 0.9, 0.02, 0.32, 0);
  const cheerers = [0xffb23a, 0x6ab8ff, 0xfff0a0, 0xff8ab0, 0xb48ae6].map((hex) => makeFly(flower, hex));

  // boss: the druid becomes a bear, and roars
  me.arm(me.sChest, -0.31, [[0, 0.54, -0.31], [0.1, 0.26, -0.38], [0.2, 0.0, -0.36]], [0.22, -0.06, -0.36]);
  me.arm(me.sChest, 0.31, [[0, 0.54, 0.31], [0.08, 0.28, 0.46], [0.24, 0.24, 0.58]], [0.28, 0.25, 0.61]);
  makeStaff(me.sChest, 0.3, -0.86, 0.64);
  const { beast, head: bearHead, jaw, paws } = addBear(stage, things);
  const sparks = makeSparks(0xc8ff8a, 48, 0.11), goldSparks = makeSparks(0xffd76a, 24, 0.1), ring = makeRing(0xc8ff8a);
  const flash = halo(scene, "225,255,190", 0.95, 1, -1.1, 1.1, 0.6);
  const roars = [0, 1, 2].map(() => put(scene, new Mesh(new TorusGeometry(1, 0.022, 5, 26), glowing(0xfff0b0)), 0, 0, 0));
  const whirl = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => {
    const o = gem(scene, 0.075, unlit([0xa8e060, 0xffd35a, 0xf2789a][i % 3]), 0, 0, 0);
    o.scale.set(1, 0.35, 0.7);
    return o;
  });
  const MOUTH = new Vector3(-1.12, 2.12, 1.35), ROAR = new Vector3(0.5, 0.12, 0.8).normalize(), FORWARD = new Vector3(0, 0, 1);

  anim.push((t) => {
    const { pose, poseT: u } = state;
    me.head.rotation.z = pose === "rest" ? -0.18 : 0.14;
    me.head.rotation.y = pose === "rest" && Math.sin(t * 0.3) > 0.9 ? -0.4 : 0;
    pestle.rotation.set(Math.cos(t * 3) * 0.28, 0, Math.sin(t * 3) * 0.28);
    restingStaff.glow.material.opacity = 0.7 + Math.sin(t * 1.3) * 0.25;
    if (pose === "cheer") {
      const k = Math.min(1, u / 0.35), s = k * (1 + Math.sin(k * PI) * 0.35);
      me.raised.rotation.z = 0.05 + Math.sin(u * 8) * 0.07;
      flower.scale.setScalar(0.25 + s * 0.95);
      bud.rotation.y = u * 1.4;
      bloomGlow.scale.setScalar(0.9 + Math.sin(u * 8) * 0.15);
      cheerers.forEach((b, i) => {
        const a = u * 2.4 + i * 1.26, r = 0.3 + Math.min(0.22, u * 0.3);
        b.position.set(Math.cos(a) * r, 0.34 + Math.sin(u * 3 + i) * 0.16, Math.sin(a) * r);
        b.rotation.y = -a - PI / 2;
        b.rotation.z = 0.3;
        b.flap(0.5 + Math.sin(u * 16 + i) * 0.7);
      });
    }
    if (pose === "victory") {
      // leaves whirl up, and where the druid stood there is a bear
      const g = Math.min(1, Math.max(0, (u - 0.12) / 0.3)), roar = Math.max(0, Math.min(1, (u - 0.4) / 0.2)) * (0.75 + Math.sin(u * 5) * 0.25);
      me.standing.visible = u < 0.16;
      beast.visible = u >= 0.16;
      beast.scale.setScalar((0.55 + 0.45 * g + Math.sin(g * PI) * 0.12) * 1.04);
      beast.position.y = g < 1 ? Math.sin(g * PI) * 0.12 : 0;
      jaw.rotation.z = -0.15 - roar * 0.6;
      bearHead.rotation.z = 0.1 + roar * 0.18;
      bearHead.rotation.y = Math.sin(u * 2.2) * 0.18;
      paws.forEach((a, i) => {
        a.rotation.z = (1 - g) * -1.6 + Math.sin(u * 6 + i * 1.5) * 0.1;
        a.rotation.x = (i ? 1 : -1) * Math.sin(u * 3) * 0.06;
      });
      flash.material.opacity = Math.max(0, 1 - Math.abs(u - 0.16) / 0.32);
      flash.scale.setScalar(3 + u * 2);
      whirl.forEach((o, i) => {
        const a = u * 4 + i * 0.524, k = (u * 0.55 + i / 12) % 1, r = 0.85 + Math.sin(i * 2.1) * 0.25 + k * 0.25;
        o.position.set(-1.2 + Math.cos(a) * r, k * 2.6, 0.4 + Math.sin(a) * r * 0.8);
        o.rotation.set(a, a * 1.3, 0);
        o.scale.setScalar(Math.sin(k * PI) * 1.2 + 0.01);
      });
      roars.forEach((o, i) => {
        const k = (u * 1.1 + i / 3) % 1;
        o.visible = u > 0.45;
        o.position.copy(MOUTH).addScaledVector(ROAR, k * 1.5);
        o.quaternion.setFromUnitVectors(FORWARD, ROAR);
        o.scale.setScalar(0.12 + k * 0.62);
        o.material.opacity = (1 - k) * 0.55;
      });
      sparks.at([-1.2, 1.2, 0.4], 0.8, 0.9, (o) => (u + o) % 1.4);
      goldSparks.at([0, 0.8, 0], 1, 1.5, (o) => (u + o) % 1.4);
      sparks.mat.opacity = goldSparks.mat.opacity = 0.95;
      ring.at((u % 1.2) / 1.2);
    }
    me.body.position.y = pose === "stand" ? Math.min(0, -0.2 + u * 0.8) : 0; // getting up
  });

  return {
    dress(level: number) {
      const archdruid = level >= 35;
      tunic.color.set(archdruid ? 0x3f7a4a : 0x8a6a3c);
      sleeve.color.set(archdruid ? 0xe6cf8a : 0xa88a58);
      trim.color.set(archdruid ? 0xe0b04a : 0x5c8a3e);
      trim.metalness = archdruid ? 0.35 : 0;
      trim.roughness = archdruid ? 0.45 : 0.9;
    },
    onPose(pose: Pose) {
      const sits = pose === "rest" || pose === "cheer", won = pose === "victory";
      me.seated.visible = restingStaff.visible = sits;
      me.standing.visible = !sits;
      me.fwd.visible = pose === "rest";
      me.cheer.visible = pose === "cheer";
      beast.visible = sparks.pts.visible = goldSparks.pts.visible = ring.o.visible = flash.visible = won;
      for (const o of [...roars, ...whirl]) o.visible = won;
    },
  };
}
