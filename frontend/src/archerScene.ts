// The archer's scene: an elven glade at night, a bow and a fire of birch. Ported from its three r149 prototype as it
// was (docs/superpowers/specs/2026-12-18-hero-classes-design.md) onto the shared stage (stage.ts). Every level's
// things are built once, in the prototype's order: the seeded randoms follow it.
import {
  AdditiveBlending, AmbientLight, BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, ConeGeometry, DirectionalLight, Fog,
  type Group, HemisphereLight, IcosahedronGeometry, Mesh, NormalBlending, type Object3D, OctahedronGeometry, PointLight, Points,
  PointsMaterial, Shape, ShapeGeometry, Vector2, Vector3,
} from "three";
import { LIGHT } from "./campKit";
import type { ClassScene, Pose } from "./classScene";
import { createStage, finish, type Item, type Place, type Solid, type Stage } from "./stage";

const PI = Math.PI;
const LEAVES = [0x3d5e34, 0x486b38, 0x55783c, 0x35542f];

type Bow = Group & { pull(distance: number): void }; // a bow in the xy plane; pull draws the string back
type Things = ReturnType<typeof createThings>;
type Resting = ReturnType<typeof addBowAndArrows>;

export function buildArcherScene(): ClassScene {
  const stage = createStage();
  const { scene, sky } = stage;
  scene.fog = new Fog(0x1b3a3c, 11, 44);
  sky([[-0.1, 0x4d7a76], [0.05, 0x35605f], [0.16, 0x1d4046], [0.4, 0x10262f], [1, 0x0a1820]], [10.5, 8.8, -45, 2.1], 0xf2f3e2, "214,240,226");
  const things = createThings(stage);
  const lampLight = addLights(stage);
  addWood(stage, things);
  addTrees(stage, things);
  addCanopy(stage, things);
  addFireflies(stage, things);
  addFire(stage, things);
  addSeat(stage, things);
  const resting = addBowAndArrows(stage, things);

  addShelter(stage, things);
  addKettle(stage, things);
  addTarget(stage, things);
  addLanterns(stage, things);
  addFox(stage);
  addMoonGate(stage, things);
  addHarp(stage, things);
  addBench(stage, things);
  addHall(stage, things);
  addStag(stage);

  const archer = addArcher(stage, things, resting);
  return finish(stage, {
    dress(level) {
      archer.dress(level);
      lampLight.intensity = level >= 20 ? 0.55 * LIGHT : 0;
    },
    onPose: archer.onPose,
  });
}

// What the glade, the levels and the archer share: the seeded randoms, materials, and the bow, arrows and quiver.
function createThings({ mat, own, steel, put, solid, group, box, cyl, cone, seg, path, seeded, UP }: Stage) {
  const rnd = seeded(5); // the wood, then the canopy, the grass, the fireflies and the shelter
  const pick = (from: readonly number[]) => from[Math.floor(rnd() * from.length)];
  const bark = mat(0x3d4442), darkBark = mat(0x303836), moss = mat(0x4d6b36), birch = mat(0xcfc6b2);
  const yew = mat(0x8a5a2e), darkYew = mat(0x5e3b20), silver = steel(0xb9c8cc), gold = steel(0xd9b04e);
  const cloth = mat(0x3f6b45), cord = mat(0xe8e4d4);
  const gem = (p: Object3D, r: number, m: Solid, x?: number, y?: number, z?: number) => put(p, solid(new OctahedronGeometry(r, 0), m), x, y, z);

  // ---------- bow and arrows ----------

  // Their own, as the level changes their colours.
  const bowWood = own(0x9a6532), tips = own(0xd8c9a0);
  // Lays o along a to b: as long as they are apart, and a little more.
  const stretch = (o: Object3D, a: Vector3, b: Vector3, more = 0) => {
    o.position.copy(a).add(b).multiplyScalar(0.5);
    o.scale.y = a.distanceTo(b) + more;
    o.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  };
  // A recurve bow, its back toward +x.
  const makeBow = (p: Object3D, ...at: Place): Bow => {
    const g = group(p, ...at);
    for (const k of [1, -1]) {
      path(g, [[0, 0, 0], [0.03, k * 0.22, 0], [-0.06, k * 0.5, 0], [-0.2, k * 0.72, 0]], [0.06, 0.05, 0.042], bowWood);
      path(g, [[-0.2, k * 0.72, 0], [-0.17, k * 0.84, 0]], 0.036, tips);
    }
    box(g, 0.075, 0.2, 0.07, mat(0x4a2f1e), 0, 0, 0);
    const strings = [1, -1].map(() => put(g, new Mesh(new BoxGeometry(0.012, 1, 0.012), cord)));
    const pull = (d: number) => strings.forEach((o, i) => stretch(o, new Vector3(-0.2, (i ? -1 : 1) * 0.76, 0), new Vector3(-0.2 - d, 0, 0)));
    pull(0);
    return Object.assign(g, { pull });
  };
  // An arrow along +x, its nock at 0.
  const makeArrow = (p: Object3D, length: number, at: Place, hex = 0xd8e0c8) => {
    const g = group(p, ...at);
    seg(g, [0, 0, 0], [length, 0, 0], 0.022, birch);
    cone(g, 0.035, 0.1, 4, silver, length + 0.04, 0, 0, 0, 0, -PI / 2);
    for (const a of [0, PI / 2]) box(g, 0.16, 0.085, 0.01, mat(hex), 0.1, 0, 0, a, 0, 0);
    return g;
  };
  const makeQuiver = (p: Object3D, ...at: Place) => {
    const g = group(p, ...at);
    cyl(g, 0.1, 0.075, 0.55, 7, mat(0x6b4426), 0, 0.28, 0);
    cyl(g, 0.108, 0.108, 0.05, 7, gold, 0, 0.53, 0);
    [[0.04, 0.02], [-0.04, 0.03], [0, -0.05], [0.02, 0.06]].forEach(([x, z], i) => {
      makeArrow(g, 0.3, [x, 0.84 - (i % 2) * 0.05, z, 0, i, -PI / 2], i % 2 ? 0x9fc07a : 0xd8e0c8);
    });
    return g;
  };

  return {
    rnd, pick, bark, darkBark, moss, birch, yew, darkYew, silver, gold, cloth, cord, gem, bowWood, tips, stretch, makeBow, makeArrow, makeQuiver,
  };
}

// ---------- lights ----------

