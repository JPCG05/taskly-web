// The page's movement: what opens, closes or changes place goes there instead of jumping. Everything here changes
// the page at once (update) and then draws the way from where things were, so a press never waits for a movement and
// a second press goes on from wherever the first one had got to. With prefers-reduced-motion, or in a browser
// without the Web Animations API, update is all that happens.
import { flushSync } from "react-dom";

export const EASE = "cubic-bezier(0.2, 0, 0, 1)"; // quick to leave, slow to arrive
const OPEN_MS = 460;
const FOLD_MS = 380;

export function canMove(): boolean {
  return typeof document !== "undefined" && "animate" in Element.prototype && !matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// ---------- The Quest: the bar and the camp ----------

type Seen = { top: number; height: number; work: number; scene?: DOMRect; corners: string; shown: number };
type Running = { panel: Animation; from: number; to: number; stop: () => void };
let running: Running | undefined;

// How tall the panel looks now: part of the way when a movement is under way.
function height(hud: HTMLElement): number {
  if (!running) return hud.offsetHeight;
  const done = running.panel.effect?.getComputedTiming().progress ?? 1;
  return running.from + (running.to - running.from) * done;
}

const parts = (hud: HTMLElement) => Array.from(hud.querySelectorAll<HTMLElement>(
  ".camp-head, .quest-col > :not(.character-sheet), .character-sheet > :not(.scene-slot), .bar-top > *, .bar-more, .knight-camp",
)).filter((part) => !part.closest(".hud-ghost"));

function look(hud: HTMLElement): Seen {
  const scene = hud.querySelector<HTMLElement>(".scene-slot > .scene");
  const some = parts(hud);
  return {
    top: hud.getBoundingClientRect().top,
    height: height(hud),
    work: hud.nextElementSibling?.getBoundingClientRect().top ?? 0,
    scene: scene?.getBoundingClientRect(),
    corners: scene ? getComputedStyle(scene).borderRadius : "0px",
    shown: some.length ? Number(getComputedStyle(some[some.length >> 1]).opacity) : 1,
  };
}

// The panel grows into the camp or folds into the bar: the scene travels between its two places (it's one canvas,
// HeroScene.tsx), the tasks under the panel move with its edge, what was in it fades and what comes in follows.
export function morphQuest(hud: HTMLElement | null, update: () => void): void {
  if (!hud || !canMove()) return update();
  const from = look(hud);
  const ghost = document.createElement("div");
  ghost.className = "hud-ghost";
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  const old = document.createElement("div");
  for (const child of hud.children) if (!child.classList.contains("hud-ghost")) old.append(child.cloneNode(true));
  for (const scene of old.querySelectorAll(".scene")) scene.remove();
  for (const named of old.querySelectorAll("[id]")) named.removeAttribute("id");
  ghost.append(old);
  running?.stop();

  const toggled = document.activeElement?.closest(".camp-toggle") != null;
  flushSync(update);
  if (toggled) hud.querySelector<HTMLElement>(".camp-toggle")?.focus({ preventScroll: true });

  const to = look(hud);
  const opening = to.height > from.height;
  const timing: KeyframeAnimationOptions = { duration: opening ? OPEN_MS : FOLD_MS, easing: EASE, fill: "backwards" };
  const all: Animation[] = [];
  const play = (el: Element, frames: Keyframe[], options: KeyframeAnimationOptions = timing) => {
    const animation = el.animate(frames, options);
    all.push(animation);
    return animation;
  };

  // The panel's edge. Folding, the old one stays behind the bar, as tall as it was, and is cut shorter.
  const tall = Math.max(from.height, to.height);
  ghost.style.height = `${from.height}px`;
  hud.append(ghost);
  hud.classList.toggle("folding", !opening);
  const cut = (shown: number) => ({ clipPath: `inset(0 0 ${tall - shown}px 0 round 30px)` });
  const panel = play(opening ? hud : ghost, [cut(from.height), cut(to.height)]);
  if (from.top !== to.top) play(hud, [{ translate: `0 ${from.top - to.top}px` }, { translate: "0 0" }]);
  if (hud.nextElementSibling) play(hud.nextElementSibling, [{ transform: `translateY(${from.work - to.work}px)` }, { transform: "none" }]);
  play(old, [{ opacity: from.shown }, { opacity: 0 }], { duration: 120, easing: "ease-out", fill: "both" });

  // The scene. Its canvas keeps the larger size on the way (knightWorld.ts), cut by the frame, so it isn't made anew
  // on every frame.
  const scene = hud.querySelector<HTMLElement>(".scene-slot > .scene");
  const canvas = scene?.querySelector("canvas");
  if (scene && from.scene?.width && to.scene?.width) {
    const [a, b] = [from.scene, to.scene];
    const big = a.width > b.width ? a : b;
    if (canvas) canvas.dataset.hold = `${Math.round(big.width)},${Math.round(big.height)}`;
    play(scene, [
      { transform: `translate(${a.left - b.left}px, ${a.top - from.top - (b.top - to.top)}px)`, width: `${a.width}px`, height: `${a.height}px`, borderRadius: from.corners },
      { transform: "none", width: `${b.width}px`, height: `${b.height}px`, borderRadius: to.corners },
    ]);
  }
  const sheet = hud.querySelector(".character-sheet");
  if (sheet) play(sheet, [{ backgroundColor: "transparent", boxShadow: "none" }, {}], { ...timing, duration: 300 });

  // What comes in, from the top down.
  parts(hud)
    .map((el) => ({ el, at: el.getBoundingClientRect() }))
    .sort((x, y) => x.at.top - y.at.top || x.at.left - y.at.left)
    .forEach(({ el }, i) => play(el, [{ opacity: 0, translate: `0 ${opening ? 14 : -6}px` }, { opacity: 1, translate: "0 0" }],
      { duration: opening ? 340 : 240, delay: opening ? 50 + Math.min(i, 9) * 22 : 80, easing: EASE, fill: "backwards" }));

  const mine: Running = {
    panel, from: from.height, to: to.height,
    stop() {
      for (const animation of all) animation.cancel();
      ghost.remove();
      hud.classList.remove("folding");
      delete canvas?.dataset.hold;
      if (running === mine) running = undefined;
    },
  };
  running = mine;
  Promise.all(all.map((animation) => animation.finished)).then(mine.stop, () => {}); // cancelled: stopped already
}

// ---------- Screens, lists and views ----------

// The page's part that changes slides a little, the way the tabs go (1: to the right, -1, or 0 for no direction),
// while the header, the Quest and the tabs stay still (style.css, "Movement").
export function turn(way: number, update: () => void): void {
  if (!canMove() || !document.startViewTransition) return update();
  const root = document.documentElement;
  root.dataset.turn = String(Math.sign(way));
  const moving = document.startViewTransition(() => flushSync(update));
  latest = moving;
  moving.ready.catch(() => {}); // skipped by the next one
  const done = () => {
    if (latest === moving) delete root.dataset.turn;
  };
  moving.finished.then(done, done);
}
let latest: ViewTransition | undefined;

// ---------- Windows ----------

// Where the last press was: a window opens from there.
let pressed: DOMRect | undefined;
if (typeof document !== "undefined") {
  document.addEventListener("click", (e) => {
    pressed = (e.target as Element).closest?.("button, article")?.getBoundingClientRect();
  }, true);
}

const wide = () => matchMedia("(min-width: 700px)").matches;

function away(dialog: HTMLElement, place: DOMRect | undefined, share: number, scale: number): Keyframe {
  if (!wide() || !place) return { opacity: 0, transform: "translateY(64px)" };
  const at = dialog.getBoundingClientRect();
  const x = place.left + place.width / 2 - (at.left + at.width / 2), y = place.top + place.height / 2 - (at.top + at.height / 2);
  return { opacity: 0, transform: `translate(${x * share}px, ${y * share}px) scale(${scale})` };
}

export function openWindow(dialog: HTMLDialogElement | null): void {
  dialog?.showModal();
  if (!dialog || !canMove()) return;
  dialog.animate([away(dialog, pressed, 0.3, 0.86), { opacity: 1, transform: "none" }], { duration: 340, easing: EASE });
  dialog.animate({ opacity: [0, 1] }, { duration: 240, easing: "ease-out", pseudoElement: "::backdrop" });
}

// then: what takes it off the page, once it has gone (at once without movement). to: what it goes into.
const leaving = new WeakSet<HTMLElement>();
export function closeWindow(dialog: HTMLDialogElement | null, then: () => void, to?: Element | null): void {
  if (!dialog || !canMove()) return then();
  if (leaving.has(dialog)) return;
  leaving.add(dialog);
  const options: KeyframeAnimationOptions = { duration: to ? 280 : 200, easing: "cubic-bezier(0.4, 0, 0.8, 0.4)", fill: "forwards" };
  dialog.animate({ opacity: [1, 0] }, { ...options, pseudoElement: "::backdrop" });
  dialog.animate([{ opacity: 1, transform: "none" }, away(dialog, to?.getBoundingClientRect() ?? pressed, to ? 0.8 : 0.12, to ? 0.25 : 0.94)], options)
    .finished.then(then, then);
}

// ---------- Opening the app ----------

// index.html draws the mark at once, as an installed app's splash screen does; it gives way to the page here.
export function welcome(): void {
  const boot = document.getElementById("boot");
  if (!boot || boot.dataset.going) return;
  boot.dataset.going = "true";
  if (!canMove()) return boot.remove();
  boot.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: "ease-out", fill: "forwards" }).finished.then(() => boot.remove(), () => boot.remove());
  boot.firstElementChild?.animate([{ transform: "none" }, { transform: "scale(1.12)" }], { duration: 260, easing: "ease-out", fill: "forwards" });
  document.querySelectorAll(".app > .top, .app > .lists-row, .content > *, .app > .tabbar").forEach((el, i) => {
    const up = el.matches(".tabbar") ? 40 : 18;
    el.animate([{ opacity: 0, translate: `0 ${up}px` }, { opacity: 1, translate: "0 0" }], { duration: 420, delay: 60 + i * 50, easing: EASE, fill: "backwards" });
  });
}
