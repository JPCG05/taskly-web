// The mage's scene: an old library at night, read in by the light of a bronze bowl of fire. Ported from its three
// r149 prototype as it was (docs/superpowers/specs/2026-12-18-hero-classes-design.md) onto the shared stage
// (stage.ts). Every level's things are built once, in the prototype's order: the seeded randoms follow it.
import {
  AmbientLight, BoxGeometry, BufferGeometry, CircleGeometry, DirectionalLight, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Fog, type Group,
  HemisphereLight, Mesh, type Object3D, OctahedronGeometry, Path, PlaneGeometry, PointLight, RingGeometry, Shape,
} from "three";
import { LIGHT } from "./campKit";
import type { ClassScene, Pose } from "./classScene";
import { type At, createStage, finish, type Item, type Place, type Solid, type Stage } from "./stage";

const PI = Math.PI;
const MAGIC = "120,215,255"; // the glow of the staff and of the quill
const CANDLE = "255,190,100";

type Book = Group & { wings: Group[] }; // an open one; its two halves turn at the spine
type Staff = ReturnType<Things["makeStaff"]>;
type Things = ReturnType<typeof createThings>;

export function buildMageScene(): ClassScene {
  const stage = createStage();
  const { scene, sky } = stage;
  scene.fog = new Fog(0x1d1420, 14, 46);
  sky([[-0.1, 0x3d4a78], [0.05, 0x2c3564], [0.2, 0x1a2148], [1, 0x0d1230]], [6.0, 6.3, -45, 1.7], 0xf1ead6, "214,222,255");
  const things = createThings(stage);
  const candleLight = addLights(stage);
  addRoom(stage);
  addHearth(stage, things);
  addBooks(stage, things);
  const restingStaff = things.makeStaff(scene, -2.36, 0, 0.42, 0.05, 0.5, -0.14);

  addCandles(stage);
  addCauldron(stage, things);
  addLectern(stage, things);
  addCrystalBall(stage, things);
  addOwl(stage, things);
  addRunes(stage);
  addFlyingBooks(stage, things);
  addBench(stage, things);
  addOrrery(stage, things);
  addDragon(stage, things);

  const mage = addMage(stage, things, restingStaff);
  return finish(stage, {
    dress(level) {
      mage.dress(level);
      candleLight.intensity = level >= 5 ? 0.75 * LIGHT : 0;
    },
    onPose: mage.onPose,
  });
}

// What the room, the levels and the mage share: materials, books and the staff.
function createThings({ mat, steel, unlit, group, put, box, cyl, torus, path, halo, reg }: Stage) {
  const oak = mat(0x5b3822), darkOak = mat(0x452918), page = mat(0xe6d7b4), brass = steel(0xd0a24c), iron = steel(0x3a3a44);
  const crystal = unlit(0x8fe6ff);

  // ---------- a book: shut, open, on the wing ----------

  const tome = (p: Object3D, w: number, h: number, d: number, hex: number, x: number, y: number, z: number, ry: number) => {
    const g = group(p, x, y, z, 0, ry, 0), cover = mat(hex);
    box(g, w, h * 0.16, d, cover, 0, h * 0.08, 0);
    box(g, w, h * 0.16, d, cover, 0, h * 0.92, 0);
    box(g, w * 0.93, h * 0.7, d * 0.93, page, 0, h / 2, 0);
    box(g, w * 0.06, h, d, cover, -w * 0.49, h / 2, 0);
  };
  const openBook = (p: Object3D, w: number, d: number, hex: number, ...at: Place): Book => {
    const g = group(p, ...at);
    const wings = [1, -1].map((k) => {
      const wing = group(g, 0, 0, 0, k * -0.28, 0, 0);
      box(wing, w, 0.025, d, mat(hex), 0, 0, (k * d) / 2);
      box(wing, w * 0.92, 0.04, d * 0.92, page, 0, 0.03, (k * d) / 2);
      return wing;
    });
    return Object.assign(g, { wings });
  };
  // A book on the wing, and the beat of its wings.
  const flyer = (p: Object3D, hex: number, size: number) => {
    const b = openBook(p, 0.36, 0.26, hex);
    b.scale.setScalar(size);
    return b;
  };
  const flap = (b: Book, angle: number) => b.wings.forEach((wing, k) => { wing.rotation.x = (k ? 1 : -1) * angle; });

  // ---------- the staff ----------

  const makeStaff = (p: Object3D, ...at: Place) => {
    const g = group(p, ...at), wood = mat(0x7a5232);
    path(g, [[0, 0, 0], [0.02, 0.8, 0], [-0.01, 1.42, 0]], 0.065, wood);
    path(g, [[-0.01, 1.42, 0], [0.12, 1.56, 0], [0.1, 1.72, 0]], 0.05, wood);
    path(g, [[-0.01, 1.42, 0], [-0.13, 1.54, 0], [-0.12, 1.7, 0]], 0.05, wood);
    put(g, new Mesh(new OctahedronGeometry(0.085, 0), crystal), -0.01, 1.64, 0).scale.y = 1.4;
    const grand = reg(group(g), 35);
    put(grand, new Mesh(new OctahedronGeometry(0.13, 0), crystal), -0.01, 1.68, 0).scale.y = 1.6;
    torus(grand, 0.15, 0.02, 4, 10, brass, -0.01, 1.66, 0, PI / 2);
    cyl(grand, 0.055, 0.055, 0.12, 6, brass, 0, 1.36, 0);
    cyl(grand, 0.05, 0.05, 0.1, 6, brass, 0.01, 0.7, 0);
    return Object.assign(g, { glow: halo(g, MAGIC, 0.8, 0.75, -0.01, 1.66, 0) });
  };

  return { oak, darkOak, page, brass, iron, crystal, tome, openBook, flyer, flap, makeStaff };
}

// ---------- lights ----------

// Returns the candles' own light, which comes with them.
function addLights({ scene, put }: Stage): PointLight {
  scene.add(new HemisphereLight(0x7f78b4, 0x4a2c1e, 0.6 * LIGHT));
  scene.add(new AmbientLight(0x4a3a50, 0.35 * LIGHT));
  put(scene, new DirectionalLight(0x8fa4ea, 0.6 * LIGHT), 6, 9, -12);
  put(scene, new DirectionalLight(0xffc09a, 0.5 * LIGHT), 2, 4, 12);
  return put(scene, new PointLight(0xffc070, 0, 14, 1.6), -2.2, 3.1, -2.2);
}

