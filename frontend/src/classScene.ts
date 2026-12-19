// What the world (knightWorld.ts) draws: a class's scene, which knows its levels, its poses and how it moves, but
// nothing of renderers, cameras or loops. Types only, so the page can name them without loading three.
import type { Scene } from "three";
import type { Fire } from "./gameRules";

// At the fire, celebrating a day there, getting up, and celebrating a fallen boss.
export type Pose = "rest" | "cheer" | "stand" | "victory";

// t: the world's clock; dt: since the last frame; since: seconds in this pose; boost: what a celebration adds to the fire.
export type Frame = { t: number; dt: number; since: number; fire: Fire; boost: number };
export type ClassScene = { scene: Scene; setLevel(level: number): void; setPose(pose: Pose): void; animate(frame: Frame): void };
export type BuildScene = () => ClassScene;
