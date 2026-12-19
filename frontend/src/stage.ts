// The stage the mage, the archer, the druid and the necromancer play on: the kit their prototypes share
// (docs/superpowers/specs/2026-12-18-hero-classes-design.md), ported as it was from three r149, under its own
// names. A scene takes what it needs from createStage(), builds itself at every level, and hands the stage to
// finish(), which merges what never moves and gives the world its ClassScene.
// The order in which things are made counts: the seeded randoms follow it.
import {
  AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, type ColorRepresentation, ConeGeometry,
  CylinderGeometry, DodecahedronGeometry, Float32BufferAttribute, FrontSide, Group, InstancedMesh, type Material, type Matrix4, Mesh,
  type MeshBasicMaterial, MeshStandardMaterial, type MeshStandardMaterialParameters, NormalBlending,
  Object3D, PlaneGeometry, PointLight, Points, PointsMaterial, Scene, SphereGeometry, Sprite, SpriteMaterial, TorusGeometry, Vector3,
} from "three";
import { glowTexture, LIGHT, noise, unlit } from "./campKit";
import type { ClassScene, Pose } from "./classScene";
import type { Fire } from "./gameRules";

export type Solid = MeshStandardMaterial | MeshBasicMaterial;
export type At = readonly number[]; // x, y, z
export type Place = [x?: number, y?: number, z?: number, rx?: number, ry?: number, rz?: number]; // where, and how it is turned
export type Item = { p: At; s: At; r?: At; c: ColorRepresentation }; // one of many(): place, size, turn, colour
export type Animate = (t: number, dt: number) => void;
export type FireLook = {
  y: number; light: number; power: number; pool: string; poolY?: number; poolSize: number; poolAlpha: number;
  coal: number; flames: readonly number[]; ember: number;
};
export type Look = {
  tunic: Solid; sleeve: Solid; cuff?: Solid; skin: Solid; belt: Solid; buckle: Solid;
  head(parent: Group): void;
  torso(parent: Group, height: number, seated: boolean): void;
  seatedLegs(parent: Group): void;
  standingLegs(parent: Group): void;
};
export type Stage = ReturnType<typeof createStage>;

const PI = Math.PI;
const UP = new Vector3(0, 1, 0);
const FIRE_SCALE: Record<Fire, number> = { embers: 0.55, steady: 1, roaring: 1.25 };

