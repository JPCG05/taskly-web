// The AI's words as they appear. They come in bursts, a sentence at a time from some AIs, so they're let out evenly:
// faster the more is waiting, so the text is never far behind what has come. With prefers-reduced-motion, or while
// the page is hidden, they show as they come.
const TICK_MS = 33;
const LEAST = 90; // characters a second
const CATCH_UP_S = 0.5; // what's waiting is let out in about this long

const atOnce = () => typeof document !== "undefined" && (document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches);

export type Typist = {
  add: (text: string, fresh: boolean) => void; // fresh: it begins a bubble
  done: () => Promise<void>; // when all of it shows
  stop: () => void; // shows no more of it
};

export function typist(show: (bubbles: string[]) => void): Typist {
  let bubbles: string[] = [];
  let shown = 0; // characters, over all bubbles
  let last = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let waiting: (() => void)[] = [];
  const total = () => bubbles.reduce((sum, text) => sum + text.length, 0);

  function rest() {
    clearInterval(timer);
    timer = undefined;
    waiting.forEach((go) => go());
    waiting = [];
  }

  function tick() {
    const now = Date.now();
    const all = total();
    shown = atOnce() ? all : Math.min(all, shown + ((now - last) / 1000) * Math.max(LEAST, (all - shown) / CATCH_UP_S));
    last = now;
    show(cut(bubbles, Math.floor(shown)));
    if (shown >= all) rest();
  }

  return {
    add(text, fresh) {
      if (fresh || bubbles.length === 0) bubbles = [...bubbles, text];
      else bubbles = [...bubbles.slice(0, -1), bubbles.at(-1)! + text];
      if (timer !== undefined) return;
      last = Date.now();
      timer = setInterval(tick, TICK_MS);
    },
    done: () => (timer === undefined ? Promise.resolve() : new Promise((go) => waiting.push(go))),
    stop: rest,
  };
}

// The first `count` characters of the bubbles, never half of an emoji.
export function cut(bubbles: string[], count: number): string[] {
  const some: string[] = [];
  for (const text of bubbles) {
    if (count <= 0) break;
    const half = count < text.length && /[\uD800-\uDBFF]/.test(text[count - 1]);
    some.push(text.slice(0, half ? count - 1 : count));
    count -= text.length;
  }
  return some.filter((text) => text.trim() !== "");
}

// Text on its way, with a **bold** that isn't closed yet closed, so its stars don't show.
export function tidy(text: string): string {
  const start = text.lastIndexOf("\n") + 1;
  const line = text.slice(start).replace(/(^|[^*])\*$/, "$1"); // half of a pair, or a list's mark
  if ((line.split("**").length - 1) % 2 === 0) return text.slice(0, start) + line;
  return text.slice(0, start) + (line.endsWith("**") ? line.slice(0, -2) : `${line}**`);
}