// ---------- the room ----------

const STONES = [0x3a3442, 0x322d3a, 0x413a4a, 0x2d2834];
const COVERS = [0x4a1f26, 0x4f2f20, 0x234a44, 0x263d66, 0x40305c, 0x574624, 0x33262a, 0x46263c, 0x2a4534, 0x5e4c38];

function addRoom(stage: Stage) {
  const { scene, mat, put, solid, box, many, seeded } = stage;
  const rnd = seeded(7); // the floor's stones first, then the bookcases
  const pick = (from: readonly number[]) => from[Math.floor(rnd() * from.length)];
  const tiles: Item[] = [];
  for (let i = -9; i < 9; i++) {
    for (let j = -5; j < 7; j++) tiles.push({ p: [i * 1.15 + (j % 2 ? 0.57 : 0), -0.06, j], s: [1.11, 0.12, 0.96], c: pick(STONES) });
  }
  many(scene, new BoxGeometry(1, 1, 1), tiles);
  box(scene, 40, 0.1, 30, mat(0x1d1518), 0, -0.14, 4);
  addWindow(stage);
  addOutside(stage);
  addBookcases(stage, rnd, pick);

  // the rug
  const rings = [[2.75, 0x3a1826, 0.006], [2.62, 0x8a6a34, 0.011], [2.54, 0x48203a, 0.016], [1.95, 0x8a6a34, 0.021], [1.88, 0x2a2648, 0.026]];
  for (const [radius, hex, y] of rings) {
    const o = put(scene, solid(new CircleGeometry(radius, 28), mat(hex)), 0, y, 0.1, -PI / 2);
    o.castShadow = false;
    o.scale.x = 1.12;
  }
}

// A pointed window's outline, w to each side of its middle: from y0 up to y1, where it bends to its tip at y2.
function arch(w: number, y0: number, y1: number, y2: number): Path {
  const line = new Path();
  line.moveTo(2.1 - w, y0);
  line.lineTo(2.1 + w, y0);
  line.lineTo(2.1 + w, y1);
  line.quadraticCurveTo(2.1 + w, y1 + 0.75, 2.1, y2);
  line.quadraticCurveTo(2.1 - w, y1 + 0.75, 2.1 - w, y1);
  line.lineTo(2.1 - w, y0);
  return line;
}

// The back wall, with a pointed window.
function addWindow({ scene, mat, glowing, put, solid, box, path }: Stage) {
  const wall = new Shape();
  wall.moveTo(-12, -0.1);
  wall.lineTo(12, -0.1);
  wall.lineTo(12, 8);
  wall.lineTo(-12, 8);
  wall.lineTo(-12, -0.1);
  wall.holes.push(arch(0.95, 1.25, 2.95, 4.15));
  put(scene, solid(new ExtrudeGeometry(wall, { depth: 0.4, bevelEnabled: false, curveSegments: 5 }), mat(0x36304a)), 0, 0, -5.2);
  const frame = new Shape(arch(1.13, 1.1, 2.95, 4.42).getPoints(5));
  frame.holes.push(arch(0.95, 1.25, 2.95, 4.15));
  put(scene, solid(new ExtrudeGeometry(frame, { depth: 0.16, bevelEnabled: false, curveSegments: 5 }), mat(0x5c5570)), 0, 0, -4.82);
  box(scene, 2.5, 0.12, 0.42, mat(0x5c5570), 2.1, 1.1, -4.7);
  const lead = mat(0x2a2430);
  box(scene, 0.07, 2.9, 0.07, lead, 2.1, 2.7, -5.0);
  for (const y of [1.95, 2.65]) box(scene, 1.9, 0.05, 0.05, lead, 2.1, y, -5.0);
  path(scene, [[1.15, 2.95, -5], [1.6, 3.5, -5], [2.1, 2.95, -5], [2.6, 3.5, -5], [3.05, 2.95, -5]], 0.05, lead);

  // moonlight falling in
  const shaft = new BufferGeometry().setAttribute("position", new Float32BufferAttribute([
    1.2, 4.0, -4.6, 3.0, 4.0, -4.6, 1.9, 0.03, -0.9,
    1.2, 4.0, -4.6, 1.9, 0.03, -0.9, -0.2, 0.03, -1.9,
  ], 3));
  put(scene, new Mesh(shaft, glowing(0x7f9cff, 0.1))).material.side = DoubleSide;
}

// Outside: hills and the towers of the school.
function addOutside({ scene, unlit, box, cyl, cone }: Stage) {
  const far = unlit(0x1a2144, { fog: false }), school = unlit(0x141a38, { fog: false }), lit = unlit(0xffc46a, { fog: false });
  for (const [x, height, radius] of [[-3, 5, 9], [5, 3.6, 8], [11, 5.4, 9]]) cone(scene, radius, height, 5, far, x, height / 2 - 1.4, -38, 0, x, 0);
  for (const [x, height, radius] of [[2.6, 2.9, 0.5], [3.5, 4.0, 0.62], [4.5, 2.4, 0.5], [5.2, 3.2, 0.4]]) {
    cyl(scene, radius, radius * 1.1, height + 3, 7, school, x, height / 2 - 1.5, -30);
    cone(scene, radius * 1.35, 1.5, 7, school, x, height + 0.7, -30);
    box(scene, 0.13, 0.28, 0.1, lit, x - 0.1, height - 0.7, -29.3);
  }
  box(scene, 3.4, 2.4, 0.5, school, 3.9, 0, -30.1);
}