export function createStage() {
  const scene = new Scene();

  // ---------- kit: materials and shapes ----------

  const mats = new Map<string, MeshStandardMaterial>();
  // Own: the scene may change its colour later. Those of mat() are shared, and merged by their kind (see finish).
  const own = (hex: number, opts: MeshStandardMaterialParameters = {}) =>
    new MeshStandardMaterial({ color: hex, flatShading: true, roughness: 0.9, metalness: 0, ...opts });
  const mat = (hex: number, opts: MeshStandardMaterialParameters = {}): MeshStandardMaterial => {
    const kind = JSON.stringify(opts);
    const key = hex + kind;
    let material = mats.get(key);
    if (!material) {
      material = own(hex, opts);
      if (!opts.emissive) material.userData = { kind, opts };
      mats.set(key, material);
    }
    return material;
  };
  const steel = (hex: number) => mat(hex, { roughness: 0.45, metalness: 0.6 });
  const glowing = (hex: number, opacity = 1) =>
    unlit(hex, { transparent: true, opacity, depthWrite: false, blending: AdditiveBlending });

  // Places an object and returns it.
  const put = <T extends Object3D>(parent: Object3D, o: T, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): T => {
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    parent.add(o);
    return o;
  };
  const solid = <M extends Solid>(geometry: BufferGeometry, material: M): Mesh<BufferGeometry, M> => {
    const o = new Mesh(geometry, material);
    if (!(material as MeshBasicMaterial).isMeshBasicMaterial) o.castShadow = o.receiveShadow = true;
    return o;
  };
  const group = (parent: Object3D, ...at: Place) => put(parent, new Group(), ...at);
  const box = <M extends Solid>(p: Object3D, w: number, h: number, d: number, m: M, ...at: Place) =>
    put(p, solid(new BoxGeometry(w, h, d), m), ...at);
  const cyl = <M extends Solid>(p: Object3D, r1: number, r2: number, h: number, n: number, m: M, ...at: Place) =>
    put(p, solid(new CylinderGeometry(r1, r2, h, n), m), ...at);
  const cone = <M extends Solid>(p: Object3D, r: number, h: number, n: number, m: M, ...at: Place) =>
    put(p, solid(new ConeGeometry(r, h, n), m), ...at);
  const ball = <M extends Solid>(p: Object3D, r: number, m: M, x?: number, y?: number, z?: number, around = 8, down = 6) =>
    put(p, solid(new SphereGeometry(r, around, down), m), x, y, z);
  const rock = <M extends Solid>(p: Object3D, r: number, m: M, x?: number, y?: number, z?: number, sx = 1, sy = 1, sz = 1, ry = 0) => {
    const o = put(p, solid(new DodecahedronGeometry(r, 0), m), x, y, z, 0, ry, 0);
    o.scale.set(sx, sy, sz);
    return o;
  };
  const torus = <M extends Solid>(p: Object3D, r: number, t: number, a: number, b: number, m: M, ...at: Place) =>
    put(p, solid(new TorusGeometry(r, t, a, b), m), ...at);
  // A square bar from a to b, and a row of them.
  const seg = <M extends Solid>(p: Object3D, a: At, b: At, t: number, m: M) => {
    const from = new Vector3(a[0], a[1], a[2]), to = new Vector3(b[0], b[1], b[2]);
    const o = solid(new BoxGeometry(t, from.distanceTo(to) + t * 0.6, t), m);
    o.position.copy(from).add(to).multiplyScalar(0.5);
    o.quaternion.setFromUnitVectors(UP, to.clone().sub(from).normalize());
    p.add(o);
    return o;
  };
  const path = (p: Object3D, pts: readonly At[], t: number | readonly number[], m: Solid) => {
    for (let i = 0; i < pts.length - 1; i++) seg(p, pts[i], pts[i + 1], typeof t === "number" ? t : t[i], m);
  };
  const seeded = (seed: number) => () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const glowTex = (rgb: string, alpha: number) => glowTexture(`rgba(${rgb},${alpha})`, `rgba(${rgb},0)`);
  const halo = (p: Object3D, rgb: string, alpha: number, size: number, x?: number, y?: number, z?: number, fog = false) => {
    const look = new SpriteMaterial({ map: glowTex(rgb, alpha), transparent: true, depthWrite: false, blending: AdditiveBlending, fog });
    const s = put(p, new Sprite(look), x, y, z);
    s.scale.set(size, size, 1);
    return s;
  };
  // Many small things in one draw call.
  const many = (parent: Object3D, geometry: BufferGeometry, items: readonly Item[], opts: MeshStandardMaterialParameters = {}) => {
    const look = new MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.9, ...opts });
    const o = new InstancedMesh(geometry, look, items.length);
    const d = new Object3D();
    items.forEach(({ p, s, r = [0, 0, 0], c }, i) => {
      d.position.set(p[0], p[1], p[2]);
      d.scale.set(s[0], s[1], s[2]);
      d.rotation.set(r[0], r[1], r[2]);
      d.updateMatrix();
      o.setMatrixAt(i, d.matrix);
      o.setColorAt(i, new Color(c));
    });
    o.receiveShadow = true;
    o.frustumCulled = false;
    parent.add(o);
    return o;
  };

  // ---------- what each level adds, and what moves ----------

  const gear: { o: Object3D; min: number; max: number }[] = [];
  const anim: Animate[] = [];
  // Shown from a level, to another if given. Without one it stays for good (the prototypes stopped at 99).
  const reg = <T extends Object3D>(o: T, min: number, max = Infinity): T => {
    gear.push({ o, min, max });
    return o;
  };
  // poseT: seconds in this pose; fire: the fire's scale, the streak's size times the celebration's boost.
  const state: { pose: Pose; poseT: number; fire: number } = { pose: "rest", poseT: 0, fire: FIRE_SCALE.steady };

  // ---------- sky ----------

  // stops: [height from -1 to 1, colour]; moonAt: x, y, z and the moon's radius.
  const sky = (stops: readonly (readonly [number, number])[], moonAt: At, moonHex: number, moonRgb: string) => {
    const dome = new SphereGeometry(80, 32, 24), cols: number[] = [], p = dome.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 80;
      let c = new Color(stops[stops.length - 1][1]);
      for (let s = 0; s < stops.length - 1; s++) {
        if (y > stops[s + 1][0]) continue;
        const k = Math.max(0, (y - stops[s][0]) / (stops[s + 1][0] - stops[s][0]));
        c = new Color(stops[s][1]).lerp(new Color(stops[s + 1][1]), k);
        break;
      }
      cols.push(c.r, c.g, c.b);
    }
    dome.setAttribute("color", new Float32BufferAttribute(cols, 3));
    scene.add(new Mesh(dome, unlit(0xffffff, { vertexColors: true, side: BackSide, fog: false })));
    const at: number[] = [], rnd = seeded(3);
    for (let i = 0; i < 420; i++) {
      const th = rnd() * PI * 2, ph = 0.04 + rnd() * 1.2;
      at.push(70 * Math.cos(th) * Math.cos(ph), 70 * Math.sin(ph), 70 * Math.sin(th) * Math.cos(ph));
    }
    const stars = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(at, 3));
    const starlight = new PointsMaterial({ color: 0xf4ecdc, size: 2, sizeAttenuation: false, fog: false, transparent: true, toneMapped: false });
    scene.add(new Points(stars, starlight));
    anim.push((t) => { starlight.opacity = 0.75 + Math.sin(t * 1.3) * 0.15; });
    ball(scene, moonAt[3], unlit(moonHex, { fog: false }), moonAt[0], moonAt[1], moonAt[2], 16, 12);
    halo(scene, moonRgb, 0.45, moonAt[3] * 7.5, moonAt[0], moonAt[1], moonAt[2]).material.blending = NormalBlending;
  };

  // ---------- fire: its size is the streak ----------

  // o.power is the prototype's, as it was: LIGHT is put on here.
  const makeFire = (o: FireLook) => {
    const power = o.power * LIGHT;
    const light = put(scene, new PointLight(o.light, power, 24, 1.7), 0, o.y + 0.82, 0);
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.bias = -0.002; // r149's -0.004 at the walls: three now counts it in perspective depth, so it grows with the distance
    light.shadow.radius = 4;
    const poolLook = unlit(0xffffff, { map: glowTex(o.pool, 0.75), transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
    const pool = put(scene, new Mesh(new PlaneGeometry(1, 1), poolLook), 0, o.poolY ?? 0.02, 0, -PI / 2);
    const coal = put(scene, new Mesh(new CircleGeometry(0.45, 8), unlit(o.coal)), 0, o.y - 0.04, 0, -PI / 2);
    const fire = group(scene, 0, o.y, 0);
    // Drawn in this order, the bright heart last of the big ones.
    const flames = ([
      [0.36, 1.25, 0, 0, 7.1, 0], [0.26, 1.0, 0.03, 0.02, 9.3, 1.7], [0.14, 0.66, 0.02, 0.04, 11.7, 3.1],
      [0.15, 0.55, -0.3, 0.12, 8.2, 4.4], [0.13, 0.48, 0.28, -0.14, 10.1, 5.9],
    ] as const).map(([radius, height, x, z, speed, off], i) => {
      const geometry = new ConeGeometry(radius, height, 5, 1).translate(0, height / 2, 0);
      const m = put(fire, new Mesh(geometry, unlit(o.flames[i], { transparent: true, opacity: 0.92, depthWrite: false })), x, 0, z);
      m.renderOrder = i + 1;
      return { m, speed, off };
    });
    const at = new BufferAttribute(new Float32Array(40 * 3), 3), rnd = seeded(11);
    const embers = Array.from({ length: 40 }, () => ({
      age: rnd() * 3, life: 2.2 + rnd() * 2, x: (rnd() - 0.5) * 0.4, z: (rnd() - 0.5) * 0.4, dx: (rnd() - 0.5) * 0.5, dz: (rnd() - 0.5) * 0.5,
    }));
    const dots = new Points(new BufferGeometry().setAttribute("position", at), new PointsMaterial({
      color: o.ember, size: 0.07, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
    }));
    dots.renderOrder = 7;
    dots.frustumCulled = false;
    scene.add(dots);
    anim.push((t, dt) => {
      const won = state.pose === "victory", size = state.fire;
      fire.scale.setScalar(size);
      for (const { m, speed, off } of flames) {
        m.scale.y = 1 + noise(t * speed * 0.35, off) * 0.16;
        m.scale.x = m.scale.z = 1 + noise(t * speed * 0.3, off + 9) * 0.06;
        m.rotation.z = noise(t * speed * 0.25, off + 3) * 0.08;
        m.rotation.y = t * 0.6 + off;
      }
      const flick = 1 + noise(t * 3, 0) * 0.12;
      light.intensity = power * flick * (0.65 + size * 0.35) * (won ? 1.25 : 1);
      light.position.x = noise(t * 2, 5) * 0.05;
      const reach = o.poolSize * (0.75 + size * 0.25) * (1 + (flick - 1) * 0.5);
      pool.scale.set(reach, reach * 0.85, 1);
      pool.material.opacity = o.poolAlpha + (flick - 1);
      embers.forEach((e, i) => {
        e.age += dt * (won ? 1.6 : 1);
        if (e.age > e.life) {
          e.age = 0;
          e.x = (rnd() - 0.5) * 0.4;
          e.z = (rnd() - 0.5) * 0.4;
          e.dx = (rnd() - 0.5) * 0.5;
          e.dz = (rnd() - 0.5) * 0.5;
        }
        const k = e.age / e.life;
        at.setXYZ(i, e.x + e.dx * k + Math.sin(e.age * 3 + i) * 0.05, o.y + 0.32 + k * 2.6 * Math.max(0.7, size), e.z + e.dz * k);
      });
      at.needsUpdate = true;
    });
    return coal;
  };

  // ---------- sparks for a fallen boss ----------

  const makeSparks = (hex: number, n: number, size: number) => {
    const rnd = seeded(29), pos = new BufferAttribute(new Float32Array(n * 3), 3);
    const flights = Array.from({ length: n }, () => {
      const a = rnd() * PI * 2, e = rnd() * 1.3 - 0.1, s = 2 + rnd() * 2.5;
      return { x: Math.cos(a) * Math.cos(e) * s, y: Math.sin(e) * s, z: Math.sin(a) * Math.cos(e) * s, offset: rnd() * 1.4 };
    });
    const mat = new PointsMaterial({
      color: hex, map: glowTex("255,255,255", 1), size: size * 2.2, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
    });
    const pts = new Points(new BufferGeometry().setAttribute("position", pos), mat);
    pts.frustumCulled = false;
    pts.renderOrder = 8;
    scene.add(pts);
    return {
      pts,
      mat,
      // age(offset) gives each spark's age in seconds.
      at(origin: At, speed: number, lift: number, age: (offset: number) => number) {
        flights.forEach(({ x, y, z, offset }, i) => {
          const k = age(offset);
          pos.setXYZ(i, origin[0] + x * k * speed, origin[1] + y * k * speed + lift * k - 2.2 * k * k, origin[2] + z * k * speed);
        });
        pos.needsUpdate = true;
      },
    };
  };
  const makeRing = (hex: number) => {
    const o = put(scene, new Mesh(new TorusGeometry(1, 0.03, 6, 40), glowing(hex)), 0, 0.3, 0, -PI / 2);
    return {
      o,
      at(k: number) {
        o.scale.setScalar(0.4 + k * 3.5);
        o.material.opacity = (1 - k) * 0.55;
      },
    };
  };

  // ---------- a person, the same build as the knight; faces +x ----------

  const person = (o: Look) => {
    // pts: shoulder, elbow, wrist. _z is the prototypes' and does nothing; their calls pass it.
    const arm = (p: Object3D, _z: number, pts: readonly At[], hand: At) => {
      seg(p, pts[0], pts[1], 0.13, o.sleeve);
      seg(p, pts[1], pts[2], 0.12, o.cuff ?? o.sleeve);
      box(p, 0.11, 0.11, 0.11, o.skin, hand[0], hand[1], hand[2]);
    };
    const seated = group(scene, -1.5, 0, 0.05, 0, -0.25, 0);
    const chest = group(group(seated, 0, 0.44, 0, 0, 0, -0.14), 0, 0, 0);
    box(chest, 0.38, 0.6, 0.5, o.tunic, 0, 0.3, 0);
    box(chest, 0.4, 0.07, 0.52, o.belt, 0, 0.08, 0);
    box(chest, 0.05, 0.08, 0.08, o.buckle, 0.2, 0.08, 0);
    o.torso(chest, 0.6, true);
    const head = group(chest, 0, 0.62, 0);
    o.head(head);
    o.seatedLegs(seated);
    const fwd = group(chest, 0, 0, 0); // both hands to the front
    for (const z of [0.31, -0.31]) arm(fwd, z, [[0, 0.52, z], [0.22, 0.25, z * 0.9], [0.55, 0.34, z * 0.6]], [0.6, 0.36, z * 0.55]);
    const cheer = group(chest, 0, 0, 0);
    arm(cheer, -0.31, [[0, 0.52, -0.31], [0.22, 0.25, -0.28], [0.55, 0.34, -0.19]], [0.6, 0.36, -0.17]);
    const raised = group(cheer, 0, 0.52, 0.31); // turns at the shoulder
    arm(raised, 0, [[0, 0, 0], [0.3, 0.1, 0.16], [0.62, 0.4, 0.2]], [0.67, 0.46, 0.2]);

    const standing = group(scene, -1.0, 0, 0.35, 0, -0.75, 0);
    const body = group(standing, 0, 0, 0);
    o.standingLegs(body);
    const sChest = group(body, 0, 0.86, 0);
    box(sChest, 0.38, 0.62, 0.5, o.tunic, 0, 0.31, 0);
    box(sChest, 0.4, 0.07, 0.52, o.belt, 0, 0.06, 0);
    box(sChest, 0.05, 0.08, 0.08, o.buckle, 0.2, 0.06, 0);
    o.torso(sChest, 0.62, false);
    const sHead = group(sChest, 0, 0.64, 0);
    o.head(sHead);
    anim.push((t) => { chest.scale.y = 1 + Math.sin(t * ((PI * 2) / 4)) * 0.015; });
    return { arm, seated, chest, head, fwd, cheer, raised, standing, body, sChest, sHead };
  };
  const eyes = (p: Object3D, m: Solid) => {
    for (const z of [0.08, -0.08]) box(p, 0.05, 0.05, 0.05, m, 0.17, 0.2, z);
  };

  return {
    scene, UP, mat, own, steel, unlit, glowing, put, solid, group, box, cyl, cone, ball, rock, torus, seg, path, noise, seeded, glowTex, halo,
    many, gear, anim, reg, state, sky, makeFire, makeSparks, makeRing, person, eyes,
  };
}

// ---------- a finished scene: its levels, its poses and its frames ----------

// How each pose is tried out to see what moves: its samples, and how far the clock goes between them.
const TRIALS: [Pose, number, number][] = [["rest", 160, 0.37], ["cheer", 26, 0.1], ["stand", 6, 0.1], ["victory", 80, 0.05]];

// dress(level): colours and lights a level changes; onPose(pose): what each pose shows. Both are called here too.
export function finish(stage: Stage, { dress, onPose }: { dress(level: number): void; onPose(pose: Pose): void }): ClassScene {
  const { scene, gear, anim, state } = stage;
  const setLevel = (level: number) => {
    for (const { o, min, max } of gear) o.visible = level >= min && level <= max;
    dress(level);
  };
  const setPose = (pose: Pose) => {
    state.pose = pose;
    state.poseT = 0;
    onPose(pose);
  };
  setLevel(1);
  setPose("rest");

  // Shadows cost the most (the fire draws them six ways): far and tiny things cast none.
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.castShadow || !isPlainMesh(o)) return;
    o.geometry.computeBoundingSphere();
    const s = o.geometry.boundingSphere!.clone().applyMatrix4(o.matrixWorld);
    if (s.radius < 0.06 || Math.hypot(s.center.x, s.center.z) - s.radius > 4.3) o.castShadow = false;
  });
  mergeStill(stage, setPose);

  return {
    scene,
    setLevel,
    setPose,
    animate({ t, dt, since, fire, boost }) {
      state.poseT = since;
      state.fire = FIRE_SCALE[fire] * boost;
      for (const f of anim) f(t, dt);
    },
  };
}

