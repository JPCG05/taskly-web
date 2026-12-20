// The monk's scene: a mountain temple's courtyard under a blue night, tea by an orange fire and a staff close by.
// Ported from its three r149 prototype as it was (the "Monk, the mountain temple" boards of the campfire canvas) onto
// the shared stage (stage.ts). Every level's things are built once, in the prototype's order: the seeded randoms follow it.
import {
  AmbientLight, BoxGeometry, CanvasTexture, CatmullRomCurve3, DodecahedronGeometry, InstancedMesh, Matrix4, CircleGeometry, ConeGeometry, CylinderGeometry, DirectionalLight,
  DoubleSide, Fog, type Group, HemisphereLight, Mesh, NormalBlending, Object3D, OctahedronGeometry, PlaneGeometry, PointLight,
  RepeatWrapping, RingGeometry, SphereGeometry, SRGBColorSpace, Vector3, type MeshStandardMaterial,
} from "three";
import { LIGHT } from "./campKit";
import type { ClassScene, Pose } from "./classScene";
import { type At, createStage, finish, type Item, type Solid, type Stage } from "./stage";

const PI = Math.PI;
const WARM = "255,190,110"; // the glow of a paper lantern
const STONE = [0x5e646e, 0x6c727c, 0x545a64, 0x777c84];

type Bo = Group; // the staff, along its y
type Things = ReturnType<typeof createThings>;

export function buildMonkScene(): ClassScene {
  const stage = createStage();
  const { scene, sky } = stage;
  scene.fog = new Fog(0x22324a, 12, 46);
  sky(
    [[-0.1, 0x4f6c8a], [0.03, 0x435f80], [0.1, 0x31486c], [0.2, 0x223352], [0.45, 0x16223e], [1, 0x0e1630]],
    [-12.5, 8.6, -45, 3.1], 0xfff1d2, "255,225,170",
  );
  const things = createThings(stage);
  const lights = addLights(stage);
  addCourtyard(stage, things);
  addHall(stage, things);
  const lit = addStoneLanterns(stage);
  addPine(stage);
  addFire(stage, things);
  addSeat(stage, things);
  const restingBo = things.makeBo(scene, -2.3, 0, -0.25, 0.08, 0, -0.2);

  addLanterns(stage, things);
  addDummy(stage, things);
  addBell(stage, things);
  addPond(stage, things);
  addPanda(stage);
  addBlossom(stage);
  addCenser(stage, things);
  addCranes(stage);
  addWaterfall(stage);
  addDragon(stage, things);

  return finish(stage, addMonk(stage, things, restingBo, { ...lights, lit }));
}

// What the courtyard, the levels and the monk share: the seeded randoms, materials and the staff.
function createThings({ mat, steel, unlit, put, solid, group, cyl, seeded, reg }: Stage) {
  const rnd = seeded(23); // the paving, the grass and the bamboo
  const pick = (from: readonly number[]) => from[Math.floor(rnd() * from.length)];
  const wood = mat(0x5a3a26), wood2 = mat(0x3e2a1e), ink = mat(0x15110e), lacquer = mat(0x9a2c22), lacquer2 = mat(0x7a2219);
  const tile = mat(0x2c3446), tile2 = mat(0x3a4458), bronze = steel(0x9a7238), gold = steel(0xd8a640), paper = unlit(0xffd9a0);
  const moss = mat(0x4e6a44), straw = mat(0xb89a5c);
  const gem = (p: Object3D, r: number, m: Solid, x?: number, y?: number, z?: number) =>
    put(p, solid(new OctahedronGeometry(r, 0), m), x, y, z);
  // centred: turns about its middle, for spinning
  const makeBo = (p: Object3D, x?: number, y?: number, z?: number, rx?: number, ry?: number, rz?: number, centred = false): Bo => {
    const g = group(p, x, y, z, rx, ry, rz), o = centred ? -0.95 : 0;
    cyl(g, 0.035, 0.035, 1.9, 6, wood, 0, o + 0.95, 0);
    for (const at of [0.04, 1.86]) cyl(g, 0.042, 0.042, 0.08, 6, bronze, 0, o + at, 0);
    reg(cyl(g, 0.04, 0.04, 0.16, 6, mat(0xa83224), 0, o + 0.95, 0), 35); // the master's red band
    return g;
  };
  return { rnd, pick, wood, wood2, ink, lacquer, lacquer2, tile, tile2, bronze, gold, paper, moss, straw, gem, makeBo };
}

// ---------- lights: a blue mountain night, an orange fire ----------

// Returns the paper lanterns' light and the stone lanterns', which come with level 5.
function addLights({ scene, put }: Stage) {
  scene.add(new HemisphereLight(0x8aa4d8, 0x2a3030, 0.66 * LIGHT));
  scene.add(new AmbientLight(0x3a4a68, 0.4 * LIGHT));
  put(scene, new DirectionalLight(0xa8c0ff, 0.75 * LIGHT), -9, 11, -10);
  put(scene, new DirectionalLight(0xe8d6c4, 0.5 * LIGHT), 2, 4, 12);
  const lanternLight = put(scene, new PointLight(0xffb066, 0, 11, 1.7), 1.0, 2.2, -5.4);
  const stoneLight = put(scene, new PointLight(0xffb066, 0, 7, 1.7), -0.9, 1.2, -3.8);
  return { lanternLight, stoneLight };
}

// ---------- the mountains and the courtyard ----------

