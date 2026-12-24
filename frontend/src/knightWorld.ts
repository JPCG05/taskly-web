// The hero's world, in three.js: the renderer, the camera and the loop over a class's scene (classScene.ts; the
// knight's is knightCamp.ts). KnightScene loads it lazily, and card.ts puts it on the card in Claude and Duet.
// Everything is built from primitives: no model files, nothing fetched.
// - update() takes what the scene shows (level, fire) and the celebration to play: a new event plays from its
//   start, over one still playing, and the hero sits down again at its end.
// - still: one frame and no loop (reduced motion, the page hidden, the scene off screen). A celebration cut
//   short that way plays from its start when the loop is back.
// - calm: about 30 frames a second instead of the screen's, for a scene that is always there (the folded bar).
// - week: the recap's. The lanterns hang over the fire and the camera goes from one of its places (SHOTS) to the
//   next; a level gained meanwhile makes the fire flare. Without it the scene is as it always was.
// - dispose() frees every geometry, material and texture, then the renderer and its context.
import {
  ACESFilmicToneMapping, type BufferGeometry, type InstancedMesh, type Light, type Material, type Mesh, type Object3D, PCFShadowMap,
  PerspectiveCamera, Texture, Vector2, Vector3, WebGLRenderer,
} from "three";
import { BOSS_RISE_MS, CELEBRATION_MS } from "./celebrations";
import type { BuildScene, Pose, Shot, Week } from "./classScene";
import type { Fire } from "./gameRules";
import { createLanterns, type Lanterns } from "./lanterns";

export type WorldState = { level: number; fire: Fire; act: "day" | "boss" | null; event?: string; still: boolean; calm?: boolean; week?: Week };
export type World = { update(state: WorldState): void; dispose(): void };

const BOOST: Record<Pose, number> = { rest: 1, cheer: 1.15, stand: 1, victory: 1.4 };
const TARGET = new Vector3(-0.25, 1.05, 0);
// The fire barely moves its light, so its shadows (six faces of a cube) are redrawn about 20 times a second only.
const SHADOW_S = 0.045; // every third frame at 60 Hz
// The recap's places for the camera: how far, how high, and what it looks at (x, y).
const SHOTS: Record<Shot, [number, number, number, number]> = {
  wide: [10.2, 1.75, -0.2, 1.75], days: [9, 1.6, -0.2, 1.85], near: [8.1, 2, -0.55, 1.5], sit: [8.2, 2, -0.2, 1.5],
};
const FLARE = 0.35;
const CALM_MS = 30; // every second frame at 60 Hz

export function createWorld(canvas: HTMLCanvasElement, initial: WorldState, build: BuildScene): World {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" }); // throws without WebGL
  try {
    return worldOn(renderer, canvas, initial, build);
  } catch (error) {
    // Nothing half-built keeps the context: the page shows its fallback instead.
    renderer.dispose();
    renderer.forceContextLoss();
    throw error;
  }
}