// Returns the lanterns' own light, which comes with them.
function addLights({ scene, put }: Stage): PointLight {
  scene.add(new HemisphereLight(0x78b0a8, 0x33301e, 0.62 * LIGHT));
  scene.add(new AmbientLight(0x2c4a4a, 0.4 * LIGHT));
  put(scene, new DirectionalLight(0xa8dcd2, 0.5 * LIGHT), 9, 13, -12);
  put(scene, new DirectionalLight(0xffc694, 0.5 * LIGHT), 2, 4, 12);
  return put(scene, new PointLight(0xffd68a, 0, 13, 1.6), 1.2, 3.1, -1.8);
}

// ---------- the wood ----------

// The ground, the trunks fading into the mist (with a gap for the moon) and the mist.
function addWood({ scene, mat, unlit, put, solid, cyl, halo, anim }: Stage, { rnd }: Things) {
  put(scene, solid(new CircleGeometry(60, 40), mat(0x25301f)), 0, 0, 0, -PI / 2).castShadow = false;
  // z, how many, colour, radius at the top and at the foot
  const layers = [[-30, 18, 0x3f6b69, 0.55, 0.9], [-21, 16, 0x2c5152, 0.55, 0.8], [-14, 13, 0x1d3a3c, 0.5, 0.7]];
  layers.forEach(([z0, count, hex, top, foot], k) => {
    const m = unlit(hex, { fog: false });
    for (let i = 0; i < count; i++) {
      const x = (i - count / 2 + 0.5) * (k === 2 ? 2.7 : 3.0) + (rnd() - 0.5) * 2, z = z0 + rnd() * 3, a = 0.6 + rnd() * 0.5, b = 0.7 + rnd() * 0.6;
      const tilt = (rnd() - 0.5) * 0.06, moonX = 1.07 + (9.43 * (7.28 - z)) / 52.3;
      if (Math.abs(x - moonX) < 1.7 + (7.28 - z) * 0.03) continue;
      cyl(scene, top * a, foot * b, 24, 6, m, x, 11, z, 0, x, tilt);
    }
  });
  [[-6, 1.0, -12, 16], [7, 0.8, -11, 14], [0, 0.9, -18, 22], [-12, 1.4, -19, 18], [13, 1.4, -19, 18]].forEach(([x, y, z, size], i) => {
    const mist = halo(scene, "130,190,180", 0.2, size, x, y, z);
    mist.scale.y = 3.4;
    mist.material.blending = NormalBlending;
    anim.push((t) => { mist.position.x = x + Math.sin(t * 0.08 + i * 2) * 1.2; });
  });
}

function addTrees({ scene, group, box, cyl, path }: Stage, { bark, darkBark, moss }: Things) {
  const tree = (x: number, z: number, r: number, tilt = 0) => {
    const g = group(scene, x, 0, z, 0, x * 1.3, tilt);
    cyl(g, r * 0.72, r, 12, 9, bark, 0, 6, 0);
    cyl(g, r * 1.02, r * 1.4, 0.9, 9, bark, 0, 0.35, 0);
    for (let i = 0; i < 6; i++) { // the roots
      const a = i * 1.05 + x, c = Math.cos(a), s = Math.sin(a);
      const root = [[c * r * 0.8, 0.95, s * r * 0.8], [c * r * 1.5, 0.3, s * r * 1.5], [c * r * 2.3, -0.06, s * r * 2.3]];
      path(g, root, [r * 0.42, r * 0.3], i % 2 ? darkBark : bark);
    }
    for (let i = 0; i < 5; i++) { // ridges of bark and moss
      const a = i * 1.26 + 0.4;
      const at: Place = [Math.cos(a) * r * 0.93, 1.2 + i * 0.55, Math.sin(a) * r * 0.93, 0, -a + PI / 2, 0];
      box(g, r * 0.28, 1.6 + i * 0.5, r * 0.12, i % 2 ? moss : darkBark, ...at);
    }
  };
  tree(-5.3, -5.4, 1.05, 0.02);
  tree(5.6, -4.0, 0.85, -0.03);
  tree(-1.9, -8.6, 0.8, 0.03);
  tree(-9.5, -8, 1.0);
  tree(8.8, -8, 0.9);
  tree(-7.6, -1.6, 0.8, -0.04);
}

// The canopy that frames the glade, and the branches it hangs from; grass, ferns and lamp-lit mushrooms.
function addCanopy({ scene, unlit, cyl, cone, path, many, halo }: Stage, { rnd, pick, darkBark, birch }: Things) {
  path(scene, [[5.3, 3.4, -3.8], [3.9, 4.2, -2.8], [2.0, 4.5, -2.3], [0.5, 4.75, -2.2]], [0.3, 0.2, 0.13], darkBark);
  path(scene, [[-5.1, 3.6, -5.0], [-4.2, 4.3, -3.2], [-2.6, 4.55, -2.5], [-1.0, 4.8, -2.3]], [0.34, 0.22, 0.14], darkBark);
  const leaves: Item[] = [];
  const blob = (x: number, y: number, z: number, s: number) => {
    leaves.push({ p: [x, y, z], s: [s * (1 + rnd() * 0.5), s * 0.55, s], r: [rnd(), rnd() * 3, rnd() * 0.4], c: pick(LEAVES) });
  };
  for (let i = 0; i < 46; i++) {
    const x = -6.5 + i * 0.28 + rnd() * 0.3, edge = Math.abs(x + 0.2) / 5.5;
    blob(x, 4.75 - edge * edge * 0.9 + rnd() * 0.35, -2.9 + rnd() * 1.2, 0.38 + rnd() * 0.28);
  }
  for (const [x, y] of [[-5.6, 3.5], [-5.1, 3.2], [5.2, 3.3], [5.7, 2.9], [4.6, 3.7], [-4.5, 3.8]]) blob(x, y, -2.3, 0.5);
  many(scene, new IcosahedronGeometry(1, 0), leaves);

  const tufts: Item[] = [];
  for (let i = 0; i < 230; i++) {
    const a = rnd() * PI * 2, r = 1.5 + Math.sqrt(rnd()) * 7.5, x = Math.cos(a) * r, z = Math.sin(a) * r * 0.8 - 0.6;
    if (z > 2.6) continue;
    tufts.push({
      p: [x, 0.07, z], s: [0.035 + rnd() * 0.03, 0.13 + rnd() * 0.2, 0.035], r: [(rnd() - 0.5) * 0.6, rnd() * 3, (rnd() - 0.5) * 0.6], c: pick(LEAVES),
    });
  }
  many(scene, new ConeGeometry(1, 1, 4), tufts);
  const ferns: Item[] = [];
  [[-4.4, -2.7], [-2.4, -2.3], [4.0, -2.4], [0.1, -2.5], [3.9, 1.0], [-4.6, 0.5], [2.1, -3.3], [-3.3, -3.6], [5.0, -1.1]].forEach(([x, z]) => {
    for (let i = 0; i < 8; i++) {
      const a = (i * PI) / 4 + x;
      for (let k = 0; k < 3; k++) {
        ferns.push({
          p: [x + Math.cos(a) * (0.1 + k * 0.15), 0.13 + k * 0.11 - k * k * 0.035, z + Math.sin(a) * (0.1 + k * 0.15)],
          s: [0.2, 0.02, 0.12 - k * 0.028], r: [0, -a, 0.75 - k * 0.5], c: LEAVES[(i + k) % 4],
        });
      }
    }
  });
  many(scene, new BoxGeometry(1, 1, 1), ferns).castShadow = true;
  const cap = unlit(0x8fe8d0);
  [[-3.95, -3.3], [-4.15, -3.15], [4.45, -2.9], [4.62, -2.75], [4.35, -2.7], [-2.75, -3.4]].forEach(([x, z], i) => {
    const h = 0.12 + (i % 3) * 0.05;
    cyl(scene, 0.02, 0.025, h, 5, birch, x, h / 2, z);
    cone(scene, 0.075, 0.07, 7, cap, x, h + 0.03, z);
    halo(scene, "130,235,210", 0.35, 0.45, x, h + 0.04, z);
  });
}