function addCourtyard({ scene, mat, unlit, put, solid, cone, rock, many, halo, anim }: Stage, { rnd, pick }: Things) {
  put(scene, solid(new CircleGeometry(60, 40), mat(0x3a4048)), 0, 0, 0, -PI / 2).castShadow = false;
  // peaks far off, snow on the tall ones
  const far = unlit(0x34486a, { fog: false }), nearer = unlit(0x2a3a58, { fog: false }), snow = unlit(0x8296b6, { fog: false });
  // x, height, radius, z, colour
  for (const [x, height, radius, z, look] of [
    [-24, 15, 8, -46, far], [-9, 21, 6.5, -48, far], [7, 15, 6, -46, far], [21, 19, 7.5, -47, far], [-15, 9, 6, -33, nearer],
    [14, 10, 5.5, -33, nearer], [0, 7, 6, -31, nearer],
  ] as const) {
    cone(scene, radius, height, 5, look, x, height / 2 - 0.6, z, 0, x * 0.1, 0).castShadow = false;
    if (look === far && height > 14) {
      cone(scene, radius * 0.26, height * 0.26, 5, snow, x, height - 0.6 - height * 0.13 + 0.02, z + 0.05, 0, x * 0.1, 0).castShadow = false;
    }
  }
  // the crag on the right; at 45 a waterfall comes down it
  const crag = [mat(0x4a5262), mat(0x555e6e), mat(0x434a58)];
  // x, y, z, radius, scale x, y, z
  [
    [6.6, 1.6, -9.8, 2.1, 1.0, 1.6, 0.9], [5.9, 3.6, -10.3, 1.6, 1.0, 1.5, 0.8], [7.6, 3.0, -9.0, 1.5, 1.0, 1.9, 1.0],
    [6.3, 5.2, -10.6, 1.2, 1.1, 1.3, 0.9], [5.2, 0.5, -8.9, 1.2, 1.3, 0.8, 1.0], [4.95, 2.3, -9.6, 1.4, 0.9, 1.9, 0.8],
  ].forEach(([x, y, z, r, sx, sy, sz], i) => rock(scene, r, crag[i % 3], x, y, z, sx, sy, sz, i * 1.3));
  // paving: a path to the temple steps, flagstones round the fire
  const flags: Item[] = [];
  for (let i = 0; i < 11; i++) {
    flags.push({
      p: [1.0 + (rnd() - 0.5) * 0.06, 0.012, -1.0 - i * 0.44], s: [0.9, 0.03, 0.4], r: [0, (rnd() - 0.5) * 0.05, 0],
      c: pick([0x5e626c, 0x666a74, 0x585c66]),
    });
  }
  for (let i = 0; i < 34; i++) {
    const a = rnd() * PI * 2, r = 1.3 + Math.sqrt(rnd()) * 1.4;
    flags.push({
      p: [Math.cos(a) * r * 1.2, 0.006 + rnd() * 0.012, Math.sin(a) * r * 0.9], s: [0.45 + rnd() * 0.3, 0.03, 0.4 + rnd() * 0.25],
      r: [0, rnd() * 3, 0], c: pick([0x4f545e, 0x585d68, 0x4a4e58]),
    });
  }
  many(scene, new BoxGeometry(1, 1, 1), flags);
  // tufts of grass at the edges
  const grass: Item[] = [];
  for (let i = 0; i < 240; i++) {
    const a = rnd() * PI * 2, r = 2.6 + Math.sqrt(rnd()) * 6, x = Math.cos(a) * r, z = Math.sin(a) * r * 0.8 - 0.6;
    if (z > 2.8 || z < -6.0 || (Math.abs(x - 1) < 0.6 && z < -0.8)) continue;
    grass.push({
      p: [x, 0.07, z], s: [0.03 + rnd() * 0.025, 0.13 + rnd() * 0.18, 0.03],
      r: [(rnd() - 0.5) * 0.8, rnd() * 3, (rnd() - 0.5) * 0.8], c: pick([0x4e6a4a, 0x5a7650, 0x465e44, 0x667a52]),
    });
  }
  many(scene, new ConeGeometry(1, 1, 4), grass);
  // bamboo on the left
  const canes: Item[] = [], leaves: Item[] = [];
  for (let i = 0; i < 20; i++) {
    const x = -8.4 + rnd() * 3.0, z = -4.6 - rnd() * 3.2, h = 3.2 + rnd() * 2.6, lean = (rnd() - 0.5) * 0.08;
    for (let k = 0; k < h / 0.55; k++) {
      const y = 0.28 + k * 0.55;
      canes.push({ p: [x + lean * y, y, z], s: [0.055, 0.52, 0.055], r: [0, 0, -lean], c: pick([0x5f8a4a, 0x6f9a52, 0x557a44]) });
      canes.push({ p: [x + lean * (y + 0.27), y + 0.27, z], s: [0.07, 0.03, 0.07], c: 0x86a868 }); // the joint
    }
    for (let k = 0; k < 7; k++) {
      const y = h * (0.45 + rnd() * 0.55), a = rnd() * PI * 2;
      leaves.push({
        p: [x + lean * y + Math.cos(a) * 0.25, y, z + Math.sin(a) * 0.25], s: [0.06, 0.42, 0.02], r: [PI / 2 - 0.4, a, 0.5],
        c: pick([0x4c7a40, 0x5e8c48, 0x3f6a38]),
      });
    }
  }
  many(scene, new CylinderGeometry(1, 1, 1, 6), canes).castShadow = true;
  many(scene, new ConeGeometry(1, 1, 3), leaves);
  // x, y, z, size
  [[-4, 0.35, -2.2, 9], [3.4, 0.35, -2.6, 9], [0, 0.6, -6.5, 16], [-9, 0.9, -8, 14], [9, 0.9, -8, 14]].forEach(([x, y, z, size], i) => {
    const mist = halo(scene, "150,170,210", 0.2, size, x, y, z);
    mist.scale.y = 1.3;
    mist.material.blending = NormalBlending;
    anim.push((t) => { mist.position.x = x + Math.sin(t * 0.12 + i * 2) * 0.9; });
  });
}

// ---------- the temple hall ----------

function addHall({ scene, mat, put, solid, group, box, cyl, cone, ball }: Stage, things: Things) {
  const { wood2, lacquer, lacquer2, tile, tile2, gold } = things;
  const hall = group(scene, 1.0, 0, -7.0), stone = mat(0x6a6e78), stone2 = mat(0x5a5e68);
  hall.scale.setScalar(0.85);
  box(hall, 6.0, 0.4, 2.4, stone, 0, 0.2, 0);
  box(hall, 2.0, 0.13, 0.5, stone2, 0, 0.065, 1.42);
  box(hall, 2.0, 0.13, 0.32, stone, 0, 0.2, 1.3);
  box(hall, 5.2, 2.3, 0.14, wood2, 0, 1.55, -0.55);
  for (const x of [-2.4, -1.2, 0, 1.2, 2.4]) {
    cyl(hall, 0.12, 0.13, 2.3, 8, lacquer, x, 1.55, 0.8);
    cyl(hall, 0.17, 0.17, 0.1, 8, stone2, x, 0.45, 0.8);
  }
  const screen = mat(0xf2dcaa, { emissive: 0x7a5426 }); // paper screens, lit from inside
  for (const x of [-1.8, -0.6, 0.6, 1.8]) {
    box(hall, 0.98, 1.55, 0.04, screen, x, 1.3, -0.47);
    for (let k = 1; k < 4; k++) box(hall, 0.98, 0.025, 0.05, wood2, x, 0.6 + k * 0.38, -0.46);
    box(hall, 0.025, 1.55, 0.05, wood2, x, 1.3, -0.46);
  }
  box(hall, 5.4, 0.22, 0.22, lacquer2, 0, 2.72, 0.8);
  box(hall, 5.4, 0.16, 1.5, wood2, 0, 2.86, 0.1);
  // a hip roof with its corners turned up, and a little roof on top
  const roof = (y: number, hw: number, hd: number, h: number, s: number) => {
    put(hall, solid(new ConeGeometry(1, h, 4), tile), 0, y + h / 2, 0.1, 0, PI / 4, 0).scale.set(hw / 0.707, 1, hd / 0.707);
    box(hall, hw * 2 + 0.1, 0.12, 0.14, tile2, 0, y + 0.04, 0.1 + hd);
    box(hall, hw * 2 + 0.1, 0.12, 0.14, tile2, 0, y + 0.04, 0.1 - hd);
    for (const i of [1, -1]) {
      for (const k of [1, -1]) cone(hall, 0.09 * s, 0.6 * s, 4, tile2, i * (hw + 0.12), y + 0.16, 0.1 + k * (hd + 0.1), k * 0.9, 0, -i * 0.9);
    }
  };
  roof(2.94, 3.3, 1.75, 1.25, 1);
  box(hall, 1.4, 0.5, 1.0, wood2, 0, 4.35, 0.1);
  roof(4.55, 1.2, 0.85, 0.7, 0.7);
  cyl(hall, 0.04, 0.05, 0.6, 6, gold, 0, 5.4, 0.1);
  ball(hall, 0.08, gold, 0, 5.72, 0.1);
}

