// The 3D knight for the card in Claude and Duet (taskly/knight_card.html): vite.card.config.ts builds this with
// three into one script, which the server puts inside the card's HTML after the card's own script.
import { buildKnightScene } from "./knightCamp";
import { createWorld, type World, type WorldState } from "./knightWorld";

declare global {
  interface Window {
    tasklyKnight?: (make: (canvas: HTMLCanvasElement, initial: WorldState) => World) => void;
  }
}

window.tasklyKnight?.((canvas, initial) => createWorld(canvas, initial, buildKnightScene));
