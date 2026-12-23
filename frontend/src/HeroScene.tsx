// Where the hero's scene shows. There is one scene (KnightScene), kept in an element of its own (host) that moves
// between the folded bar, the camp and the phone's Quest tab, so opening one never loads the 3D world again.
import { useLayoutEffect, useRef, useState } from "react";

export function useSceneHost(): HTMLElement {
  const [host] = useState(() => {
    const element = document.createElement("div");
    element.className = "scene";
    return element;
  });
  return host;
}

export function SceneSlot({ host }: { host: HTMLElement }) {
  const slot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    slot.current!.append(host);
  }, [host]);
  return <div className="scene-slot" ref={slot} />;
}