// Stone lanterns either side of the path, lit from level 5: returns their windows' material.
function addStoneLanterns({ scene, mat, own, group, box, cyl, cone, ball }: Stage) {
  const lit = own(0x3a3226, { emissive: 0x000000 });
  for (const [x, z] of [[-0.85, -4.3], [2.85, -4.3]]) {
    const g = group(scene, x, 0, z), m = mat(0x707580);
    box(g, 0.44, 0.12, 0.44, m, 0, 0.06, 0);
    cyl(g, 0.09, 0.11, 0.62, 6, m, 0, 0.43, 0);
    box(g, 0.36, 0.08, 0.36, m, 0, 0.78, 0);
    box(g, 0.3, 0.28, 0.3, m, 0, 0.96, 0);
    box(g, 0.32, 0.17, 0.2, lit, 0, 0.96, 0);
    box(g, 0.2, 0.17, 0.32, lit, 0, 0.96, 0);
    cone(g, 0.36, 0.26, 4, m, 0, 1.23, 0, 0, PI / 4, 0);
    ball(g, 0.06, m, 0, 1.4, 0);
  }
  return lit;
}

// ---------- a pine on the left ----------

function addPine({ scene, mat, group, rock, seg, path }: Stage) {
  const trunk = mat(0x4a3a30), needles = [mat(0x2f4a3c), mat(0x3a5644), mat(0x29423a)], g = group(scene, -4.1, 0, -6.6);
  path(g, [[0, 0, 0], [0.25, 1.1, 0], [-0.1, 2.2, 0.1], [0.35, 3.2, 0.1], [0.1, 4.0, 0.1]], [0.32, 0.26, 0.2, 0.14], trunk);
  // from, to: each bough
  [[0.25, 1.1, 0, 1.3, 2.1, 0.8], [-0.1, 2.2, 0.1, -1.2, 2.6, 0.3], [0.35, 3.2, 0.1, 1.2, 3.3, 0.5], [0.1, 4.0, 0.1, -0.5, 4.3, 0.2]]
    .forEach(([ax, ay, az, bx, by, bz], i) => {
      seg(g, [ax, ay, az], [bx, by, bz], 0.1, trunk);
      rock(g, 0.55 - i * 0.05, needles[i % 3], bx, by + 0.12, bz, 1.7, 0.42, 1.2, i);
      rock(g, 0.4, needles[(i + 1) % 3], bx + (bx > 0 ? 0.45 : -0.45), by + 0.05, bz + 0.1, 1.5, 0.4, 1.1, i * 2);
    });
  rock(g, 0.5, needles[0], 0.1, 4.35, 0.1, 1.6, 0.5, 1.3);
}

// ---------- the fire, in a ring of river stones ----------

function addFire({ scene, mat, cyl, rock, makeFire }: Stage, { wood2 }: Things) {
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * PI * 2 + 0.2;
    const stone = rock(scene, 0.15 + (i % 3) * 0.02, mat(i % 2 ? 0x6a7078 : 0x7c8088), Math.cos(a) * 0.78, 0.07, Math.sin(a) * 0.78, 1.15, 0.6, 0.95);
    stone.rotation.set(i, i * 2, 0);
  }
  for (const [ry, rz] of [[0.8, 1.3], [-0.96, -1.3], [0.1, 0.3]]) cyl(scene, 0.05, 0.05, 0.95, 6, wood2, 0, 0.12, 0, PI / 2, ry, rz);
  makeFire({
    y: 0.08, light: 0xffa050, power: 3.3, pool: "255,150,70", poolSize: 6.6, poolAlpha: 0.4, coal: 0xff7a2a,
    flames: [0xd4501c, 0xf08a2a, 0xfff0c4, 0xe0661e, 0xf6a640], ember: 0xffc070,
  });
}

// ---------- seat, tea and hat ----------

function addSeat({ scene, mat, group, box, cyl, cone, ball, rock, seg, torus }: Stage, { wood, wood2, straw }: Things) {
  const seat = group(scene, -1.62, 0, 0.05, 0, -0.18, 0); // a cushion on a flat stone
  rock(seat, 0.52, mat(0x6a6e78), 0, 0.1, 0, 1.0, 0.4, 1.0, 0.4);
  cyl(seat, 0.4, 0.42, 0.12, 12, mat(0x3a3a5a), 0.02, 0.36, 0);
  torus(seat, 0.4, 0.025, 4, 16, mat(0x2a2a44), 0.02, 0.36, 0, PI / 2);
  const tray = group(scene, -2.4, 0, 0.95, 0, 0.5, 0), pot = mat(0x6a4a3a);
  box(tray, 0.56, 0.04, 0.36, wood, 0, 0.02, 0);
  ball(tray, 0.11, pot, -0.1, 0.13, 0, 10, 8).scale.y = 0.85;
  cyl(tray, 0.04, 0.05, 0.04, 6, pot, -0.1, 0.23, 0);
  seg(tray, [0.0, 0.12, 0], [0.09, 0.2, 0], 0.03, pot);
  torus(tray, 0.06, 0.012, 4, 10, wood2, -0.1, 0.25, 0);
  [0.12, 0.2].forEach((x, i) => cyl(tray, 0.045, 0.035, 0.06, 8, mat(0xd8d0c0), x, 0.07, i ? 0.1 : -0.06));
  const hat = group(scene, -2.55, 0.06, -0.55, 0.25, 0.4, 0.15);
  cone(hat, 0.42, 0.2, 10, straw, 0, 0.1, 0);
  ball(hat, 0.04, wood2, 0, 0.21, 0);
}

// ---------- levels 5 to 50 ----------

// 5: paper lanterns under the eaves, and the stone lanterns lit
function addLanterns({ scene, put, group, cyl, seg, halo, reg, anim }: Stage, { ink, lacquer, paper }: Things) {
  const all = reg(group(scene, 0, 0, 0), 5);
  [-2.4, -1.2, 0, 1.2, 2.4].forEach((x, i) => {
    const g = group(all, 1.0 + x * 0.85, 2.2, -6.3);
    seg(g, [0, 0, 0], [0, -0.22, 0], 0.012, ink);
    const lamp = group(g, 0, -0.42, 0);
    put(lamp, new Mesh(new SphereGeometry(0.17, 10, 8), paper), 0, 0, 0).scale.y = 1.25;
    cyl(lamp, 0.09, 0.09, 0.05, 8, ink, 0, 0.21, 0);
    cyl(lamp, 0.09, 0.09, 0.05, 8, ink, 0, -0.21, 0);
    seg(lamp, [0, -0.24, 0], [0, -0.4, 0], 0.02, lacquer);
    halo(lamp, WARM, 0.55, 1.1, 0, 0, 0.1);
    anim.push((t) => {
      g.rotation.z = Math.sin(t * 0.8 + i * 1.4) * 0.05;
      g.rotation.x = Math.sin(t * 0.6 + i) * 0.04;
    });
  });
  for (const [x, z] of [[-0.85, -4.3], [2.85, -4.3]]) halo(all, WARM, 0.55, 1.0, x, 0.96, z + 0.1);
}

// 10: a wooden training dummy (and prayer beads, worn)
function addDummy({ scene, group, box, cyl, seg, path, reg, anim }: Stage, { wood, wood2 }: Things) {
  const g = reg(group(scene, 3.2, 0, -0.75, 0, 2.6, 0), 10);
  box(g, 0.9, 0.1, 0.16, wood2, 0, 0.05, 0);
  box(g, 0.16, 0.1, 0.7, wood2, 0, 0.05, 0);
  const post = group(g, 0, 0, 0);
  cyl(post, 0.15, 0.15, 1.55, 10, wood, 0, 0.85, 0);
  cyl(post, 0.155, 0.155, 0.04, 10, wood2, 0, 1.55, 0);
  cyl(post, 0.155, 0.155, 0.04, 10, wood2, 0, 0.4, 0);
  // its arms: height, then across at the post and at the tip
  for (const [y, from, to] of [[1.25, 0.25, 0.25], [1.25, -0.25, -0.25], [1.0, 0, 0]]) seg(post, [0.1, y, from * 0.4], [0.5, y - 0.05, to], 0.06, wood2);
  path(post, [[0.1, 0.55, 0], [0.4, 0.35, 0], [0.45, 0.1, 0]], 0.07, wood2);
  anim.push((t) => { // now and then a blow lands
    const k = Math.max(0, Math.sin(t * 0.9) - 0.85) * 6;
    post.rotation.z = Math.sin(t * 22) * 0.03 * k;
  });
}