// Fireflies and falling leaves.
function addFireflies({ scene, mat, box, glowTex, anim }: Stage, { rnd }: Things) {
  const N = 34, flies: number[][] = [], colours = new BufferAttribute(new Float32Array(N * 3), 3), at = new BufferAttribute(new Float32Array(N * 3), 3);
  for (let i = 0; i < N; i++) flies.push([-5.5 + rnd() * 11, 0.4 + rnd() * 2.8, -4.5 + rnd() * 5, rnd() * 6]);
  const dots = new Points(
    new BufferGeometry().setAttribute("position", at).setAttribute("color", colours),
    new PointsMaterial({
      map: glowTex("255,255,255", 1), size: 0.17, vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
    }),
  );
  dots.frustumCulled = false;
  scene.add(dots);
  const falling = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const leaf = box(scene, 0.09, 0.008, 0.05, mat(i % 2 ? 0xb9a04a : 0x6f8f44), 0, 0, 0);
    leaf.castShadow = false;
    return leaf;
  });
  anim.push((t) => {
    flies.forEach(([x, y, z, phase], i) => {
      at.setXYZ(i, x + Math.sin(t * 0.4 + phase) * 0.4, y + Math.sin(t * 0.6 + phase * 2) * 0.2, z + Math.cos(t * 0.35 + phase) * 0.4);
      const b = Math.max(0, Math.sin(t * 1.1 + phase * 3));
      colours.setXYZ(i, b * 0.85, b, b * 0.4);
    });
    at.needsUpdate = colours.needsUpdate = true;
    falling.forEach((leaf, i) => {
      const k = (t * 0.05 + i * 0.143) % 1;
      leaf.position.set(-4 + i * 1.35 + Math.sin(t * 0.9 + i) * 0.4, 4.4 * (1 - k), -1.8 + (i % 3) * 0.5);
      leaf.rotation.set(Math.sin(t * 1.4 + i), t * 0.7 + i, Math.cos(t * 1.2 + i));
    });
  });
}

// ---------- the fire: pale river stones and birch ----------

function addFire({ scene, mat, rock, cyl, makeFire }: Stage, { birch }: Things) {
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * PI * 2;
    rock(scene, 0.17, mat(i % 2 ? 0x8a8f86 : 0x747b76), Math.cos(a) * 0.78, 0.08, Math.sin(a) * 0.78, 1.1, 0.62, 0.9).rotation.set(i, i * 2, 0);
  }
  for (const [ry, rz] of [[0.8, 1.3], [-0.96, -1.3]]) cyl(scene, 0.07, 0.08, 1.1, 6, birch, 0, 0.12, 0, PI / 2, ry, rz);
  makeFire({
    y: 0.08, light: 0xffa04e, power: 4.0, pool: "255,170,80", poolSize: 7.2, poolAlpha: 0.55, coal: 0xff7a20,
    flames: [0xf0702a, 0xffa83c, 0xfff4b8, 0xf58a30, 0xffb44a], ember: 0xffd880,
  });
}

// ---------- seat, pack ----------

function addSeat({ scene, mat, group, box, cyl, rock }: Stage, { moss, cloth }: Things) {
  cyl(scene, 0.4, 0.5, 0.38, 7, mat(0x6f756c), -1.58, 0.19, 0.05);
  cyl(scene, 0.42, 0.41, 0.06, 7, moss, -1.58, 0.39, 0.05);
  rock(scene, 0.2, mat(0x646a62), -1.95, 0.1, -0.35, 1.2, 0.8, 1);
  const pack = group(scene, -2.85, 0, 1.0, 0, 0.5, 0);
  box(pack, 0.42, 0.4, 0.26, mat(0x7a6244), 0, 0.21, 0, 0.1, 0, 0);
  box(pack, 0.44, 0.15, 0.3, mat(0x8f7450), 0, 0.4, 0.01, 0.1, 0, 0);
  cyl(pack, 0.09, 0.09, 0.56, 8, cloth, 0, 0.54, 0, 0, 0, PI / 2);
}

// ---------- bow and arrows ----------

// The bow and the quiver that rest by the seat.
function addBowAndArrows({ scene }: Stage, { makeBow, makeQuiver }: Things) {
  return { bow: makeBow(scene, -2.3, 0.78, 0.46, -0.12, 0.5, -0.16), quiver: makeQuiver(scene, -2.1, 0, 0.72, -0.2, 0, 0.2) };
}

// ---------- levels 5 to 50 ----------