const isPlainMesh = (o: Object3D): o is Mesh<BufferGeometry, Solid> => (o as Mesh).isMesh && !(o as InstancedMesh).isInstancedMesh;

// What never moves is merged, by material, into the nearest thing that does: a tenth of the draw calls.
function mergeStill({ scene, gear, anim, own, state }: Stage, setPose: (pose: Pose) => void) {
  const all: { o: Object3D; matrix: Matrix4; visible: boolean }[] = [];
  const stay = new Set<Object3D>([scene]);
  scene.traverse((o) => {
    o.updateMatrix();
    all.push({ o, matrix: o.matrix.clone(), visible: o.visible });
  });
  for (const g of gear) stay.add(g.o);
  const look = () => {
    for (const { o, matrix, visible } of all) {
      if (stay.has(o)) continue;
      o.updateMatrix();
      if (o.visible !== visible || o.matrix.elements.some((e, i) => Math.abs(e - matrix.elements[i]) > 1e-6)) stay.add(o);
    }
  };
  for (const [pose, samples, step] of TRIALS) {
    setPose(pose);
    for (let i = 0; i < samples; i++) {
      state.poseT = i * 0.05;
      for (const f of anim) f(i * step, 0);
      look();
    }
  }
  setPose("rest");
  for (const f of anim) f(0, 0);
  scene.updateMatrixWorld(true);

  const bins = new Map<string, { into: Object3D; material: Solid; list: Mesh<BufferGeometry, Solid>[] }>();
  for (const { o } of all) {
    if (!isPlainMesh(o) || o.children.length || stay.has(o) || o.renderOrder) continue;
    const m = o.material;
    if (m.transparent || m.map || m.vertexColors || m.side !== FrontSide) continue;
    let into = o.parent!;
    while (!stay.has(into)) into = into.parent!;
    const key = [into.id, m.userData.kind || m.id, o.castShadow, o.receiveShadow].join("|");
    const bin = bins.get(key);
    if (bin) bin.list.push(o);
    else bins.set(key, { into, material: m, list: [o] });
  }
  const whites = new Map<string, MeshStandardMaterial>(); // one white material per kind: the colours go to the corners
  const v = new Vector3();
  for (const { into, material, list } of bins.values()) {
    const kind: string | undefined = material.userData.kind;
    const pos: number[] = [], col: number[] = [], back = into.matrixWorld.clone().invert();
    for (const o of list) {
      const p = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry).attributes.position;
      const to = back.clone().multiply(o.matrixWorld), c = o.material.color;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(to);
        pos.push(v.x, v.y, v.z);
        if (kind) col.push(c.r, c.g, c.b);
      }
    }
    const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(pos, 3));
    geometry.computeVertexNormals(); // the shadow lookup needs normals, even with flat shading
    let look: Material = material;
    if (kind) {
      geometry.setAttribute("color", new Float32BufferAttribute(col, 3));
      look = whites.get(kind) ?? own(0xffffff, { vertexColors: true, ...material.userData.opts });
      whites.set(kind, look as MeshStandardMaterial);
    }
    const merged = new Mesh(geometry, look);
    merged.castShadow = list[0].castShadow;
    merged.receiveShadow = list[0].receiveShadow;
    into.add(merged);
  }
  for (const { list } of bins.values()) {
    for (const o of list) {
      o.geometry.dispose();
      o.removeFromParent();
    }
  }
  // Groups left empty go too, the inner ones first.
  for (const { o } of all.reverse()) if (o.type === "Group" && !o.children.length && !stay.has(o)) o.removeFromParent();
}