// 15: the temple bell
function addBell({ scene, mat, put, solid, group, box, cyl, ball, seg, reg, anim }: Stage, things: Things) {
  const { wood, ink, lacquer, lacquer2, tile, bronze } = things;
  const g = reg(group(scene, -3.15, 0, -2.4, 0, 0.45, 0), 15);
  for (const k of [1, -1]) {
    cyl(g, 0.07, 0.08, 1.9, 6, lacquer, 0, 0.95, k * 0.55);
    box(g, 0.2, 0.1, 0.2, mat(0x5e626c), 0, 0.05, k * 0.55);
  }
  box(g, 0.14, 0.14, 1.4, lacquer2, 0, 1.9, 0);
  put(g, solid(new ConeGeometry(1, 0.35, 4), tile), 0, 2.15, 0, 0, PI / 4, 0).scale.set(0.42, 1, 1.15);
  const bell = group(g, 0, 1.83, 0);
  cyl(bell, 0.17, 0.27, 0.62, 10, bronze, 0, -0.36, 0);
  cyl(bell, 0.28, 0.28, 0.05, 10, bronze, 0, -0.66, 0);
  cyl(bell, 0.18, 0.18, 0.04, 10, bronze, 0, -0.15, 0);
  seg(bell, [0, 0, 0], [0, -0.06, 0], 0.05, ink);
  for (let i = 0; i < 6; i++) ball(bell, 0.025, bronze, Math.cos(i) * 0.2, -0.32, Math.sin(i) * 0.2, 4, 3);
  const log = group(g, -0.75, 1.5, 0); // the striker, hung on two ropes
  seg(log, [0, 0.3, -0.2], [0, 0, 0], 0.015, ink);
  seg(log, [0, 0.3, 0.2], [0, 0, 0], 0.015, ink);
  cyl(log, 0.07, 0.07, 0.6, 8, wood, 0.3, -0.02, 0, 0, 0, PI / 2);
  anim.push((t) => { // rung every 7 seconds
    const k = (t % 7) / 7, hit = k < 0.18 ? Math.sin(k / 0.18 * PI) : 0;
    log.rotation.z = -0.5 * hit;
    bell.rotation.z = k > 0.09 ? Math.sin((k - 0.09) * 60) * Math.exp(-(k - 0.09) * 18) * 0.08 : 0;
  });
}

// 20: a koi pond (and a saffron drape, worn)
function addPond({ scene, mat, unlit, put, group, box, cyl, cone, ball, rock, reg, anim }: Stage, { moss }: Things) {
  const g = reg(group(scene, 2.35, 0, 1.45, 0, 0.3, 0), 20);
  const water = put(g, new Mesh(new CircleGeometry(0.85, 16), mat(0x1c3a52, { roughness: 0.15, metalness: 0.3 })), 0, 0.03, 0, -PI / 2);
  water.scale.set(1.25, 1, 1);
  water.receiveShadow = true;
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * PI * 2;
    rock(g, 0.15 + (i % 3) * 0.03, mat(i % 2 ? 0x6a7078 : 0x5e646c), Math.cos(a) * 1.08, 0.05, Math.sin(a) * 0.86, 1.2, 0.5, 1, i);
  }
  for (const [x, z] of [[-0.5, 0.25], [0.45, -0.35], [0.1, 0.45]]) cyl(g, 0.17, 0.17, 0.01, 9, moss, x, 0.04, z); // lily pads
  ball(g, 0.05, mat(0xf2c8d8), -0.48, 0.07, 0.22, 6, 4);
  // body, patch
  const fish = [[0xf06a2a, 0xffffff], [0xffffff, 0xe0402a], [0xf2a030, 0x1a1a1a]].map(([body, patch]) => {
    const f = group(g, 0, 0.045, 0);
    box(f, 0.2, 0.035, 0.07, unlit(body), 0, 0, 0);
    box(f, 0.07, 0.036, 0.06, unlit(patch), 0.04, 0.001, 0);
    return Object.assign(f, { tail: cone(f, 0.05, 0.1, 3, unlit(body), -0.14, 0, 0, 0, 0, PI / 2) });
  });
  anim.push((t) => {
    fish.forEach((f, i) => {
      const a = t * (0.5 + i * 0.12) * (i % 2 ? -1 : 1) + i * 2.1, r = 0.35 + i * 0.13;
      f.position.set(Math.cos(a) * r * 1.2, 0.045, Math.sin(a) * r * 0.9);
      f.rotation.y = -a + (i % 2 ? PI / 2 : -PI / 2);
      f.tail.rotation.x = Math.sin(t * 8 + i) * 0.5;
    });
  });
}

// 25: a panda, chewing
function addPanda({ scene, mat, group, box, cyl, cone, ball, rock, seg, reg, anim }: Stage) {
  const g = reg(group(scene, -3.25, 0, 0.55, 0, 0.9, 0), 25), white = mat(0xece8e0), black = mat(0x22201e);
  g.scale.setScalar(1.05);
  rock(g, 0.3, white, 0, 0.32, 0, 1.0, 1.15, 1.05);
  for (const k of [1, -1]) {
    rock(g, 0.13, black, 0.18, 0.1, k * 0.2, 1.4, 0.8, 1);
    ball(g, 0.06, mat(0x3a3430), 0.32, 0.1, k * 0.2, 6, 4);
  }
  rock(g, 0.27, black, 0.02, 0.5, 0, 1.05, 0.6, 1.25);
  const head = group(g, 0.05, 0.78, 0);
  rock(head, 0.21, white, 0, 0.05, 0, 1.0, 0.92, 1.1);
  box(head, 0.1, 0.08, 0.12, white, 0.2, 0.0, 0);
  box(head, 0.05, 0.04, 0.06, black, 0.255, 0.02, 0);
  for (const k of [1, -1]) {
    box(head, 0.05, 0.08, 0.07, black, 0.17, 0.07, k * 0.09, k * 0.5, 0, 0);
    box(head, 0.03, 0.03, 0.02, mat(0xffffff), 0.2, 0.08, k * 0.09);
    ball(head, 0.07, black, -0.02, 0.22, k * 0.16, 6, 4);
  }
  const arm = group(g, 0.12, 0.55, 0.2);
  seg(arm, [0, 0, 0], [0.18, 0.16, -0.12], 0.13, black);
  const stalk = group(arm, 0.2, 0.18, -0.12, 0.3, 0, 0.5);
  cyl(stalk, 0.025, 0.025, 0.6, 5, mat(0x6f9a52), 0, 0.1, 0);
  [0.25, 0.38].forEach((y, i) => cone(stalk, 0.03, 0.2, 3, mat(0x5e8c48), i ? -0.06 : 0.06, y, 0, 0, 0, i ? 0.8 : -0.8));
  anim.push((t) => {
    const chew = Math.sin(t * 6);
    head.rotation.z = chew * 0.04;
    arm.rotation.z = Math.max(0, chew) * 0.06;
    head.rotation.y = Math.sin(t * 0.4) * 0.25;
  });
}