// 5: a shelter woven from leaves
function addShelter({ scene, mat, unlit, put, group, box, cyl, many, seg, path, halo, reg }: Stage, { rnd, pick, darkYew, gem }: Things) {
  const g = reg(group(scene, -3.5, 0, -1.6, 0, 0.5, 0), 5);
  for (const z of [0.75, -0.95]) {
    for (const k of [1, -1]) path(g, [[k * 1.05, 0, z], [0, 1.6, z], [k * -0.3, 1.95, z + 0.06]], [0.065, 0.05], darkYew);
  }
  seg(g, [0, 1.6, 0.95], [0, 1.6, -1.1], 0.06, darkYew);
  const leaves: Item[] = [];
  for (let r = 0; r < 7; r++) {
    for (let i = 0; i < 8; i++) {
      for (const k of [1, -1]) {
        const q = (r + 0.4) / 7;
        leaves.push({
          p: [k * (0.06 + q * 1.02), 1.6 - q * 1.5, 0.82 - (i + (r % 2) * 0.5) * 0.23], s: [0.045, 0.36, 0.26],
          r: [(rnd() - 0.5) * 0.2, 0, k * (0.6 + rnd() * 0.12)], c: pick([0x3f6b3a, 0x4a7a42, 0x365e34, 0x578a4a]),
        });
      }
    }
  }
  many(g, new OctahedronGeometry(0.62, 0), leaves).castShadow = true;
  const back = new Shape([new Vector2(-0.98, 0), new Vector2(0.98, 0), new Vector2(0, 1.5)]);
  put(g, new Mesh(new ShapeGeometry(back), unlit(0x0d1512)), 0, 0, 0.1);
  box(g, 0.9, 0.12, 0.6, mat(0x6a7a48), 0, 0.06, 0.45);
  cyl(g, 0.11, 0.11, 0.6, 8, mat(0xb9a47a), 0, 0.2, 0.3, 0, 0, PI / 2);
  gem(g, 0.09, unlit(0xffe09a), 0, 1.22, 0.78);
  halo(g, "255,214,130", 0.4, 0.7, 0, 1.22, 0.8);
}

// 10: a kettle over the fire
function addKettle({ scene, steel, group, cyl, ball, seg, path, halo, reg, anim }: Stage, { birch, darkYew, gold }: Things) {
  const g = reg(group(scene, 0, 0, 0, 0, 0.15, 0), 10), copper = steel(0xb8693a);
  for (const x of [-0.8, 0.8]) {
    seg(g, [x, 0, 0], [x * 0.96, 1.5, 0], 0.055, birch);
    seg(g, [x * 0.97, 1.38, 0], [x * 1.1, 1.58, 0], 0.04, birch);
  }
  seg(g, [-0.9, 1.5, 0], [0.9, 1.5, 0], 0.045, birch);
  seg(g, [0, 1.5, 0], [0, 1.36, 0], 0.02, darkYew);
  cyl(g, 0.12, 0.2, 0.2, 8, copper, 0, 1.15, 0);
  ball(g, 0.03, gold, 0, 1.28, 0);
  seg(g, [0.15, 1.12, 0], [0.32, 1.24, 0], 0.05, copper);
  path(g, [[-0.13, 1.2, 0], [-0.1, 1.36, 0], [0.1, 1.36, 0], [0.13, 1.2, 0]], 0.02, copper);
  const steam = [0, 1, 2].map(() => halo(g, "230,240,235", 0.22, 0.2, 0, 0, 0));
  anim.push((t) => steam.forEach((s, i) => {
    const k = (t * 0.35 + i / 3) % 1;
    s.position.set(0.34 + k * 0.12 + Math.sin(t + i) * 0.03, 1.28 + k * 0.7, 0);
    s.scale.setScalar(0.12 + k * 0.35);
    s.material.opacity = 1 - k;
  }));
}

// 15: a target, well used
function addTarget({ scene, mat, group, cyl, seg, reg }: Stage, { darkYew, makeArrow }: Things) {
  const g = reg(group(scene, 4.05, 0, -1.9, 0, -0.3, 0), 15);
  for (const [x, z] of [[-0.4, 0.15], [0.4, 0.15], [0, -0.65]]) seg(g, [x, 0, z], [x * 0.15, 1.75, 0], 0.06, darkYew);
  const disc = group(g, 0, 1.1, 0.16, PI / 2 - 0.12, 0, 0);
  const rings = [[0.56, 0xc2a262, 0.14], [0.47, 0xe8dfc4, 0.15], [0.35, 0x3f6b45, 0.16], [0.23, 0xe8dfc4, 0.17], [0.11, 0xd9a03a, 0.18]];
  for (const [radius, hex, height] of rings) {
    cyl(disc, radius, radius, height, 14, mat(hex), 0, height / 2 - 0.07, 0);
  }
  // x, how high above the middle, how far turned, and how far tipped
  for (const [x, up, turn, tip] of [[0.02, 0.03, 0.1, 0.1], [-0.07, -0.02, -0.12, 0.15], [0.2, 0.14, 0.2, -0.05]]) {
    makeArrow(g, 0.5, [x, 1.1 + up, 0.8, tip, PI / 2 + turn, 0], 0x9fc07a);
  }
}

// 20: lanterns in the branches (and a cloak of leaves, worn)
function addLanterns({ scene, unlit, group, box, cyl, cone, seg, halo, reg, anim }: Stage, { gold, cord }: Things) {
  const all = reg(group(scene, 0, 0, 0), 20), lit = unlit(0xffe09a);
  [[-3.9, 2.75, -1.9], [-2.4, 3.2, -2.4], [-0.5, 3.0, -2.9], [0.6, 3.5, -2.0], [3.2, 3.2, -2.2], [4.3, 2.75, -1.8]].forEach(([x, y, z], i) => {
    const g = group(all, x, 4.7, z), length = 4.7 - y;
    seg(g, [0, 0, 0], [0, -length + 0.2, 0], 0.012, cord);
    const lantern = group(g, 0, -length, 0);
    cyl(lantern, 0.075, 0.1, 0.22, 6, lit, 0, 0, 0);
    cone(lantern, 0.16, 0.14, 6, gold, 0, 0.18, 0);
    cone(lantern, 0.11, 0.12, 6, gold, 0, -0.16, 0, PI);
    for (let k = 0; k < 6; k++) box(lantern, 0.015, 0.24, 0.015, gold, Math.cos(k * 1.047) * 0.1, 0, Math.sin(k * 1.047) * 0.1);
    halo(lantern, "255,214,130", 0.45, 1.0, 0, 0, 0);
    anim.push((t) => {
      g.rotation.z = Math.sin(t * 0.8 + i * 1.7) * 0.035;
      g.rotation.x = Math.sin(t * 0.6 + i) * 0.03;
    });
  });
}