function worldOn(renderer: WebGLRenderer, canvas: HTMLCanvasElement, initial: WorldState, build: BuildScene): World {
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const shown = build();
  const camera = new PerspectiveCamera(38, 16 / 9, 0.1, 200);

  let state = initial;
  let clock = 0; // seconds of loop, the world's time
  let actAt: number | undefined; // when the celebration began, on that clock
  let pose: Pose = "rest";
  let poseAt = 0;
  let last: number | undefined;
  let shadowsAt = -1;
  let looping = false;
  let lanterns: Lanterns | undefined;
  let litAt = 0; // when the week's lanterns were lit, on the clock
  let shot: number[] | undefined; // where the recap's camera is on its way
  let flare = 0;
  let disposed = false;

  const fit = () => {
    // On its way between the bar and the camp (motion.ts) the canvas keeps one size, and its frame cuts it.
    const [w, h] = canvas.dataset.hold?.split(",").map(Number) ?? [canvas.clientWidth, canvas.clientHeight];
    if (!w || !h) return false;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const size = renderer.getSize(new Vector2());
    if (size.x !== w || size.y !== h || renderer.getPixelRatio() !== ratio) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    return true;
  };

  const take = (next: Pose, at: number) => {
    pose = next;
    poseAt = at;
    shown.setPose(next);
  };

  // The pose the celebration is in now.
  const follow = () => {
    if (actAt === undefined || !state.act) {
      if (pose !== "rest") take("rest", clock);
      return;
    }
    const ms = (clock - actAt) * 1000;
    if (ms >= CELEBRATION_MS[state.act]) {
      actAt = undefined;
      take("rest", clock);
    } else if (state.act === "day") {
      if (pose !== "cheer") take("cheer", actAt);
    } else if (ms >= BOSS_RISE_MS) {
      if (pose !== "victory") take("victory", actAt + BOSS_RISE_MS / 1000);
    } else if (pose !== "stand") {
      take("stand", actAt);
    }
  };

  const draw = (dt: number) => {
    if (!fit()) return;
    // A still frame can't move, so it celebrates with the fire alone.
    const boost = state.still && state.act ? BOOST[state.act === "boss" ? "victory" : "cheer"] : BOOST[pose];
    flare *= Math.exp(-dt * 1.2);
    shown.animate({ t: clock, dt, since: clock - poseAt, fire: state.fire, boost: boost + flare });
    if (lanterns) lanterns.root.visible = state.week !== undefined;
    if (state.week) film(state.week, dt);
    else stand();
    if (state.still || clock - shadowsAt >= SHADOW_S) {
      renderer.shadowMap.needsUpdate = true;
      shadowsAt = clock;
    }
    renderer.render(shown.scene, camera);
  };

  // At the fire, every day.
  const stand = () => {
    // From the clock alone: a scene that pauses stays where it was, and goes on from there.
    const angle = 0.18 + Math.sin((clock * Math.PI * 2) / 22) * 0.12;
    const distance = 7.4 + Math.sin((clock * Math.PI * 2) / 30) * 0.25;
    camera.position.set(TARGET.x + Math.sin(angle) * distance, 2.15, TARGET.z + Math.cos(angle) * distance);
    camera.lookAt(TARGET);
  };

  // The recap: its lanterns, and the camera easing to the place it was given.
  const film = (week: Week, dt: number) => {
    if (!lanterns) {
      lanterns = createLanterns();
      shown.scene.add(lanterns.root);
    }
    lanterns.animate(week, clock, dt, clock - litAt, camera.aspect, state.still);
    const to = SHOTS[week.shot];
    const share = state.still ? 1 : 1 - Math.exp(-dt * 1.9);
    shot = shot ? shot.map((v, i) => v + (to[i] - v) * share) : [...to];
    const [distance, height, x, y] = shot;
    const angle = 0.14 + Math.sin((clock * Math.PI * 2) / 24) * 0.08;
    camera.position.set(x + Math.sin(angle) * distance, height, Math.cos(angle) * distance);
    camera.lookAt(x, y, 0);
  };

  const frame = (now: number) => {
    if (state.calm && last !== undefined && now - last < CALM_MS) return;
    const dt = last === undefined ? 0 : Math.min((now - last) / 1000, 0.1);
    last = now;
    clock += dt;
    follow();
    draw(dt);
  };

  const update = (next: WorldState) => {
    if (disposed) return;
    const before = state;
    state = { ...next };
    if (next.level !== before.level) shown.setLevel(next.level);
    if (next.week && before.week && next.level > before.level && !next.still) flare = FLARE;
    if (next.week?.lit && !before.week?.lit) litAt = clock;
    if (!next.week) shot = undefined;
    if (!next.act) actAt = undefined;
    else if (next.act !== before.act || next.event !== before.event) {
      actAt = clock;
      take("rest", clock); // the next frame takes the new one's first pose
    }
    if (next.still) {
      if (looping) renderer.setAnimationLoop(null);
      looping = false;
      last = undefined;
      if (pose !== "rest") take("rest", clock);
      if (actAt !== undefined) actAt = clock;
      draw(0);
    } else if (!looping) {
      looping = true;
      last = undefined;
      if (actAt !== undefined) actAt = clock;
      renderer.setAnimationLoop(frame);
    }
  };

  shown.setLevel(initial.level);
  if (initial.act) actAt = 0;
  take("rest", 0);
  update(initial);

  return {
    update,
    dispose() {
      if (disposed) return;
      disposed = true;
      renderer.setAnimationLoop(null);
      disposeTree(shown.scene);
      // A context that is already lost (the scene's fallback case) has no WEBGL_lose_context to call.
      const lost = renderer.getContext().isContextLost();
      renderer.dispose();
      if (!lost) renderer.forceContextLoss();
    },
  };
}

// Frees every geometry, material and texture under root, the lights' shadow resources and the instances' places
// and colours. Shared ones are collected in a Set, so each is disposed once.
function disposeTree(root: Object3D) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  root.traverse((o) => {
    if ((o as Light).isLight) (o as Light).dispose();
    if ((o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).dispose();
    const m = o as Mesh;
    if (m.geometry) geometries.add(m.geometry);
    if (m.material) for (const x of Array.isArray(m.material) ? m.material : [m.material]) materials.add(x);
  });
  for (const g of geometries) g.dispose();
  for (const m of materials) {
    for (const value of Object.values(m)) if (value instanceof Texture) value.dispose();
    m.dispose();
  }
}
