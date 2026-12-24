// Where the hero's scene shows. There is one scene (KnightScene), kept in an element of its own (host) that moves
// between the folded bar, the camp and the phone's Quest tab, so opening one never loads the 3D world again. The
// recap's window takes it from the one on the page, which gets it back when the window has gone.
import { useLayoutEffect, useRef, useState } from "react";

export function useSceneHost(): HTMLElement {
  const [host] = useState(() => {
    const element = document.createElement("div");
    element.className = "scene";
    return element;
  });
  return host;
}

const slots = new WeakMap<HTMLElement, HTMLElement[]>(); // a host's slots on the page, the one that has it last

export function SceneSlot({ host }: { host: HTMLElement }) {
  const slot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const mine = slot.current!;
    slots.set(host, [...(slots.get(host) ?? []), mine]);
    mine.append(host);
    return () => {
      const left = (slots.get(host) ?? []).filter((other) => other !== mine);
      slots.set(host, left);
      // None left: it leaves with its slot, as motion.ts expects.
      if (left.length > 0 && host.parentElement === mine) left[left.length - 1].append(host);
    };
  }, [host]);
  return <div className="scene-slot" ref={slot} />;
}