// 25: a fox, curled up by the fire
function addFox({ scene, mat, group, box, cone, rock, path, reg, anim }: Stage) {
  const g = reg(group(scene, 1.6, 0, 0.95, 0, 0.5, 0), 25), fur = mat(0xc8622a), cream = mat(0xf0e0c4), sock = mat(0x3a2018);
  g.scale.setScalar(1.15);
  const body = rock(g, 0.27, fur, 0, 0.17, -0.02, 1.3, 0.72, 0.95, 0.3);
  path(g, [[0.3, 0.14, -0.06], [0.36, 0.11, 0.18], [0.16, 0.1, 0.33], [-0.08, 0.09, 0.35]], [0.15, 0.18, 0.15], fur);
  cone(g, 0.085, 0.2, 5, cream, -0.2, 0.09, 0.33, 0, 0, PI / 2);
  const head = group(g, -0.3, 0.16, 0.14, 0, 0.5, 0);
  box(head, 0.2, 0.17, 0.22, fur, 0, 0.02, 0);
  box(head, 0.17, 0.08, 0.1, cream, -0.16, -0.03, 0);
  box(head, 0.04, 0.04, 0.05, sock, -0.25, -0.01, 0);
  box(head, 0.12, 0.05, 0.23, cream, -0.06, -0.05, 0);
  for (const z of [0.08, -0.08]) box(head, 0.015, 0.018, 0.06, sock, -0.105, 0.04, z);
  const ears = [0.075, -0.075].map((z) => {
    const ear = cone(head, 0.055, 0.15, 4, fur, 0.03, 0.16, z);
    cone(ear, 0.03, 0.08, 4, sock, 0, 0.045, 0);
    return ear;
  });
  anim.push((t) => {
    body.scale.y = 0.72 + Math.sin(t * 1.5) * 0.03;
    ears[0].rotation.x = Math.sin(t * 0.7) > 0.95 ? Math.sin(t * 30) * 0.25 : 0;
  });
}

// 30: the moon gate
function addMoonGate({ scene, mat, unlit, glowing, put, group, box, cyl, path, halo, reg, anim }: Stage, { gem }: Things) {
  const g = reg(group(scene, 1.9, 0, -3.9, 0, -0.14, 0), 30), stone = mat(0x56686c), darkStone = mat(0x46575c);
  const rune = unlit(0xc8fff0, { transparent: true });
  for (const k of [1, -1]) {
    path(g, [[k * 1.05, 0, 0], [k * 1.12, 1.2, 0], [k * 1.0, 2.1, 0], [k * 0.62, 2.85, 0], [0, 3.35, 0]], [0.28, 0.25, 0.22, 0.2], stone);
    cyl(g, 0.26, 0.34, 0.24, 6, darkStone, k * 1.05, 0.12, 0);
    path(g, [[k * 1.0, 2.1, 0], [k * 1.35, 2.5, 0], [k * 1.3, 2.85, 0]], [0.12, 0.08], darkStone);
    [0.5, 0.85, 1.2, 1.55].forEach((y, i) => {
      box(g, 0.035, 0.2, 0.02, rune, k * (1.08 + 0.02 * i), y, 0.16, 0, 0, i % 2 ? 0.35 : -0.35);
      box(g, 0.03, 0.12, 0.02, rune, k * (1.08 + 0.02 * i) + 0.05, y + 0.02, 0.16, 0, 0, i % 2 ? -0.7 : 0.9);
    });
  }
  gem(g, 0.15, rune, 0, 3.36, 0.1);
  halo(g, "200,255,240", 0.7, 1.3, 0, 3.36, 0.12);
  const outline = [[-1.0, 0], [1.0, 0], [1.05, 1.2], [0.92, 2.1], [0.55, 2.75], [0, 3.2], [-0.55, 2.75], [-0.92, 2.1], [-1.05, 1.2]];
  const veil = put(g, new Mesh(new ShapeGeometry(new Shape(outline.map(([x, y]) => new Vector2(x, y)))), glowing(0x9fe8dc, 0.1)), 0, 0, 0);
  anim.push((t) => {
    rune.opacity = 0.7 + Math.sin(t * 0.9) * 0.28;
    veil.material.opacity = 0.13 + Math.sin(t * 0.7) * 0.05;
  });
}

// 35: a harp (and silver mail, worn)
function addHarp({ scene, steel, unlit, group, box, path, reg, anim }: Stage, { gem }: Things) {
  const g = reg(group(scene, 2.85, 0, 0.3, 0, -0.25, 0), 35), frame = steel(0xe0b450), light = unlit(0xf6ecc8);
  g.scale.setScalar(0.88);
  path(g, [[-0.3, 0.04, 0], [0.36, 0.1, 0]], 0.12, frame);
  path(g, [[0.36, 0.1, 0], [0.5, 0.7, 0], [0.42, 1.2, 0], [0.24, 1.42, 0]], [0.1, 0.085, 0.07], frame);
  path(g, [[0.24, 1.42, 0], [0.02, 1.22, 0], [-0.22, 1.24, 0], [-0.42, 1.42, 0], [-0.38, 1.56, 0]], [0.075, 0.075, 0.07, 0.05], frame);
  path(g, [[-0.3, 0.04, 0], [-0.46, 0.75, 0], [-0.42, 1.4, 0]], 0.085, frame);
  gem(g, 0.06, unlit(0xbff5e6), 0.28, 1.47, 0.02);
  const strings: Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const top = 1.3 - Math.sin((i / 7) * PI) * 0.08, bottom = 0.16 + i * 0.006;
    strings.push(box(g, 0.01, top - bottom, 0.01, light, -0.32 + i * 0.085, (top + bottom) / 2, 0));
  }
  anim.push((t) => strings.forEach((s, i) => { s.position.z = Math.sin(t * 1.2 - i * 0.5) > 0.9 ? Math.sin(t * 60) * 0.008 : 0; }));
}

// 40: the bowyer's bench
function addBench({ scene, mat, group, box, cyl, seg, reg }: Stage, { yew, darkYew, silver, makeBow, makeArrow }: Things) {
  const g = reg(group(scene, -1.5, 0, -2.85, 0, 0.16, 0), 40);
  box(g, 1.8, 0.1, 0.6, yew, 0, 0.78, 0);
  for (const [x, z] of [[-0.78, 0.2], [0.78, 0.2], [-0.78, -0.2], [0.78, -0.2]]) seg(g, [x * 1.08, 0, z * 1.2], [x, 0.78, z], 0.09, darkYew);
  for (const x of [-0.95, 0.95]) seg(g, [x, 0, -0.4], [x, 2.25, -0.4], 0.07, darkYew);
  for (const y of [1.25, 2.15]) seg(g, [-1.0, y, -0.4], [1.0, y, -0.4], 0.055, darkYew);
  for (const x of [-0.68, -0.22, 0.24, 0.7]) makeBow(g, x, 1.68, -0.3, 0, 0, 0.06).scale.set(1, 0.82, 1);
  box(g, 0.14, 0.16, 0.2, silver, -0.35, 0.9, 0.1);
  seg(g, [-0.75, 0.87, 0.1], [0.4, 0.95, 0.1], 0.05, mat(0xc89a5a));
  for (const i of [0, 1, 2]) makeArrow(g, 0.5, [0.2, 0.86, 0.05 + i * 0.08, 0, 0.1 * i, 0]);
  cyl(g, 0.17, 0.14, 0.5, 8, darkYew, 1.15, 0.25, 0.2);
  for (let i = 0; i < 6; i++) {
    const at: Place = [1.15 + Math.cos(i) * 0.08, 0.95 - (i % 2) * 0.06, 0.2 + Math.sin(i) * 0.08, 0, i, -PI / 2 + (i - 2.5) * 0.05];
    makeArrow(g, 0.45, at, i % 2 ? 0x9fc07a : 0xd8e0c8);
  }
}

