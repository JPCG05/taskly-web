// The knight's scene: his camp (campScene.ts) and the knight in it (campKnight.ts), for the world to show.
import type { Object3D } from "three";
import { createKit } from "./campKit";
import { buildKnight, type Gear } from "./campKnight";
import { buildCamp } from "./campScene";
import type { ClassScene, Pose } from "./classScene";

export function buildKnightScene(): ClassScene {
  const gear: { o: Object3D; from: number; to: number }[] = [];
  const wear: Gear = (o, from, to = Infinity) => {
    gear.push({ o, from, to });
    return o;
  };
  const kit = createKit();
  const camp = buildCamp(kit, wear);
  const knight = buildKnight(kit, wear);
  camp.scene.add(...knight.parts);
  let pose: Pose = "rest";

  return {
    scene: camp.scene,
    setLevel(level) {
      for (const { o, from, to } of gear) o.visible = level >= from && level <= to;
      knight.setLevel(level);
    },
    setPose(next) {
      pose = next;
      knight.setPose(next);
      for (const o of camp.laidDown) o.visible = next === "rest" || next === "cheer";
    },
    animate({ t, dt, since, fire, boost }) {
      camp.animate(t);
      camp.burn(t, dt, fire, boost, pose === "victory" ? since : undefined);
      knight.animate(pose, t, since);
    },
  };
}