// 30: a cherry tree in bloom, its petals falling
function addBlossom({ scene, mat, unlit, group, box, rock, seg, path, reg, anim }: Stage) {
  const all = reg(group(scene, 0, 0, 0), 30), bark = mat(0x4a3430), g = group(all, -2.45, 0, -4.7);
  const pinks = [mat(0xf2b8cc), mat(0xe89ab4), mat(0xf8d0dc)];
  path(g, [[0, 0, 0], [-0.15, 0.9, 0], [0.1, 1.6, 0.05]], [0.22, 0.16], bark);
  seg(g, [0.1, 1.6, 0.05], [-0.7, 2.2, 0.2], 0.1, bark);
  seg(g, [0.1, 1.6, 0.05], [0.75, 2.3, -0.1], 0.1, bark);
  seg(g, [-0.15, 0.9, 0], [-0.75, 1.5, 0.3], 0.08, bark);
  // x, y, z, radius
  [[-0.7, 2.25, 0.2, 0.5], [0.75, 2.35, -0.1, 0.5], [0.05, 2.6, 0, 0.55], [-0.75, 1.6, 0.3, 0.36], [0.35, 1.95, 0.35, 0.4], [-0.3, 2.05, -0.35, 0.42]]
    .forEach(([x, y, z, r], i) => rock(g, r, pinks[i % 3], x, y, z, 1.3, 0.8, 1.1, i));
  const petals = Array.from({ length: 12 }, (_, i) => box(all, 0.06, 0.012, 0.045, unlit(i % 2 ? 0xf8c8d8 : 0xffe2ea), 0, 0, 0));
  anim.push((t) => {
    petals.forEach((p, i) => {
      const k = (t * 0.09 + i / 12) % 1, a = i * 2.3;
      p.position.set(-2.45 + Math.cos(a) * 0.9 + k * 1.2 + Math.sin(t * 1.3 + i) * 0.12, 2.6 - k * 2.6, -4.7 + Math.sin(a) * 0.7 + k * 0.6);
      p.rotation.set(t * 2 + i, t + i, t * 1.5);
    });
  });
}

// 35: a bronze censer, smoking (and the master's red and gold, worn)
function addCenser({ scene, group, cyl, cone, ball, seg, torus, halo, reg, anim }: Stage, { bronze, gold }: Things) {
  const g = reg(group(scene, 1.0, 0, -4.6), 35);
  for (const i of [0, 1, 2]) { // three legs
    const a = i * 2.094 + 0.5;
    seg(g, [Math.cos(a) * 0.22, 0.0, Math.sin(a) * 0.22], [Math.cos(a) * 0.16, 0.3, Math.sin(a) * 0.16], 0.06, bronze);
  }
  cyl(g, 0.32, 0.22, 0.32, 10, bronze, 0, 0.44, 0);
  torus(g, 0.32, 0.03, 4, 12, gold, 0, 0.6, 0, PI / 2);
  for (const k of [1, -1]) torus(g, 0.08, 0.02, 4, 8, gold, k * 0.34, 0.66, 0);
  cone(g, 0.26, 0.22, 8, bronze, 0, 0.74, 0);
  ball(g, 0.05, gold, 0, 0.88, 0, 6, 4);
  const smoke = [0, 1, 2, 3, 4].map(() => {
    const s = halo(g, "210,215,225", 0.35, 0.4, 0, 0, 0, true);
    s.material.blending = NormalBlending;
    return s;
  });
  anim.push((t) => {
    smoke.forEach((s, i) => {
      const k = (t * 0.18 + i / 5) % 1;
      s.position.set(Math.sin(k * 6 + i) * 0.15 * k, 0.95 + k * 1.8, Math.cos(k * 5) * 0.1 * k);
      s.scale.setScalar(0.25 + k * 0.9);
      s.material.opacity = Math.sin(k * PI) * 0.5;
    });
  });
}

// 40: two cranes, dancing
function addCranes(stage: Stage) {
  const { scene, mat, unlit, group, box, cone, rock, seg, path, reg, anim } = stage;
  const makeCrane = (p: Object3D, x: number, z: number, ry: number) => {
    const g = group(p, x, 0, z, 0, ry, 0), white = mat(0xf2f0ea), black = mat(0x22201e), leg = mat(0x3a3430);
    const body = group(g, 0, 0.78, 0);
    rock(body, 0.2, white, 0, 0, 0, 1.4, 0.8, 0.8);
    cone(body, 0.12, 0.3, 4, black, -0.32, 0.02, 0, 0, 0, PI / 2 + 0.3);
    const neck = group(body, 0.22, 0.06, 0);
    path(neck, [[0, 0, 0], [0.12, 0.25, 0], [0.08, 0.5, 0], [0.14, 0.62, 0]], 0.045, black);
    const head = group(neck, 0.15, 0.64, 0);
    box(head, 0.1, 0.07, 0.06, white, 0, 0, 0);
    box(head, 0.05, 0.03, 0.065, unlit(0xe0302a), -0.01, 0.045, 0); // the red crown
    cone(head, 0.018, 0.18, 4, mat(0x8a8060), 0.13, -0.01, 0, 0, 0, -PI / 2);
    for (const k of [1, -1]) {
      seg(g, [0, 0.66, k * 0.06], [0.03, 0.35, k * 0.07], 0.022, leg);
      seg(g, [0.03, 0.35, k * 0.07], [-0.02, 0.02, k * 0.08], 0.02, leg);
      box(g, 0.12, 0.015, 0.03, leg, 0.02, 0.01, k * 0.08);
    }
    const wings = [1, -1].map((k) => {
      const w = group(body, 0, 0.05, k * 0.1);
      box(w, 0.42, 0.03, 0.3, white, -0.05, 0, k * 0.15);
      box(w, 0.2, 0.031, 0.18, black, -0.22, 0, k * 0.32);
      return w;
    });
    return { g, body, neck, wings };
  };
  const all = reg(group(scene, 0, 0, 0), 40), cranes = [makeCrane(all, 1.85, -2.5, 2.2), makeCrane(all, 2.55, -3.1, 0.6)];
  anim.push((t) => {
    cranes.forEach((c, i) => {
      const beat = t * 1.6 + i * 2.2, up = Math.max(0, Math.sin(beat));
      c.wings.forEach((w, k) => { w.rotation.x = (k ? 1 : -1) * (0.2 + up * 1.1); });
      c.body.position.y = 0.78 + up * 0.12;
      c.g.position.y = Math.max(0, Math.sin(beat * 0.5 + 1)) * 0.15 * up;
      c.neck.rotation.z = Math.sin(beat * 0.7) * 0.18;
      c.g.rotation.y = (i ? 0.6 : 2.2) + Math.sin(t * 0.3 + i) * 0.4;
    });
  });
}