// 45: a hall in the great tree
function addHall({ scene, mat, unlit, group, box, cyl, cone, torus, seg, halo, reg }: Stage, { darkYew, gold }: Things) {
  const g = reg(group(scene, -5.2, 0, -5.4), 45), lit = unlit(0xffd27a, { fog: false });
  const pale = mat(0x5c5648), roof = mat(0x2c5044), floor = mat(0x4a4034);
  cyl(g, 1.95, 1.7, 0.16, 10, floor, 0, 2.55, 0);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * PI * 2, c = Math.cos(a), s = Math.sin(a);
    seg(g, [c * 0.9, 1.5, s * 0.9], [c * 1.7, 2.5, s * 1.7], 0.08, darkYew);
    seg(g, [c * 1.85, 2.6, s * 1.85], [c * 1.85, 2.98, s * 1.85], 0.05, pale);
  }
  torus(g, 1.85, 0.03, 4, 10, pale, 0, 2.98, 0, PI / 2);
  cyl(g, 1.35, 1.35, 1.1, 10, pale, 0, 3.15, 0);
  cone(g, 1.95, 0.8, 10, roof, 0, 4.05, 0);
  cyl(g, 1.97, 1.97, 0.05, 10, gold, 0, 3.67, 0);
  for (let i = 0; i < 10; i++) { // the windows
    const a = ((i + 0.5) / 10) * PI * 2, w = group(g, Math.cos(a) * 1.3, 3.15, Math.sin(a) * 1.3, 0, -a + PI / 2, 0);
    box(w, 0.32, 0.55, 0.06, lit, 0, -0.05, 0);
    box(w, 0.23, 0.23, 0.06, lit, 0, 0.22, 0, 0, 0, PI / 4);
    box(w, 0.03, 0.75, 0.08, darkYew, 0, 0, 0);
  }
  halo(g, "255,190,100", 0.16, 5, 0.5, 3.1, 1.6);
  for (let i = 0; i < 15; i++) { // the stair round the trunk
    const a = 2.3 - i * 0.19, y = 0.15 + i * 0.165;
    box(g, 0.62, 0.07, 0.3, floor, Math.cos(a) * 1.35, y, Math.sin(a) * 1.35, 0, -a, 0);
    if (i % 3 === 0) seg(g, [Math.cos(a) * 1.62, y, Math.sin(a) * 1.62], [Math.cos(a) * 1.62, y + 0.45, Math.sin(a) * 1.62], 0.04, pale);
  }
}

// 50: the white stag
function addStag({ scene, mat, own, group, box, cone, path, halo, reg, anim }: Stage) {
  const g = reg(group(scene, 1.75, 0, -3.25, 0, PI + 0.95, 0), 50);
  const white = own(0xf0ede0, { emissive: 0x8fb8b0, emissiveIntensity: 0.32 }), shade = own(0xcfd4c8, { emissive: 0x7fa8a0, emissiveIntensity: 0.25 });
  const antler = own(0xf4e2b0, { emissive: 0xb8a060, emissiveIntensity: 0.45 }), ink = mat(0x2a2622);
  g.scale.setScalar(1.15);
  halo(g, "190,245,230", 0.42, 3.6, 0, 1.3, 0);
  box(g, 1.0, 0.44, 0.38, white, 0, 1.1, 0);
  box(g, 0.34, 0.5, 0.4, white, 0.4, 1.13, 0);
  box(g, 0.7, 0.1, 0.3, shade, -0.05, 0.87, 0);
  box(g, 0.1, 0.2, 0.12, white, -0.55, 1.2, 0, 0, 0, 0.5);
  for (const [x, z] of [[0.42, 0.12], [-0.4, 0.12], [-0.4, -0.12]]) {
    path(g, [[x, 0.95, z], [x + (x < 0 ? -0.06 : 0.01), 0.5, z], [x, 0.05, z]], [0.12, 0.085], shade);
    box(g, 0.1, 0.08, 0.1, ink, x, 0.04, z);
  }
  path(g, [[0.42, 0.95, -0.12], [0.62, 0.62, -0.12], [0.52, 0.3, -0.12]], [0.12, 0.085], shade);
  box(g, 0.1, 0.08, 0.1, ink, 0.51, 0.27, -0.12);
  const neck = group(g, 0.48, 1.25, 0);
  path(neck, [[0, 0, 0], [0.16, 0.32, 0], [0.24, 0.6, 0]], [0.26, 0.21], white);
  box(neck, 0.16, 0.3, 0.2, shade, 0.16, 0.12, 0, 0, 0, -0.4);
  const head = group(neck, 0.28, 0.68, 0);
  box(head, 0.25, 0.22, 0.2, white, 0, 0, 0);
  box(head, 0.22, 0.13, 0.14, white, 0.2, -0.05, 0);
  box(head, 0.05, 0.06, 0.1, ink, 0.31, -0.03, 0);
  for (const k of [1, -1]) {
    box(head, 0.04, 0.045, 0.02, ink, 0.05, 0.03, k * 0.105);
    cone(head, 0.05, 0.2, 4, shade, -0.08, 0.08, k * 0.18, k * 1.2, 0, 0);
    path(head, [[-0.02, 0.1, k * 0.07], [-0.12, 0.36, k * 0.24], [-0.1, 0.64, k * 0.38], [0.04, 0.86, k * 0.4]], [0.05, 0.043, 0.034], antler);
    path(head, [[-0.08, 0.26, k * 0.17], [0.12, 0.42, k * 0.22]], 0.034, antler);
    path(head, [[-0.12, 0.42, k * 0.27], [0.1, 0.62, k * 0.28]], 0.03, antler);
    path(head, [[-0.1, 0.6, k * 0.36], [-0.26, 0.8, k * 0.44]], 0.03, antler);
  }
  anim.push((t) => {
    neck.rotation.z = -0.08 + Math.sin(t * 0.4) * 0.07;
    head.rotation.y = Math.sin(t * 0.27) * 0.25;
  });
}

// ---------- the archer ----------