// Bookcases, and the ladder to their upper shelves.
function addBookcases({ scene, mat, group, box, many }: Stage, rnd: () => number, pick: (from: readonly number[]) => number) {
  const books: Item[] = [], boards: Item[] = [], wood = [0x38262a, 0x2e2024, 0x291c20];
  const bookcase = (x: number, w: number) => {
    const z = -4.45, h = 5.4;
    boards.push({ p: [x, h / 2, z - 0.25], s: [w, h, 0.05], c: 0x140e14 });
    for (const k of [-1, 1]) boards.push({ p: [x + k * (w / 2 - 0.05), h / 2, z], s: [0.12, h, 0.56], c: wood[0] });
    for (let y = 0.1, row = 0; y < h; y += 0.64, row++) {
      boards.push({ p: [x, y, z], s: [w, 0.07, 0.54], c: wood[(row % 2) + 1] });
      const end = x + w / 2 - 0.14;
      let u = x - w / 2 + 0.14;
      while (u < end - 0.07) {
        // A gap now and then, and a book that leans.
        if (rnd() < 0.07) {
          u += 0.16 + rnd() * 0.16;
          continue;
        }
        const bw = 0.06 + rnd() * 0.08, bh = 0.34 + rnd() * 0.18, lean = rnd() < 0.08 ? 0.16 : 0;
        if (u + bw > end) break;
        const bx = u + bw / 2 + lean * 0.2, bz = z + 0.06 + rnd() * 0.05;
        books.push({ p: [bx, y + 0.04 + bh / 2, bz], s: [bw * 0.92, bh, 0.34], r: [0, 0, -lean], c: pick(COVERS) });
        if (!lean && rnd() < 0.35) books.push({ p: [bx, y + 0.04 + bh * 0.78, bz + 0.006], s: [bw * 0.94, 0.03, 0.34], c: 0x9a7a3e });
        u += bw + lean * 0.5;
      }
    }
  };
  for (const x of [-9.4, -7.3, -5.2, -3.1, -1.0, 4.6, 6.7, 8.8]) bookcase(x, 2.1);
  many(scene, new BoxGeometry(1, 1, 1), boards);
  many(scene, new BoxGeometry(1, 1, 1), books, { roughness: 0.75 });
  const ladder = group(scene, -4.1, 0, -3.35, -0.17, 0.06, 0);
  for (const x of [-0.26, 0.26]) box(ladder, 0.07, 4.9, 0.07, mat(0x5a3e2c), x, 2.4, 0);
  for (let i = 0; i < 9; i++) box(ladder, 0.5, 0.05, 0.06, mat(0x4e3526), 0, 0.4 + i * 0.5, 0);
}

// ---------- the hearth: a bronze bowl on a stone foot ----------

function addHearth({ scene, mat, steel, cyl, torus, makeFire }: Stage, { brass }: Things) {
  cyl(scene, 0.62, 0.74, 0.16, 8, mat(0x6b5a60), 0, 0.08, 0);
  cyl(scene, 0.62, 0.36, 0.2, 10, steel(0x9a6a34), 0, 0.26, 0);
  torus(scene, 0.62, 0.04, 5, 10, brass, 0, 0.36, 0, PI / 2);
  cyl(scene, 0.07, 0.08, 0.95, 6, mat(0x3b2418), 0, 0.4, 0, PI / 2, 0.8, 1.3);
  cyl(scene, 0.07, 0.08, 0.95, 6, mat(0x4a2c1e), 0, 0.4, 0, PI / 2, -0.96, -1.3);
  makeFire({
    y: 0.38, light: 0xff9245, power: 4.3, pool: "255,150,80", poolY: 0.05, poolSize: 6.6, poolAlpha: 0.5, coal: 0xff6a20,
    flames: [0xe8502a, 0xff9436, 0xfff0b0, 0xf06a2a, 0xff9a3c], ember: 0xffc070,
    bias: -0.002, // three now lets it grow with the distance: at -0.004 the window's frame, near the wall, lost its shadow
  });
}

// ---------- books ----------

function addBooks({ scene, mat, group, box, cyl, reg }: Stage, { tome, page, brass }: Things) {
  // the pile the mage sits on
  tome(scene, 0.86, 0.13, 0.7, 0x6f3148, -1.56, 0.03, 0.05, 0.15);
  tome(scene, 0.78, 0.1, 0.64, 0x2f5a4c, -1.54, 0.16, 0.05, -0.2);
  tome(scene, 0.74, 0.14, 0.6, 0x8a6a2c, -1.57, 0.26, 0.05, 0.08);
  // a pile to read, front right, and a satchel (the hatchling takes its place)
  tome(scene, 0.62, 0.12, 0.46, 0x2d4570, 1.95, 0.03, 1.05, 0.5);
  tome(scene, 0.54, 0.1, 0.42, 0x7d2a2a, 1.97, 0.15, 1.03, 0.2);
  tome(scene, 0.5, 0.08, 0.36, 0x8a6a2c, 1.93, 0.25, 1.06, 0.8);
  const satchel = reg(group(scene, -2.62, 0.02, 1.05, 0, 0.5, 0), 1, 49);
  box(satchel, 0.5, 0.34, 0.2, mat(0x7a5030), 0, 0.18, 0);
  box(satchel, 0.52, 0.2, 0.22, mat(0x8f6038), 0, 0.28, 0.01);
  box(satchel, 0.07, 0.1, 0.03, brass, 0, 0.19, 0.13);
  cyl(satchel, 0.045, 0.045, 0.5, 6, page, 0.1, 0.42, -0.02, 0, 0, 1.2);
}

// ---------- levels 5 to 50 ----------

// 5: candles that float
function addCandles({ scene, mat, unlit, group, cyl, cone, halo, noise, reg, anim }: Stage) {
  const all = reg(group(scene), 5), wax = mat(0xf0e2c0, { emissive: 0x7a4a1c }), flame = unlit(0xffd070);
  [
    [-4.3, 2.5, -1.9], [-3.3, 3.2, -2.6], [-2.3, 2.75, -1.6], [-1.5, 3.5, -2.9], [-0.7, 2.9, -2.4], [0.5, 3.45, -2.2],
    [1.2, 2.75, -3.2], [3.5, 3.1, -2.6], [4.1, 2.4, -2.0], [2.6, 3.35, -1.4], [-5.2, 3.5, -3.2], [-3.0, 2.1, -3.1],
  ].forEach(([x, y, z], i) => {
    const g = group(all, x, y, z), h = 0.2 + (i % 3) * 0.07;
    cyl(g, 0.045, 0.05, h, 6, wax).castShadow = false;
    const f = cone(g, 0.032, 0.12, 5, flame, 0, h / 2 + 0.08, 0);
    halo(g, CANDLE, 0.55, 0.62, 0, h / 2 + 0.08, 0);
    anim.push((t) => {
      g.position.y = y + Math.sin(t * 0.7 + i * 1.9) * 0.07;
      f.scale.y = 1 + noise(t * 3, i) * 0.25;
    });
  });
}