// 45: the waterfall down the crag
function addWaterfall({ scene, mat, unlit, put, group, halo, seeded, reg, anim }: Stage) {
  const g = reg(group(scene, 0, 0, 0), 45);
  // falling water: streaks on a pale blue, scrolled down
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 256;
  const pen = canvas.getContext("2d");
  if (pen) {
    pen.fillStyle = "rgba(150,200,240,0.55)";
    pen.fillRect(0, 0, 64, 256);
    const rnd = seeded(41);
    for (let i = 0; i < 70; i++) {
      pen.fillStyle = `rgba(235,248,255,${0.3 + rnd() * 0.6})`;
      pen.fillRect(rnd() * 64, rnd() * 256, 1 + rnd() * 3, 12 + rnd() * 40);
    }
  }
  const water = new CanvasTexture(canvas);
  water.wrapS = water.wrapT = RepeatWrapping;
  water.repeat.set(1, 1.6);
  water.colorSpace = SRGBColorSpace;
  put(g, new Mesh(new PlaneGeometry(0.8, 5.2), unlit(0xffffff, { map: water, transparent: true, opacity: 0.9, depthWrite: false })), 4.75, 2.5, -8.55, 0, -0.3, 0);
  const pool = put(g, new Mesh(new CircleGeometry(0.9, 14), mat(0x2a4a66, { roughness: 0.2, metalness: 0.3 })), 4.6, 0.03, -7.9, -PI / 2);
  pool.scale.set(1.3, 0.8, 1);
  const mist = [0, 1, 2].map(() => {
    const m = halo(g, "210,230,250", 0.45, 1.6, 4.6, 0.35, -7.7);
    m.material.blending = NormalBlending;
    return m;
  });
  anim.push((t) => {
    water.offset.y = (t * 0.9) % 1;
    mist.forEach((m, i) => {
      m.scale.setScalar(1.4 + Math.sin(t * 1.2 + i * 2) * 0.3);
      m.position.x = 4.6 + Math.sin(t * 0.7 + i * 2.1) * 0.35;
      m.position.y = 0.35 + i * 0.2;
    });
  });
}

// 50: the cloud dragon, winding through the sky
function addDragon({ scene, mat, unlit, group, box, cone, ball, rock, seg, path, halo, reg, anim }: Stage, { ink, gold }: Things) {
  const g = reg(group(scene, 0, 0, 0), 50);
  const jade = mat(0x3fae7e, { emissive: 0x0e2a1e }), jade2 = mat(0x2c8a62, { emissive: 0x0a2016 });
  const belly = mat(0xe8d48a, { emissive: 0x2a2410 }), fin = mat(0xe0503a, { emissive: 0x3a1008 });
  const line = new CatmullRomCurve3([
    [-7.6, 4.3, -9.4], [-5.3, 3.5, -9.9], [-2.9, 4.5, -10.3], [0.0, 5.0, -10.4], [2.6, 4.4, -10.0], [4.7, 4.8, -8.8], [5.1, 3.9, -7.0],
    [4.2, 3.4, -5.7],
  ].map(([x, y, z]) => new Vector3(x, y, z)));
  // the body, a scale at a time, each turned along the curve. It bobs all along, so each kind of scale is one
  // instanced mesh, moved a row at a time (as meshes of their own, they were most of what the scene drew).
  const N = 64, look = new Object3D(), at = new Matrix4(), piece = new Object3D();
  const kinds = [jade, jade2, belly, fin].map((material) => ({ material, rows: [] as { m: Matrix4; i: number }[] }));
  const [jadeRows, jade2Rows, bellyRows, finRows] = kinds;
  const add = ({ rows }: typeof jadeRows, i: number, pos: At, size: At, rx = 0) => {
    piece.position.set(pos[0], pos[1], pos[2]);
    piece.rotation.set(rx, 0, 0);
    piece.scale.set(size[0], size[1], size[2]);
    piece.updateMatrix();
    rows.push({ m: at.clone().multiply(piece.matrix), i });
  };
  for (let i = 0; i <= N; i++) {
    const k = i / N, p = line.getPointAt(k), d = line.getTangentAt(k), s = 0.06 + Math.sin(Math.min(1, k * 1.15) * PI * 0.55) * 0.2;
    look.position.copy(p);
    look.lookAt(p.clone().add(d));
    at.compose(p, look.quaternion, new Vector3(1, 1, 1));
    add(i % 2 ? jadeRows : jade2Rows, i, [0, 0, 0], [s, s * 0.95, s * 1.2]);
    add(bellyRows, i, [0, -s * 0.75, 0], [s * 0.9, s * 0.3, s * 1.2]);
    if (i % 2 === 0 && i > 3) add(finRows, i, [0, s * 1.05, 0], [s * 0.3, s * 1.3, s * 0.3], -0.5);
  }
  const shapes = [new DodecahedronGeometry(1, 0), new DodecahedronGeometry(1, 0), new BoxGeometry(1, 1, 1), new ConeGeometry(1, 1, 3)];
  const scales = kinds.map(({ material, rows }, n) => {
    const o = new InstancedMesh(shapes[n], material, rows.length);
    rows.forEach(({ m }, r) => o.setMatrixAt(r, m));
    o.receiveShadow = true;
    o.frustumCulled = false;
    g.add(o);
    return { o, rows: rows.map(({ m, i }) => ({ y: m.elements[13], i })) };
  });
  // the legs, which bob with the body: what, its height and its place along
  const parts: [Object3D, number, number][] = [];
  for (const q of [0.3, 0.72]) { // the legs, with golden claws
    const p = line.getPointAt(q);
    for (const k of [1, -1]) {
      const leg = group(g, p.x, p.y, p.z);
      path(leg, [[0, 0, 0], [0.1, -0.35, k * 0.25], [0.2, -0.55, k * 0.3]], [0.07, 0.05], jade);
      for (const z of [-0.05, 0, 0.05]) cone(leg, 0.02, 0.1, 3, gold, 0.24, -0.58, k * 0.3 + z, 0, 0, -PI / 2);
      parts.push([leg, p.y, q * N]);
    }
  }
  const tail = line.getPointAt(0);
  for (const i of [0, 1, 2]) cone(g, 0.12, 0.6, 3, fin, tail.x - 0.3, tail.y + (i - 1) * 0.18, tail.z, 0, 0, PI / 2 + (i - 1) * 0.5);
  // the head, looking down at the fire
  const head = group(g, 4.0, 3.35, -5.45, 0, -2.25, 0), q = group(head, 0, 0, 0, 0, 0, -0.3);
  q.scale.setScalar(1.4);
  box(q, 0.42, 0.32, 0.4, jade, 0, 0.04, 0);
  box(q, 0.42, 0.2, 0.3, jade, 0.36, -0.02, 0);
  box(q, 0.12, 0.14, 0.32, jade2, 0.6, 0.02, 0);
  box(q, 0.12, 0.12, 0.36, belly, 0.12, 0.24, 0);
  for (const k of [1, -1]) {
    box(q, 0.12, 0.1, 0.04, mat(0xffe27a, { emissive: 0x8a6a10 }), 0.12, 0.1, k * 0.2);
    box(q, 0.04, 0.08, 0.042, ink, 0.15, 0.1, k * 0.2);
    box(q, 0.12, 0.04, 0.06, belly, 0.14, 0.18, k * 0.18);
    path(q, [[-0.1, 0.2, k * 0.12], [-0.35, 0.45, k * 0.2], [-0.55, 0.5, k * 0.28]], [0.05, 0.035], gold); // antlers
    seg(q, [-0.3, 0.4, k * 0.18], [-0.32, 0.6, k * 0.22], 0.03, gold);
    path(q, [[0.62, 0.0, k * 0.12], [0.85, -0.1, k * 0.35], [1.05, -0.35, k * 0.45], [1.1, -0.6, k * 0.4]], [0.025, 0.02, 0.015], belly); // whiskers
    for (let i = 0; i < 3; i++) cone(q, 0.06, 0.2, 3, fin, -0.18 - i * 0.12, 0.0, k * (0.2 + i * 0.03), k * 1.0, 0, 0);
  }
  const jaw = group(q, 0.05, -0.08, 0);
  box(jaw, 0.5, 0.07, 0.26, jade2, 0.28, -0.05, 0);
  for (const k of [1, -1]) for (const i of [0, 1]) cone(jaw, 0.022, 0.08, 4, mat(0xf4f0e4), 0.4 + i * 0.12, 0.01, k * 0.09);
  const pearl = ball(g, 0.16, unlit(0xf4f4ff), 2.9, 2.75, -4.9, 12, 10), pearlGlow = halo(g, "210,230,255", 0.7, 1.2, 2.9, 2.75, -4.9);
  // x, y, z, size
  const clouds = ([[-5.6, 3.6, -9.6, 3.2], [-1.6, 4.4, -10.1, 3.6], [2.6, 4.2, -9.6, 3.0], [5.4, 3.9, -8.2, 2.6]] as const).map(([x, y, z, size]) => {
    const cloud = halo(g, "200,215,240", 0.35, size, x, y, z);
    cloud.scale.y = size * 0.4;
    cloud.material.blending = NormalBlending;
    return { cloud, x };
  });
  anim.push((t) => {
    for (const { o, rows } of scales) {
      const m = o.instanceMatrix.array;
      rows.forEach(({ y, i }, r) => { m[r * 16 + 13] = y + Math.sin(t * 0.9 - i * 0.3) * 0.14; });
      o.instanceMatrix.needsUpdate = true;
    }
    for (const [o, y, i] of parts) o.position.y = y + Math.sin(t * 0.9 - i * 0.3) * 0.14;
    head.position.y = 3.35 + Math.sin(t * 0.9 - N * 0.3) * 0.1;
    head.rotation.y = -2.25 + Math.sin(t * 0.35) * 0.12;
    jaw.rotation.z = -0.08 - Math.max(0, Math.sin(t * 0.5)) * 0.16;
    pearl.position.y = 2.75 + Math.sin(t * 1.1) * 0.08;
    pearl.rotation.y = t;
    pearlGlow.position.y = pearl.position.y;
    pearlGlow.scale.setScalar(1.1 + Math.sin(t * 2) * 0.12);
    clouds.forEach(({ cloud, x }, i) => { cloud.position.x = x + Math.sin(t * 0.15 + i * 1.7) * 0.5; });
  });
}