function addArcher(stage: Stage, { gold, gem, bowWood, tips, stretch, makeBow, makeArrow, makeQuiver }: Things, resting: Resting) {
  const { scene, mat, own, unlit, solid, put, group, box, cone, seg, halo, reg, anim, state, person, eyes, makeSparks, makeRing } = stage;
  // Their own, as the level changes their colours.
  const tunic = own(0x5a8a48), sleeve = own(0xcdbb90), vest = own(0x7a4f2c);
  const hair = mat(0xa8552a), skin = mat(0xd8a680), dark = mat(0x1a120e), leaf = mat(0x3f7048), leafLight = mat(0x5f9450);
  const hose = mat(0x5a4a34), boot = mat(0x4a2f1e), bootCuff = mat(0x6b4426);
  const me = person({
    tunic, sleeve: tunic, cuff: sleeve, skin, belt: boot, buckle: gold,
    head(p) {
      box(p, 0.33, 0.34, 0.32, skin, 0, 0.17, 0);
      eyes(p, dark);
      box(p, 0.36, 0.1, 0.35, hair, -0.01, 0.36, 0);
      box(p, 0.1, 0.5, 0.35, hair, -0.15, 0.14, 0);
      box(p, 0.16, 0.12, 0.35, hair, -0.1, 0.28, 0);
      box(p, 0.09, 0.26, 0.2, hair, -0.2, -0.16, 0);
      box(p, 0.06, 0.07, 0.35, hair, 0.16, 0.32, 0);
      for (const k of [1, -1]) { // a pointed ear, a lock of hair and a gold bead
        cone(p, 0.055, 0.22, 4, skin, -0.06, 0.24, k * 0.2, k * 0.5, 0, 0.75).scale.z = 0.5;
        seg(p, [0.06, 0.28, k * 0.175], [0.07, -0.02, k * 0.185], 0.035, hair);
        box(p, 0.05, 0.04, 0.05, gold, 0.07, -0.05, k * 0.185);
      }
      const crown = reg(group(p, 0, 0, 0), 35);
      box(crown, 0.37, 0.035, 0.36, gold, 0, 0.295, 0);
      gem(crown, 0.045, unlit(0xbff5e6), 0.195, 0.3, 0);
      for (const k of [1, -1]) cone(crown, 0.035, 0.16, 4, gold, 0.05, 0.36, k * 0.185, 0, 0, 0.9);
    },
    torso(p, h, seated) {
      const jerkin = reg(group(p, 0, 0, 0), 10);
      box(jerkin, 0.41, h * 0.62, 0.46, vest, 0, h * 0.5, 0);
      box(jerkin, 0.46, 0.13, 0.6, leaf, -0.02, h * 0.98, 0);
      box(jerkin, 0.2, 0.2, 0.4, leaf, -0.24, h * 0.95, 0, 0, 0, 0.4);
      cone(jerkin, 0.18, 0.2, 4, leaf, 0.14, h * 0.84, 0, PI, PI / 4, 0);
      seg(p, [0.2, h * 0.95, -0.2], [0.21, 0.1, 0.22], 0.045, boot);
      const cloak = reg(group(p, 0, 0, 0), 20), length = seated ? 0.95 : 1.3;
      box(cloak, 0.05, length, 0.6, leaf, -0.25, h - length / 2, 0, 0, 0, -0.04);
      for (let r = 0; r < (seated ? 5 : 7); r++) {
        for (let i = 0; i < 2; i++) {
          for (const s of [1, -1]) {
            gem(cloak, 0.1, (r + i) % 2 ? leafLight : leaf, -0.24 + i * 0.13, h - 0.08 - r * 0.19, s * 0.31).scale.set(0.85, 1.35, 0.35);
          }
        }
      }
      gem(cloak, 0.06, gold, 0.2, h * 0.93, 0);
      const armour = reg(group(p, 0, 0, 0), 35);
      for (const s of [1, -1]) {
        for (const i of [0, 1, 2]) {
          gem(armour, 0.13 - i * 0.015, i % 2 ? gold : vest, 0.02, h * 0.96 - i * 0.08, s * (0.31 + i * 0.03)).scale.set(1.15, 0.5, 0.8);
        }
      }
    },
    seatedLegs(p) {
      for (const z of [0.13, -0.13]) {
        seg(p, [0, 0.42, z], [0.5, 0.42, z], 0.16, hose);
        seg(p, [0.5, 0.42, z], [0.55, 0.05, z], 0.15, boot);
        box(p, 0.18, 0.05, 0.19, bootCuff, 0.5, 0.33, z);
        box(p, 0.28, 0.09, 0.15, boot, 0.61, 0.05, z);
        box(p, 0.4, 0.06, 0.2, tunic, 0.14, 0.5, z);
      }
    },
    standingLegs(p) {
      for (const z of [0.12, -0.12]) {
        box(p, 0.16, 0.45, 0.16, hose, 0, 0.64, z);
        box(p, 0.17, 0.42, 0.17, boot, 0, 0.24, z);
        box(p, 0.19, 0.05, 0.19, bootCuff, 0, 0.45, z);
        box(p, 0.27, 0.09, 0.16, boot, 0.05, 0.05, z);
      }
      box(p, 0.4, 0.22, 0.5, tunic, 0, 0.8, 0);
    },
  });

  // resting: fletching an arrow; day complete: the finished arrow, held high
  const work = makeArrow(me.fwd, 0.72, [0.64, 0.42, 0.36, 0, PI / 2 + 0.12, 0.08], 0x9fc07a);
  const held = group(me.raised, 0.67, 0.5, 0.2);
  makeArrow(held, 0.74, [0.04, -0.28, 0.02, 0, 0, PI / 2 - 0.12], 0x9fc07a);
  const tipGlow = halo(held, "255,236,170", 0.9, 0.6, 0.13, 0.5, 0.02);
  const bless = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => gem(held, 0.035, i % 2 ? unlit(0xffe08a) : unlit(0xa8e87a), 0, 0, 0));

  // boss: an arrow of light, loosed at the sky
  const down = group(me.sChest, 0, 0, 0);
  me.arm(down, 0.31, [[0, 0.54, 0.31], [0.06, 0.24, 0.36], [0.14, -0.02, 0.36]], [0.15, -0.08, 0.36]);
  me.arm(down, -0.31, [[0, 0.54, -0.31], [0.16, 0.28, -0.36], [0.4, 0.2, -0.34]], [0.45, 0.2, -0.34]);
  makeBow(down, 0.47, 0.2, -0.34, 0, 0, 0.1);
  makeQuiver(me.sChest, -0.3, 0.1, 0.1, 0.35, 0, 0.12);
  const AIM = 0.86, aim = group(me.sChest, 0, 0.52, 0, 0, 0, AIM);
  seg(aim, [0.02, 0, -0.29], [0.38, 0.02, -0.2], 0.13, tunic);
  seg(aim, [0.38, 0.02, -0.2], [0.68, 0, -0.08], 0.12, sleeve);
  box(aim, 0.12, 0.12, 0.12, skin, 0.74, 0, -0.04);
  const bow = makeBow(aim, 0.78, 0, 0), light = unlit(0xeafff0), nocked = group(aim, 0, 0, 0);
  seg(nocked, [0, 0, 0], [0.78, 0, 0], 0.028, light);
  cone(nocked, 0.045, 0.12, 4, light, 0.83, 0, 0, 0, 0, -PI / 2);
  const nockGlow = halo(nocked, "190,255,220", 0.8, 0.6, 0.8, 0, 0);
  const drawArm = group(aim, 0, 0, 0), hand = box(drawArm, 0.11, 0.11, 0.11, skin, 0, 0, 0.03);
  const elbow = [tunic, sleeve].map((m) => put(drawArm, solid(new BoxGeometry(0.125, 1, 0.125), m)));
  const shot = group(scene, 0, 0, 0);
  seg(shot, [-0.4, 0, 0], [0.4, 0, 0], 0.035, light);
  halo(shot, "190,255,220", 0.9, 0.7, 0.4, 0, 0);
  for (let i = 0; i < 6; i++) halo(shot, "190,255,220", 0.5 - i * 0.07, 0.4 - i * 0.04, -0.4 - i * 0.22, 0, 0);
  const sparks = makeSparks(0xd8ffd0, 52, 0.11), goldSparks = makeSparks(0xffd76a, 26, 0.1), ring = makeRing(0x9fe8b0);
  const bloom = halo(scene, "215,255,225", 0.9, 1, 0, 0, 0);
  // The arrow's line, from where it leaves the bow to where it opens as a star.
  const TURN = 0.2, dir = new Vector3(Math.cos(AIM) * Math.cos(TURN), Math.sin(AIM), Math.cos(AIM) * Math.sin(TURN));
  const from = new Vector3(-1.0, 1.38, 0.35).addScaledVector(dir, 1.1), FAR = 0.72;
  const starAt = from.clone().addScaledVector(dir, FAR), east = new Vector3(1, 0, 0);

  anim.push((t) => {
    const { pose, poseT: u } = state;
    me.head.rotation.z = pose === "rest" ? -0.14 : 0.12;
    me.head.rotation.y = pose === "rest" && Math.sin(t * 0.35) > 0.93 ? -0.35 : 0;
    work.rotation.x = Math.sin(t * 0.6) * 0.5;
    if (pose === "cheer") {
      me.raised.rotation.z = 0.05 + Math.sin(u * 10) * 0.12;
      tipGlow.scale.setScalar(0.6 + Math.sin(u * 9) * 0.15);
      bless.forEach((m, i) => {
        const a = u * 2.6 + i * 0.63, k = (u * 0.6 + i / 10) % 1, r = 0.16 + k * 0.28;
        m.position.set(Math.cos(a) * r, -0.1 + k * 0.85, Math.sin(a) * r);
        m.rotation.set(a, a, 0);
        m.scale.setScalar(Math.sin(k * PI) * 1.1);
      });
    }
    if (pose === "victory") {
      // every 1.25 s: draw, loose, and the arrow opens as a star over the glade
      const c = u % 1.25, pull = c < 0.5 ? 0.5 * Math.min(1, c / 0.42) : 0, fly = (c - 0.5) / 0.22;
      const age = c >= 0.72 ? c - 0.72 : u > 1.25 ? c + 0.53 : -1, nockX = 0.58 - pull;
      const handX = c < 0.5 ? nockX : 0.08 + 0.5 * Math.min(1, (c - 0.5) / 0.7);
      bow.pull(pull + 0.02);
      nocked.visible = c < 0.5;
      nocked.position.x = nockX;
      nockGlow.scale.setScalar(0.3 + pull);
      hand.position.x = handX;
      me.standing.rotation.y = -0.75 + (0.75 - TURN) * Math.min(1, u / 0.15);
      const e = new Vector3(handX * 0.5 - 0.36, 0.06, 0.36);
      stretch(elbow[0], new Vector3(0, 0, 0.3), e, 0.05);
      stretch(elbow[1], e, new Vector3(handX, 0, 0.05), 0.05);
      shot.visible = fly >= 0 && fly < 1;
      shot.position.copy(from).addScaledVector(dir, Math.max(0, fly) * FAR);
      shot.quaternion.setFromUnitVectors(east, dir);
      const open = age >= 0 && age < 1.1;
      sparks.pts.visible = goldSparks.pts.visible = bloom.visible = open;
      if (open) {
        const at = starAt.toArray();
        sparks.at(at, 0.5, 0.25, (o) => age * (0.75 + o * 0.25));
        goldSparks.at(at, 0.34, 0.3, (o) => age * (0.7 + o * 0.25));
        sparks.mat.opacity = goldSparks.mat.opacity = 1 - age / 1.1;
        bloom.position.copy(starAt);
        bloom.scale.setScalar(0.8 + age * 2.6);
        bloom.material.opacity = Math.max(0, 1 - age * 1.7);
      }
      ring.at(c / 1.25);
      me.sHead.rotation.z = 0.38;
      me.standing.position.y = c > 0.5 && c < 0.8 ? Math.sin(((c - 0.5) / 0.3) * PI) * 0.07 : 0;
    } else {
      me.sHead.rotation.z = 0;
      me.standing.position.y = 0;
      me.standing.rotation.y = -0.75;
    }
    me.body.position.y = pose === "stand" ? Math.min(0, -0.2 + u * 0.8) : 0; // getting up
  });

  return {
    dress(level: number) {
      const silver = level >= 35;
      vest.color.set(silver ? 0xc4d2d4 : 0x7a4f2c);
      vest.metalness = silver ? 0.5 : 0;
      vest.roughness = silver ? 0.4 : 0.9;
      tunic.color.set(silver ? 0x3f7f78 : 0x5a8a48);
      sleeve.color.set(silver ? 0xc4d2d4 : level >= 10 ? 0x7a4f2c : 0xcdbb90);
      bowWood.color.set(silver ? 0xe8e4d4 : 0x9a6532);
      tips.color.set(silver ? 0xe0b450 : 0xd8c9a0);
    },
    onPose(pose: Pose) {
      const sits = pose === "rest" || pose === "cheer", won = pose === "victory";
      me.seated.visible = sits;
      me.standing.visible = !sits;
      resting.bow.visible = resting.quiver.visible = sits;
      me.fwd.visible = pose === "rest";
      me.cheer.visible = pose === "cheer";
      down.visible = pose === "stand";
      aim.visible = won;
      sparks.pts.visible = goldSparks.pts.visible = ring.o.visible = shot.visible = bloom.visible = won;
    },
  };
}