// 10: a cauldron over the bowl
function addCauldron({ scene, unlit, group, cyl, ball, torus, seg, path, halo, reg, anim }: Stage, { iron }: Things) {
  const g = reg(group(scene), 10), brew = unlit(0x7be08a);
  for (const [x, z] of [[-0.95, 0.35], [0.95, 0.35], [0, -1.0]]) seg(g, [x, 0, z], [x * -0.06, 2.25, z * -0.06], 0.055, iron);
  [2.1, 1.95, 1.83].forEach((y, i) => torus(g, 0.045, 0.014, 4, 6, iron, 0, y, 0, 0, i % 2 ? PI / 2 : 0, 0));
  const pot = group(g, 0, 1.5, 0);
  cyl(pot, 0.29, 0.31, 0.16, 10, iron, 0, 0.12, 0);
  cyl(pot, 0.31, 0.17, 0.2, 10, iron, 0, -0.06, 0);
  torus(pot, 0.3, 0.03, 4, 10, iron, 0, 0.2, 0, PI / 2);
  cyl(pot, 0.26, 0.26, 0.02, 10, brew, 0, 0.2, 0);
  halo(pot, "120,240,140", 0.35, 1.0, 0, 0.28, 0);
  path(pot, [[-0.29, 0.18, 0], [0, 0.36, 0], [0.29, 0.18, 0]], 0.02, iron);
  const bubbles = Array.from({ length: 5 }, () => ball(pot, 0.04, brew, 0, 0, 0, 6, 4));
  anim.push((t) => bubbles.forEach((b, i) => {
    const k = (t * 0.45 + i * 0.21) % 1;
    b.position.set(Math.sin(i * 2.4) * 0.15, 0.2 + k * 0.5, Math.cos(i * 2.4) * 0.15);
    b.scale.setScalar((1 - k) * (0.6 + (i % 3) * 0.3));
  }));
}

// 15: a lectern, and a quill that writes by itself
function addLectern({ scene, mat, unlit, group, box, cyl, cone, torus, seg, halo, reg, anim }: Stage, { oak, darkOak, page, brass, openBook }: Things) {
  const g = reg(group(scene, 2.95, 0, -1.2, 0, -0.45, 0), 15);
  cyl(g, 0.3, 0.36, 0.1, 6, darkOak, 0, 0.05, 0);
  cyl(g, 0.07, 0.1, 1.05, 6, oak, 0, 0.6, 0);
  torus(g, 0.11, 0.03, 4, 8, brass, 0, 0.75, 0, PI / 2);
  const top = group(g, 0, 1.2, 0, 0.5, 0, 0);
  box(top, 0.95, 0.06, 0.66, oak);
  box(top, 0.95, 0.08, 0.05, darkOak, 0, 0.05, 0.33);
  openBook(top, 0.52, 0.4, 0x7d2a2a, 0, 0.12, 0, 0, PI / 2, 0);
  for (let i = 0; i < 5; i++) { // the lines written, the last one shorter
    for (const x of [-0.2, 0.2]) box(top, i === 4 ? 0.16 : 0.24, 0.004, 0.018, mat(0x4a3426), x, 0.23, -0.16 + i * 0.075, 0, 0, x > 0 ? 0.28 : -0.28);
  }
  const quill = group(top, 0.2, 0.22, 0);
  seg(quill, [0, 0, 0], [0.1, 0.34, -0.05], 0.015, page);
  [0.14, 0.22, 0.3].forEach((k, i) => box(quill, 0.1 - i * 0.015, 0.1, 0.01, mat(0x7fc4d8), 0.05 + k * 0.25, k + 0.05, -0.04, 0, 0, -0.35));
  halo(quill, MAGIC, 0.4, 0.4, 0.05, 0.1, 0);
  anim.push((t) => {
    const k = (t * 0.22) % 1, line = Math.floor(t * 0.22) % 5;
    quill.position.set(0.09 + k * 0.22, 0.2 + k * 0.06 + Math.abs(Math.sin(t * 9)) * 0.012, -0.16 + line * 0.075);
    quill.rotation.z = Math.sin(t * 9) * 0.07;
  });
  const candle = group(g, 0.62, 0, 0.1);
  cyl(candle, 0.02, 0.1, 0.9, 6, brass, 0, 0.45, 0);
  cyl(candle, 0.07, 0.07, 0.02, 8, brass, 0, 0.91, 0);
  cyl(candle, 0.035, 0.035, 0.18, 6, page, 0, 1.0, 0);
  cone(candle, 0.03, 0.11, 5, unlit(0xffd070), 0, 1.14, 0);
  halo(candle, CANDLE, 0.5, 0.55, 0, 1.14, 0);
}

// 20: a crystal ball (and the cloak of stars, worn)
function addCrystalBall({ scene, mat, unlit, group, cyl, ball, torus, halo, reg, anim }: Stage, { brass }: Things) {
  const g = reg(group(scene, 1.95, 0, -0.35), 20), orb = unlit(0xb39cff);
  cyl(g, 0.36, 0.42, 0.62, 8, mat(0x4b2d6b), 0, 0.32, 0);
  cyl(g, 0.4, 0.4, 0.04, 8, mat(0x65408c), 0, 0.64, 0);
  torus(g, 0.4, 0.018, 4, 8, brass, 0, 0.64, 0, PI / 2);
  cyl(g, 0.1, 0.17, 0.1, 6, brass, 0, 0.71, 0);
  ball(g, 0.21, orb, 0, 0.94, 0, 12, 9);
  halo(g, "190,150,255", 0.6, 1.1, 0, 0.94, 0.1);
  const mist = [0, 1].map(() => {
    const m = halo(g, "255,255,255", 0.75, 0.2, 0, 0.94, 0.2);
    m.material.depthTest = false; // it floats inside the ball
    return m;
  });
  anim.push((t) => {
    mist.forEach((m, i) => m.position.set(Math.sin(t * 0.8 + i * 3) * 0.1, 0.94 + Math.cos(t * 1.1 + i * 2) * 0.08, 0.2));
    orb.color.setRGB(0.42 + Math.sin(t * 0.6) * 0.1, 0.3, 0.95);
  });
}