// ---------- the monk ----------

type Lights = { lanternLight: PointLight; stoneLight: PointLight; lit: MeshStandardMaterial };

function addMonk(stage: Stage, things: Things, restingBo: Bo, { lanternLight, stoneLight, lit }: Lights) {
  const { scene, mat, own, unlit, put, group, box, cyl, ball, seg, halo, reg, anim, state, person, makeSparks, makeRing } = stage;
  const { ink, paper, gem, makeBo } = things;
  // Their own, as the level changes their colours: saffron, then the master's red and gold.
  const robe = own(0xc0762e), robe2 = own(0x9a5626), trim = own(0x6a3a1c), sash = own(0x4a2c1c), drape = own(0xe0a23a);
  const skin = mat(0xc89a74), skin2 = mat(0xb88a66), shoe = mat(0x2a2420), wrap = mat(0xe6dcc8);
  const me = person({
    tunic: robe, sleeve: robe, cuff: robe2, skin, belt: sash, buckle: sash,
    head(p) {
      box(p, 0.33, 0.34, 0.32, skin, 0, 0.17, 0);
      box(p, 0.3, 0.06, 0.3, skin2, -0.01, 0.35, 0); // shaved
      for (const z of [0.08, -0.08]) {
        box(p, 0.02, 0.018, 0.075, ink, 0.168, 0.2, z); // eyes, closed
        box(p, 0.02, 0.022, 0.09, mat(0x3a2a20), 0.168, 0.25, z, z * 3, 0, 0);
        box(p, 0.04, 0.09, 0.05, skin2, -0.02, 0.17, z * 2.1); // ears
      }
      box(p, 0.06, 0.08, 0.06, skin, 0.185, 0.13, 0);
      box(p, 0.02, 0.016, 0.1, mat(0x7a4a3a), 0.168, 0.065, 0);
    },
    torso(p, h) {
      seg(p, [0.2, h * 0.95, 0.17], [0.2, h * 0.35, -0.12], 0.05, trim); // the robe's crossed collar
      seg(p, [0.2, h * 0.95, -0.17], [0.205, h * 0.62, 0.0], 0.05, trim);
      const beads = reg(group(p, 0, 0, 0), 10);
      for (let i = 0; i < 15; i++) {
        const a = (i / 14 - 0.5) * 2.6;
        ball(beads, i === 7 ? 0.045 : 0.03, i === 7 ? mat(0xa83224) : mat(0x5a3020), 0.2 + Math.cos(a) * 0.01, h * 0.92 - Math.cos(a) * 0.3, Math.sin(a) * 0.16, 6, 4);
      }
      const over = reg(group(p, 0, 0, 0), 20); // the drape, over one shoulder
      box(over, 0.42, 0.14, 0.2, drape, 0, h * 0.97, -0.17);
      seg(over, [0.2, h * 0.98, -0.2], [0.21, h * 0.1, 0.19], 0.18, drape);
      seg(over, [-0.2, h * 0.98, -0.2], [-0.21, h * 0.1, 0.19], 0.18, drape);
      box(over, 0.05, h * 0.5, 0.2, drape, 0.0, h * 0.5, -0.26);
    },
    seatedLegs(p) { // crossed
      box(p, 0.5, 0.18, 0.6, robe, 0.2, 0.47, 0);
      for (const k of [1, -1]) {
        const leg = group(p, 0.45, 0.5, k * 0.02, 0, k * 0.55, 0);
        box(leg, 0.22, 0.16, 0.6, robe2, 0, 0, 0);
        box(leg, 0.12, 0.08, 0.16, skin, 0.02, 0.0, k * -0.34);
      }
    },
    standingLegs(p) { // a wide stance, the shins wrapped
      for (const k of [1, -1]) {
        stage.path(p, [[0, 0.86, k * 0.13], [0.12, 0.46, k * 0.3], [0.04, 0.1, k * 0.36]], [0.2, 0.16], robe2);
        cyl(p, 0.075, 0.08, 0.14, 6, wrap, 0.05, 0.16, k * 0.355);
        box(p, 0.24, 0.08, 0.14, shoe, 0.12, 0.04, k * 0.36);
      }
      box(p, 0.4, 0.34, 0.54, robe, 0, 0.72, 0);
    },
  });

  // resting: tea, warm in both hands; day complete: a fist to the sky
  const bowl = group(me.fwd, 0.64, 0.42, 0.0);
  cyl(bowl, 0.1, 0.06, 0.08, 10, mat(0x4a5a6a), 0, 0, 0);
  cyl(bowl, 0.085, 0.085, 0.01, 10, mat(0x7a6a3a), 0, 0.04, 0);
  const steam = [0, 1, 2].map(() => {
    const s = halo(bowl, "235,240,245", 0.35, 0.18, 0, 0, 0);
    s.material.blending = NormalBlending;
    return s;
  });
  const fistAt: At = [0.13, 0.72, 0.1], raised = me.raised;
  const cheerArm = raised.children.slice(); // the arm person() built for the cheer: this one is a fist
  seg(raised, [0, 0, 0], [0.06, 0.32, 0.06], 0.13, robe);
  seg(raised, [0.06, 0.32, 0.06], [0.12, 0.62, 0.1], 0.12, robe2);
  box(raised, 0.14, 0.14, 0.14, skin, fistAt[0], fistAt[1], fistAt[2]);
  const fistGlow = halo(raised, "255,200,110", 0.8, 1.1, fistAt[0], fistAt[1], fistAt[2]);
  const motes = [0, 1, 2, 3, 4, 5].map((i) => {
    const w = group(raised, 0, 0, 0);
    gem(w, 0.03, unlit(i % 2 ? 0xffe0a0 : 0xffb060), 0, 0, 0);
    halo(w, WARM, 0.6, 0.24, 0, 0, 0);
    return w;
  });
  for (const o of cheerArm) {
    o.removeFromParent();
    (o as Mesh).geometry.dispose();
  }
  // victory: the staff spins overhead, a palm pushes out, lanterns rise
  me.arm(me.sChest, -0.31, [[0, 0.54, -0.31], [0.3, 0.5, -0.4], [0.6, 0.54, -0.34]], [0.66, 0.56, -0.33]);
  const armL = me.sChest.children.slice(-3), palm = halo(me.sChest, WARM, 0.85, 0.7, 0.72, 0.56, -0.33);
  const restArm = group(me.sChest, 0, 0, 0);
  me.arm(restArm, -0.31, [[0, 0.54, -0.31], [0.1, 0.26, -0.38], [0.2, 0.0, -0.36]], [0.22, -0.06, -0.36]);
  me.arm(restArm, 0.31, [[0, 0.54, 0.31], [0.08, 0.28, 0.48], [0.24, 0.24, 0.62]], [0.28, 0.25, 0.65]);
  makeBo(restArm, 0.3, -0.86, 0.68, 0, 0, 0);
  const armUp = group(me.sChest, 0, 0.54, 0.31);
  me.arm(armUp, 0, [[0, 0, 0], [0.04, 0.3, 0.12], [0.08, 0.6, 0.12]], [0.08, 0.68, 0.12]);
  const spinner = group(armUp, 0.08, 0.7, 0.12);
  makeBo(spinner, 0, 0, 0, 0, 0, PI / 2, true);
  const blur = put(spinner, new Mesh(new RingGeometry(0.2, 0.96, 28), unlit(0xe8c890, { transparent: true, opacity: 0.18, depthWrite: false, side: DoubleSide })), 0, 0, 0);
  const skyLanterns = Array.from({ length: 9 }, (_, i) => {
    const g = group(scene, 0, 0, 0);
    cyl(g, 0.13, 0.1, 0.26, 8, paper, 0, 0, 0).castShadow = false;
    halo(g, WARM, 0.65, 0.9, 0, 0, 0);
    return { g, from: [-3.4 + (i * 1.13) % 6.4, -0.4 - ((i * 0.77) % 2.6) * 0.9 + (i % 2) * 1.6] };
  });
  const sparks = makeSparks(0xffd27a, 46, 0.11), petals = makeSparks(0xffb8d0, 30, 0.1), ring = makeRing(0xffc070);
  const burst = halo(scene, "255,215,150", 0.9, 1, -1.1, 2.4, 0.9);

  anim.push((t) => {
    const { pose, poseT: u } = state, sip = Math.max(0, Math.sin(t * 0.35) - 0.7) / 0.3;
    me.head.rotation.z = pose === "rest" ? -0.12 - sip * 0.2 : 0.18;
    me.head.rotation.x = pose === "rest" ? Math.sin(t * 0.5) * 0.05 : 0;
    me.fwd.rotation.z = sip * 0.22;
    steam.forEach((s, i) => {
      const k = (t * 0.35 + i / 3) % 1;
      s.position.set(Math.sin(t * 1.5 + i * 2) * 0.04 * k, 0.06 + k * 0.42, Math.cos(t + i) * 0.03 * k);
      s.scale.setScalar(0.1 + k * 0.28);
      s.material.opacity = Math.sin(k * PI) * 0.45;
    });
    if (pose === "cheer") {
      const up = Math.min(1, u / 0.25);
      raised.rotation.z = -0.4 * (1 - up) + Math.sin(u * 8) * 0.05 * up;
      fistGlow.scale.setScalar((0.6 + up * 0.7) * (1 + Math.sin(u * 9) * 0.15));
      motes.forEach((w, i) => {
        const a = u * 3.2 + i * 1.047, r = 0.18 + Math.min(0.22, u * 0.4);
        w.position.set(fistAt[0] + Math.cos(a) * r, fistAt[1] + 0.05 + Math.sin(u * 2 + i) * 0.18 + u * 0.08, fistAt[2] + Math.sin(a) * r);
      });
    }
    if (pose === "victory") {
      const up = Math.min(1, u / 0.45);
      me.standing.rotation.y = -0.75 + Math.sin(u * 1.3) * 0.06;
      me.sHead.rotation.z = 0.22 * up;
      armUp.rotation.z = Math.sin(u * 4) * 0.05;
      spinner.rotation.z = u * 16;
      blur.material.opacity = 0.18 * up;
      palm.scale.setScalar(0.7 + Math.sin(u * 7) * 0.14);
      skyLanterns.forEach(({ g, from }, i) => {
        const k = Math.max(0, (u - 0.15 - i * 0.12) / 3.6);
        g.position.set(from[0] + Math.sin(u * 0.8 + i) * 0.25 + k * 0.6, 0.25 + k * k * 1.5 + k * 4.2, from[1] - k * 1.5);
        g.scale.setScalar(Math.min(1, k * 8 + 0.01));
        g.rotation.y = u + i;
      });
      burst.material.opacity = Math.max(0, 0.9 - u * 1.4);
      burst.scale.setScalar(1.5 + u * 4);
      sparks.at([-0.95, 2.6, 0.45], 0.6, 0.3, (o) => (u + o) % 1.2);
      petals.at([0, 0.9, 0], 1, 1.5, (o) => (u + o) % 1.4);
      ring.at((u % 1.4) / 1.4);
    } else {
      me.standing.rotation.y = -0.75;
      me.sHead.rotation.z = 0;
    }
    me.body.position.y = pose === "stand" ? Math.min(0, -0.2 + u * 0.8) : 0; // getting up
  });

  return {
    dress(level: number) {
      const master = level >= 35, lanterns = level >= 5;
      robe.color.set(master ? 0x9a2a22 : 0xc0762e);
      robe2.color.set(master ? 0x7a1e1a : 0x9a5626);
      trim.color.set(master ? 0xe0b048 : 0x6a3a1c);
      trim.metalness = master ? 0.5 : 0;
      trim.roughness = master ? 0.4 : 0.9;
      sash.color.set(master ? 0xe0a23a : 0x4a2c1c);
      drape.color.set(master ? 0xe8b040 : 0xe0a23a);
      lanternLight.intensity = lanterns ? 1.0 * LIGHT : 0;
      stoneLight.intensity = lanterns ? 0.8 * LIGHT : 0;
      lit.emissive.set(lanterns ? 0xffb060 : 0x000000);
      lit.color.set(lanterns ? 0xffe0a0 : 0x3a3226);
    },
    onPose(pose: Pose) {
      const sits = pose === "rest" || pose === "cheer", won = pose === "victory";
      me.seated.visible = restingBo.visible = sits;
      me.standing.visible = !sits;
      me.fwd.visible = pose === "rest";
      me.cheer.visible = pose === "cheer";
      restArm.visible = pose === "stand";
      armUp.visible = palm.visible = won;
      for (const o of armL) o.visible = won;
      sparks.pts.visible = petals.pts.visible = ring.o.visible = burst.visible = won;
      for (const { g } of skyLanterns) g.visible = won;
    },
  };
}
