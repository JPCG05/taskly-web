// The recap's seven paper lanterns, Monday to Sunday, on a rope over the fire: the same for every class, so
// knightWorld.ts adds them to whichever scene it draws, the first time a recap asks for them. Each lights in its
// turn: gold for a cleared day, warm for one with some quests done, and it stays dark for one with none.
import {
  AdditiveBlending, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, SphereGeometry, Sprite,
  SpriteMaterial, SRGBColorSpace, TubeGeometry, Vector3,
} from "three";
import type { Week } from "./classScene";

export const LIGHT_AFTER_S = 0.5; // the first one, from the moment they're lit
export const LIGHT_EVERY_S = 0.42;
const LETTERS = [..."MTWTFSS"];
const PAPER = { off: new Color(0x8d8796), some: new Color(0xe39a56), full: new Color(0xffd777) };
const CENTRE = -0.2;
const BACK = -0.6;

// How lit each one should be, since seconds after the week was lit: 0 dark, 0.5 warm, 1 gold.
export function goals({ lights, lit }: Pick<Week, "lights" | "lit">, since: number): number[] {
  return LETTERS.map((_, i) => (lit && since >= LIGHT_AFTER_S + i * LIGHT_EVERY_S ? { off: 0, some: 0.5, full: 1 }[lights[i]] ?? 0 : 0));
}

// The day's letter, on both sides of the paper.
function paper(letter: string): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const g = canvas.getContext("2d");
  if (g) {
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 256, 128);
    g.fillStyle = "rgb(90 50 20 / 0.22)";
    for (let y = 12; y < 128; y += 17) g.fillRect(0, y, 256, 2);
    g.fillStyle = "#3a2010";
    g.font = "700 62px Archivo, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(letter, 64, 66);
    g.fillText(letter, 192, 66);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

// Bright by the paper and soon gone: over a light sky a wide glow turns white.
function halo(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d");
  if (g) {
    const light = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    light.addColorStop(0, "rgb(255 190 90 / 0.7)");
    light.addColorStop(0.35, "rgb(255 160 60 / 0.22)");
    light.addColorStop(1, "rgb(255 150 50 / 0)");
    g.fillStyle = light;
    g.fillRect(0, 0, 128, 128);
  }
  return new CanvasTexture(canvas);
}

export type Lanterns = { root: Group; animate(week: Week, t: number, dt: number, since: number, aspect: number, still: boolean): void };

export function createLanterns(): Lanterns {
  const root = new Group();
  const wood = new MeshBasicMaterial({ color: 0x3a2417, fog: false });
  const map = halo();
  const lamps = LETTERS.map((letter) => {
    const lamp = new Group();
    const skin = new MeshBasicMaterial({ map: paper(letter), color: PAPER.off.clone(), fog: false, toneMapped: false });
    const body = new Mesh(new SphereGeometry(0.2, 20, 12), skin);
    body.scale.y = 1.12;
    body.position.y = -0.33;
    const cap = new Mesh(new CylinderGeometry(0.085, 0.085, 0.05, 10), wood);
    cap.position.y = -0.1;
    const foot = new Mesh(new CylinderGeometry(0.08, 0.08, 0.05, 10), wood);
    foot.position.y = -0.56;
    const light = new SpriteMaterial({ map, blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, fog: false });
    const glow = new Sprite(light);
    glow.position.y = -0.33;
    lamp.add(body, cap, foot, glow);
    root.add(lamp);
    return { lamp, body, skin, glow, light, now: 0 };
  });

  // The rope is as wide as the picture allows, so a phone's shows all seven too.
  let rope: Mesh | undefined;
  let hungFor = 0;
  const hang = (aspect: number) => {
    if (Math.abs(aspect - hungFor) < 0.02) return;
    hungFor = aspect;
    const half = Math.min(3.1, 1.95 * aspect);
    const at = (u: number) => new Vector3(CENTRE + u * half, 3.02 + 0.3 * u * u, BACK);
    lamps.forEach(({ lamp }, i) => {
      lamp.position.copy(at((i - 3) / 3));
      lamp.scale.setScalar(Math.min(1.15, 0.78 + aspect * 0.22));
    });
    const points = Array.from({ length: 25 }, (_, i) => at(-3 + i / 4));
    const geometry = new TubeGeometry(new CatmullRomCurve3(points), 60, 0.012, 5);
    if (rope) {
      rope.geometry.dispose();
      rope.geometry = geometry;
    } else {
      rope = new Mesh(geometry, wood);
      root.add(rope);
    }
  };

  return {
    root,
    animate(week, t, dt, since, aspect, still) {
      hang(aspect);
      const to = goals(week, still ? Infinity : since);
      lamps.forEach((l, i) => {
        l.now += (to[i] - l.now) * (still ? 1 : 1 - Math.exp(-dt * 5));
        if (l.now <= 0.5) l.skin.color.copy(PAPER.off).lerp(PAPER.some, l.now * 2);
        else l.skin.color.copy(PAPER.some).lerp(PAPER.full, l.now * 2 - 1);
        l.light.opacity = Math.max(0, l.now - 0.25) * 1.15 * (1 + 0.06 * Math.sin(t * 5 + i * 2));
        l.glow.scale.setScalar(1.1 + l.now * 0.8);
        l.lamp.rotation.z = Math.sin(t * 0.9 + i * 0.8) * 0.05;
        l.body.rotation.y = Math.sin(t * 0.5 + i) * 0.12 - Math.PI; // a letter to the camera
      });
    },
  };
}