// 25: an owl on its perch
function addOwl({ scene, mat, unlit, group, box, cyl, cone, rock, torus, reg, anim }: Stage, { oak, darkOak, brass }: Things) {
  const g = reg(group(scene, -3.35, 0, -1.2, 0, -0.75, 0), 25), down = mat(0xd9cbb2), feather = mat(0x9a7d5c);
  cyl(g, 0.3, 0.36, 0.08, 7, darkOak, 0, 0.04, 0);
  cyl(g, 0.045, 0.06, 1.55, 6, oak, 0, 0.8, 0);
  box(g, 0.08, 0.08, 0.95, oak, 0, 1.58, 0);
  for (const z of [0.42, -0.42]) torus(g, 0.07, 0.015, 4, 8, brass, 0, 1.47, z, 0, PI / 2, 0);
  const owl = group(g, 0, 1.62, 0);
  rock(owl, 0.22, down, 0.02, 0.24, 0, 0.9, 1.25, 0.95);
  for (const z of [0.19, -0.19]) box(owl, 0.22, 0.4, 0.07, feather, -0.05, 0.22, z, 0, 0, -0.15);
  box(owl, 0.07, 0.3, 0.2, feather, -0.2, 0.02, 0, 0, 0, -0.3);
  for (let i = 0; i < 3; i++) box(owl, 0.02, 0.03, 0.07, feather, 0.2, 0.14 + i * 0.08, ((i % 2) - 0.5) * 0.1);
  const head = group(owl, 0.02, 0.56, 0);
  box(head, 0.28, 0.26, 0.34, down);
  for (const z of [0.085, -0.085]) {
    box(head, 0.03, 0.15, 0.14, mat(0xf2e8d4), 0.145, 0.01, z);
    box(head, 0.03, 0.085, 0.085, unlit(0xffc03a), 0.16, 0.01, z);
    box(head, 0.03, 0.045, 0.045, mat(0x120c0a), 0.172, 0.01, z);
    cone(head, 0.055, 0.15, 4, feather, -0.01, 0.19, z * 1.5, z * 3, 0, 0);
  }
  cone(head, 0.035, 0.1, 4, mat(0xc98a2c), 0.18, -0.05, 0, 0, 0, -2.4);
  // It looks over one shoulder, then the other, and now and then down.
  anim.push((t) => {
    const side = Math.sin(t * 0.45), turned = Math.max(0, Math.min(1, (Math.abs(side) - 0.55) * 8));
    head.rotation.y = Math.sign(side) * turned * 0.85;
    head.rotation.x = Math.max(0, Math.min(1, (Math.sin(t * 0.45 + 2) - 0.85) * 12)) * 0.22;
  });
}

// 30: a circle of runes, turning round the bowl
function addRunes({ scene, glowing, put, group, reg, anim, state }: Stage) {
  const g = reg(group(scene, 0, 0.045, 0), 30), light = glowing(0x58c8ff, 0.75);
  for (const [inner, outer] of [[1.0, 1.03], [1.44, 1.48]]) put(g, new Mesh(new RingGeometry(inner, outer, 48), light), 0, 0, 0, -PI / 2);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * PI * 2, rune = group(g, Math.cos(a) * 1.23, 0, Math.sin(a) * 1.23, 0, -a, 0);
    const strokes = [
      [0, 0, 0.05, 0.22, 0],
      [0.04, 0.04 * ((i % 3) - 1), 0.035, 0.15, 0.8],
      [-0.04, -0.04 * (i % 2), 0.035, 0.13, i % 2 ? -0.8 : 1.57],
    ];
    for (const [x, z, w, h, turn] of strokes) put(rune, new Mesh(new PlaneGeometry(w, h), light), x, 0, z, -PI / 2, 0, turn);
  }
  anim.push((t) => {
    g.rotation.y = t * 0.12;
    light.opacity = (state.pose === "victory" ? 0.95 : 0.6) + Math.sin(t * 1.1) * 0.15;
  });
}

// 35: books on the wing (and midnight robes, worn)
function addFlyingBooks({ scene, group, reg, anim }: Stage, { flyer, flap }: Things) {
  const g = reg(group(scene), 35);
  [0x7d2a2a, 0x2d4570, 0x2f5a4c, 0x8a6a2c].forEach((hex, i) => {
    const b = flyer(g, hex, 1.15);
    anim.push((t) => {
      const a = t * 0.28 + (i * PI) / 2;
      b.position.set(-2.9 + Math.cos(a) * 1.5, 2.75 + Math.sin(t * 0.9 + i * 2) * 0.16 + i * 0.1, -2.3 + Math.sin(a) * 0.8);
      b.rotation.y = -a - PI / 2;
      b.rotation.z = 0.15;
      flap(b, 0.15 + Math.sin(t * 6 + i) * 0.5);
    });
  });
}

// 40: the alchemist's bench
function addBench({ scene, mat, unlit, group, box, cyl, cone, ball, path, halo, reg, anim }: Stage, { oak, darkOak, brass }: Things) {
  const g = reg(group(scene, 1.55, 0, -3.55, 0, -0.08, 0), 40);
  const liquid = (hex: number) => unlit(hex, { transparent: true, opacity: 0.92 }), glass = mat(0xcfe2e6, { transparent: true, opacity: 0.6 });
  box(g, 1.95, 0.08, 0.7, oak, 0, 0.92, 0);
  box(g, 1.85, 0.1, 0.6, darkOak, 0, 0.83, 0);
  for (const [x, z] of [[-0.88, 0.26], [0.88, 0.26], [-0.88, -0.26], [0.88, -0.26]]) box(g, 0.1, 0.85, 0.1, darkOak, x, 0.42, z);
  const flask = (x: number, z: number, r: number, hex: number, rgb: string) => {
    ball(g, r, liquid(hex), x, 0.97 + r, z, 8, 6);
    cyl(g, r * 0.32, r * 0.36, r * 1.3, 6, glass, x, 0.97 + r * 2.35, z);
    halo(g, rgb, 0.5, r * 6, x, 0.97 + r, z + 0.05);
  };
  flask(-0.72, 0.05, 0.15, 0xff5a8a, "255,90,140");
  flask(-0.28, 0.12, 0.11, 0x5ad0ff, "90,208,255");
  flask(0.72, 0.02, 0.17, 0x74e36c, "116,227,108");
  // the still, over its small blue flame
  cyl(g, 0.02, 0.02, 0.85, 5, brass, 0.2, 1.38, -0.05);
  cyl(g, 0.14, 0.16, 0.03, 8, brass, 0.2, 0.98, -0.05);
  ball(g, 0.15, liquid(0xffb03a), 0.2, 1.5, 0, 8, 6);
  halo(g, "255,176,58", 0.5, 0.8, 0.2, 1.5, 0.05);
  cone(g, 0.04, 0.13, 5, unlit(0x7ab8ff), 0.2, 1.2, 0);
  path(g, [[0.2, 1.66, 0], [0.32, 1.84, 0], [0.55, 1.72, 0.01], [0.7, 1.42, 0.02]], 0.03, glass);
  const puffs = Array.from({ length: 4 }, () => halo(g, "220,200,255", 0.28, 0.3));
  anim.push((t) => puffs.forEach((p, i) => {
    const k = (t * 0.25 + i / 4) % 1;
    p.position.set(-0.72 + Math.sin(t + i * 2) * 0.06, 1.45 + k * 0.9, 0.05);
    p.scale.setScalar(0.2 + k * 0.4);
    p.material.opacity = 1 - k;
  }));
}

// 45: a brass orrery, hung from the roof
function addOrrery({ scene, mat, unlit, group, cyl, ball, torus, halo, reg, anim }: Stage, { brass }: Things) {
  const g = reg(group(scene, -0.35, 3.05, -1.5), 45);
  cyl(g, 0.015, 0.015, 4, 5, brass, 0, 2, 0);
  ball(g, 0.2, unlit(0xffd070), 0, 0, 0, 10, 8);
  halo(g, "255,205,110", 0.75, 1.3);
  const tilt = group(g, 0, 0, 0, 0.28, 0, 0.12);
  const planets = [[0.45, 0x9fb7c9, 0.06, 1.1], [0.72, 0x4f9d8c, 0.09, 0.7], [1.02, 0xc0563a, 0.08, 0.45], [1.36, 0xd8b070, 0.14, 0.28]];
  planets.forEach(([far, hex, size, speed], i) => {
    torus(tilt, far, 0.011, 4, 40, brass, 0, 0, 0, PI / 2).castShadow = false;
    const arm = group(tilt);
    ball(arm, size, mat(hex, { emissive: hex, emissiveIntensity: 0.35 }), far, 0, 0, 9, 7);
    if (i === 3) torus(arm, 0.22, 0.018, 4, 18, brass, far, 0, 0, 1.2, 0.2, 0); // the one with a ring
    anim.push((t) => { arm.rotation.y = t * speed + i * 1.7; });
  });
}

// 50: a dragon hatchling on its hoard of books
function addDragon({ scene, mat, unlit, group, solid, box, cone, rock, seg, path, halo, reg, anim }: Stage, { tome }: Things) {
  const g = reg(group(scene, -3.4, 0, 1.15, 0, -0.35, 0), 50);
  const hide = mat(0x2f9c8a), belly = mat(0xd9c98a), fin = mat(0x1f6f74), horn = mat(0xe6d7b4), ink = mat(0x10302e), amber = unlit(0xffc24a);
  tome(g, 0.95, 0.13, 0.7, 0x7d2a2a, 0, 0.02, 0, 0.12);
  tome(g, 0.86, 0.12, 0.62, 0x2d4570, 0.02, 0.15, 0, -0.16);
  const dragon = group(g, 0, 0.27, 0), body = rock(dragon, 0.26, hide, -0.06, 0.25, 0, 0.95, 1.15, 0.9);
  box(dragon, 0.08, 0.34, 0.24, belly, 0.17, 0.24, 0, 0, 0, -0.1);
  for (const k of [1, -1]) { // legs
    rock(dragon, 0.14, hide, 0, 0.1, k * 0.21, 1.3, 0.8, 0.8);
    box(dragon, 0.14, 0.05, 0.1, horn, 0.2, 0.025, k * 0.22);
    path(dragon, [[0.1, 0.3, k * 0.12], [0.24, 0.16, k * 0.12], [0.24, 0.02, k * 0.12]], 0.075, hide);
  }
  // the tail, curled round to the front, and the neck
  path(dragon, [[-0.22, 0.12, 0], [-0.52, 0.08, 0.14], [-0.5, 0.07, 0.4], [-0.16, 0.06, 0.5], [0.16, 0.07, 0.46]], [0.17, 0.13, 0.1, 0.075], hide);
  cone(dragon, 0.1, 0.18, 4, fin, 0.25, 0.08, 0.45, 0, 0, -PI / 2);
  path(dragon, [[0.02, 0.45, 0], [0.1, 0.64, 0], [0.08, 0.8, 0]], [0.18, 0.15], hide);
  for (const [x, y] of [[-0.2, 0.44], [-0.1, 0.6], [-0.06, 0.76]]) cone(dragon, 0.05, 0.13, 4, horn, x, y, 0, 0, 0, 0.9);
  const head = group(dragon, 0.13, 0.9, 0, 0, -0.3, 0);
  box(head, 0.28, 0.23, 0.28, hide, 0, 0.02, 0);
  box(head, 0.2, 0.13, 0.2, hide, 0.22, -0.02, 0);
  box(head, 0.34, 0.04, 0.18, belly, 0.13, -0.1, 0);
  for (const k of [1, -1]) { // horn, eye, nostril and ear
    seg(head, [-0.08, 0.12, k * 0.09], [-0.28, 0.3, k * 0.13], 0.05, horn);
    box(head, 0.1, 0.1, 0.02, amber, 0.06, 0.05, k * 0.145);
    box(head, 0.03, 0.1, 0.02, ink, 0.07, 0.05, k * 0.152);
    box(head, 0.02, 0.08, 0.07, amber, 0.145, 0.07, k * 0.09);
    box(head, 0.02, 0.08, 0.025, ink, 0.152, 0.07, k * 0.09);
    box(head, 0.02, 0.025, 0.025, ink, 0.322, 0.01, k * 0.05);
    cone(head, 0.07, 0.17, 4, fin, -0.08, 0.02, k * 0.2, k * 1.3, 0, 0);
  }
  const wings = [1, -1].map((k) => {
    const wing = group(dragon, -0.12, 0.42, k * 0.14);
    const root = [0, 0, 0], elbow = [-0.14, 0.42, k * 0.26], tip = [-0.5, 0.5, k * 0.42], middle = [-0.5, 0.12, k * 0.36], low = [-0.22, -0.1, k * 0.14];
    path(wing, [root, elbow, tip], [0.05, 0.035], hide);
    seg(wing, elbow, middle, 0.025, hide);
    const skin = new BufferGeometry();
    skin.setAttribute("position", new Float32BufferAttribute([root, elbow, middle, elbow, tip, middle, root, middle, low].flat(), 3));
    skin.computeVertexNormals();
    wing.add(solid(skin, mat(0x2a8a86, { side: DoubleSide })));
    return wing;
  });
  const smoke = Array.from({ length: 3 }, () => halo(head, "255,170,90", 0.6, 0.1));
  anim.push((t) => {
    const breath = Math.sin(t * 1.5), flutter = Math.sin(t * 0.6) > 0.9 ? Math.sin(t * 14) * 0.18 : 0;
    body.scale.y = 1.15 + breath * 0.03;
    head.rotation.y = -0.3 + Math.sin(t * 0.5) * 0.35;
    head.rotation.x = Math.sin(t * 0.37) * 0.14;
    wings.forEach((wing, i) => { wing.rotation.x = (i ? -1 : 1) * (0.05 + breath * 0.05 + flutter); });
    smoke.forEach((p, i) => {
      const u = Math.min(1, ((t * 0.207 + i * 0.07) % 1) * 3);
      p.position.set(0.36 + u * 0.3, u * 0.2, 0);
      p.scale.setScalar(0.06 + u * 0.2);
      p.material.opacity = 1 - u;
    });
  });
}

// ---------- the mage ----------

function addMage(stage: Stage, { page, brass, crystal, tome, openBook, flyer, flap, makeStaff }: Things, restingStaff: Staff) {
  const { scene, mat, own, unlit, put, group, box, cyl, cone, halo, reg, anim, state, person, eyes, makeSparks, makeRing } = stage;
  // Their own, as the level changes their colours.
  const robe = own(0x6660a8), darkRobe = own(0x4c4788), trim = own(0x8d7a4a), beard = own(0x6a4b36);
  const skin = mat(0xd09a72), shoe = mat(0x3a2418), dark = mat(0x1a100c), star = unlit(0xffe08a), cloak = mat(0x2c2360);
  const gem = (p: Object3D, r: number, m: Solid, x = 0, y = 0, z = 0) => put(p, new Mesh(new OctahedronGeometry(r, 0), m), x, y, z);
  // x, y, z and, if not the usual, the size.
  const stars = (p: Object3D, list: readonly At[]) => {
    for (const [x, y, z, r = 0.028] of list) gem(p, r, star, x, y, z).scale.z = 0.4;
  };
  const me = person({
    tunic: robe, sleeve: robe, cuff: darkRobe, skin, belt: mat(0x5a3a22), buckle: brass,
    head(p) {
      box(p, 0.34, 0.34, 0.34, skin, 0, 0.17, 0);
      eyes(p, dark);
      box(p, 0.08, 0.08, 0.07, skin, 0.2, 0.13, 0);
      for (const z of [0.085, -0.085]) box(p, 0.05, 0.03, 0.1, beard, 0.18, 0.255, z);
      box(p, 0.1, 0.26, 0.37, beard, -0.14, 0.2, 0);
      reg(box(p, 0.37, 0.1, 0.37, beard, -0.01, 0.36, 0), 1, 9); // hair, until the hat
      // the beard grows longer
      box(p, 0.12, 0.12, 0.35, beard, 0.14, 0.03, 0);
      box(p, 0.09, 0.14, 0.22, beard, 0.17, -0.08, 0);
      reg(box(p, 0.08, 0.2, 0.17, beard, 0.19, -0.2, 0), 20);
      reg(cone(p, 0.09, 0.24, 4, beard, 0.2, -0.38, 0, PI, PI / 4, 0), 35);
      const hat = reg(group(p, -0.01, 0.33, 0, 0, 0, 0.07), 10);
      cyl(hat, 0.4, 0.42, 0.04, 10, darkRobe);
      cyl(hat, 0.16, 0.25, 0.28, 8, robe, 0, 0.15, 0);
      cyl(hat, 0.255, 0.265, 0.07, 8, trim, 0, 0.05, 0);
      const tip = group(hat, 0, 0.28, 0, 0, 0, 0.35);
      cyl(tip, 0.08, 0.165, 0.22, 7, robe, 0, 0.09, 0);
      cone(tip, 0.085, 0.26, 6, robe, -0.035, 0.29, 0, 0, 0, 0.45);
      const starry = reg(group(hat), 35);
      stars(starry, [[0.1, 0.18, 0.18, 0.045], [-0.1, 0.22, 0.17, 0.035], [0.2, 0.2, 0.04, 0.04], [0.02, 0.32, 0.12, 0.03]]);
      gem(starry, 0.05, crystal, 0.26, 0.06, 0);
    },
    torso(p, h, seated) {
      box(p, 0.06, h, 0.1, trim, 0.18, h / 2, 0);
      const collar = reg(group(p), 10);
      box(collar, 0.44, 0.1, 0.62, darkRobe, 0, h * 0.97, 0);
      box(collar, 0.46, 0.035, 0.64, trim, 0, h * 0.88, 0);
      const cape = reg(group(p), 20), length = seated ? 0.98 : 1.36;
      box(cape, 0.06, length, 0.66, cloak, -0.25, h - length / 2, 0, 0, 0, -0.04);
      for (const z of [0.34, -0.34]) box(cape, 0.22, length * 0.8, 0.04, cloak, -0.15, h - length * 0.42, z);
      box(cape, 0.42, 0.12, 0.7, cloak, -0.06, h, 0);
      box(cape, 0.05, 0.08, 0.08, brass, 0.17, h * 0.96, 0);
      stars(cape, [[-0.2, h * 0.8, 0.365], [-0.1, h * 0.5, 0.365, 0.036], [-0.21, h * 0.28, 0.365, 0.024], [-0.12, h * 0.05, 0.365, 0.03]]);
    },
    seatedLegs(p) {
      box(p, 0.64, 0.2, 0.5, robe, 0.24, 0.45, 0);
      box(p, 0.22, 0.42, 0.5, darkRobe, 0.5, 0.25, 0, 0, 0, 0.1);
      box(p, 0.24, 0.05, 0.53, trim, 0.53, 0.07, 0);
      for (const z of [0.13, -0.13]) box(p, 0.24, 0.1, 0.16, shoe, 0.66, 0.06, z);
    },
    standingLegs(p) {
      cyl(p, 0.27, 0.37, 0.84, 8, robe, 0, 0.46, 0);
      cyl(p, 0.375, 0.385, 0.06, 8, trim, 0, 0.07, 0);
      for (const z of [0.12, -0.12]) box(p, 0.24, 0.09, 0.16, shoe, 0.3, 0.02, z);
    },
  });

  // resting: reading; day complete: the book shut, a light in the raised hand
  const reading = openBook(me.fwd, 0.36, 0.28, 0x7d2a2a, 0.62, 0.45, 0, 0, 0, 0.42);
  tome(me.cheer, 0.3, 0.08, 0.4, 0x7d2a2a, 0.5, 0.02, -0.02, 0);
  const spark = group(me.raised, 0.7, 0.72, 0.2);
  gem(spark, 0.075, unlit(0xfff3c4));
  halo(spark, "255,225,150", 0.9, 1.15);
  const motes = Array.from({ length: 8 }, (_, i) => gem(spark, 0.03, i % 2 ? star : crystal));

  // boss: the staff high, off the floor, with the books of the room round the mage
  me.arm(me.sChest, -0.31, [[0, 0.54, -0.31], [0.14, 0.34, -0.5], [0.34, 0.44, -0.66]], [0.4, 0.48, -0.7]);
  const palm = halo(me.sChest, MAGIC, 0.8, 0.5, 0.46, 0.52, -0.74);
  const armDown = group(me.sChest);
  me.arm(armDown, 0.31, [[0, 0.54, 0.31], [0.08, 0.28, 0.48], [0.24, 0.24, 0.62]], [0.28, 0.25, 0.65]);
  makeStaff(armDown, 0.3, -0.86, 0.68);
  const armUp = group(me.sChest, 0, 0.54, 0.31); // turns at the shoulder
  me.arm(armUp, 0, [[0, 0, 0], [0.1, 0.08, 0.28], [0.18, 0.36, 0.46]], [0.18, 0.43, 0.48]);
  const highStaff = makeStaff(armUp, 0.18, -0.52, 0.48);
  const sparks = makeSparks(0x8fe0ff, 44, 0.1), gold = makeSparks(0xffd76a, 20, 0.09), ring = makeRing(0x6aa8ff);
  const orbit = group(scene, -1.0, 0, 0.35);
  const orbiters = [0x7d2a2a, 0x2d4570, 0x8a6a2c, 0x2f5a4c, 0x5a3268].map((hex) => flyer(orbit, hex, 0.95));

  anim.push((t) => {
    const { pose, poseT: u } = state;
    me.head.rotation.z = pose === "rest" ? -0.16 : 0.1;
    me.head.rotation.y = pose === "rest" ? Math.sin(t * 0.8) * 0.06 : 0;
    reading.wings[0].rotation.x = -0.28 - Math.max(0, Math.sin(t * 0.5) - 0.93) * 6; // now and then a page is turned
    restingStaff.glow.material.opacity = 0.75 + Math.sin(t * 1.4) * 0.25;
    if (pose === "cheer") {
      me.raised.rotation.z = 0.05 + Math.sin(u * 10) * 0.1;
      spark.scale.setScalar(Math.min(1, u * 5) * (1 + Math.sin(u * 12) * 0.12));
      motes.forEach((m, i) => {
        const a = u * 3 + (i * PI) / 4, r = 0.16 + Math.min(0.2, u * 0.4);
        m.position.set(Math.cos(a) * r, Math.sin(a) * r, Math.sin(a) * 0.1);
        m.rotation.y = u * 4;
      });
    }
    if (pose === "victory") {
      const up = Math.min(1, u / 0.5);
      me.standing.position.y = up * (0.34 + Math.sin(u * 2.6) * 0.06);
      me.standing.rotation.y = -0.75 + Math.sin(u * 1.3) * 0.08;
      armUp.rotation.z = Math.sin(u * 4) * 0.06;
      highStaff.glow.scale.setScalar(1.7 + Math.sin(u * 9) * 0.35);
      orbiters.forEach((b, i) => {
        const a = u * 2.1 + (i * PI * 2) / 5, r = 0.4 + up * 0.75;
        b.position.set(Math.cos(a) * r, 0.7 + up * 0.5 + Math.sin(u * 2 + i * 1.3) * 0.35, Math.sin(a) * r);
        b.rotation.y = -a - PI / 2;
        flap(b, 0.15 + Math.sin(u * 12 + i) * 0.55);
      });
      sparks.at([-1.4, 2.85, 1.05], 0.7, 0.2, (offset) => (u + offset) % 1.1);
      gold.at([0, 0.9, 0], 1, 1.5, (offset) => (u + offset) % 1.4);
      ring.at((u % 1.4) / 1.4);
    } else {
      me.standing.position.y = 0;
      me.standing.rotation.y = -0.75;
    }
    me.body.position.y = pose === "stand" ? Math.min(0, -0.2 + u * 0.8) : 0; // getting up
  });

  return {
    dress(level: number) {
      const grand = level >= 35;
      robe.color.set(grand ? 0x2b3f9c : 0x6660a8);
      darkRobe.color.set(grand ? 0x1e2d78 : 0x4c4788);
      trim.color.set(grand ? 0xf0bc4a : 0x8d7a4a);
      trim.metalness = grand ? 0.35 : 0;
      trim.roughness = grand ? 0.45 : 0.9;
      beard.color.set(grand ? 0xe9e4dc : level >= 20 ? 0x9b9088 : 0x6a4b36);
    },
    onPose(pose: Pose) {
      const sits = pose === "rest" || pose === "cheer", won = pose === "victory";
      me.seated.visible = restingStaff.visible = sits;
      me.standing.visible = !sits;
      me.fwd.visible = pose === "rest";
      me.cheer.visible = pose === "cheer";
      armDown.visible = pose === "stand";
      armUp.visible = palm.visible = won;
      sparks.pts.visible = gold.pts.visible = ring.o.visible = orbit.visible = won;
    },
  };
}
