// Desktop or phone layout: the design switches at 700px (half a window on a laptop). Sizes switch in style.css at the same
// width; this is for the places where the layout itself differs (ListsPage.tsx: the lists as tabs, the Quest bar, the pinned row).
import { useCallback, useSyncExternalStore } from "react";

export const WIDE = "(min-width: 700px)"; // also in style.css

const queries = new Map<string, MediaQueryList>();

export function useMedia(media: string): boolean {
  let query = queries.get(media);
  if (!query) queries.set(media, (query = matchMedia(media)));
  const list = query;
  const subscribe = useCallback((changed: () => void) => {
    list.addEventListener("change", changed);
    return () => list.removeEventListener("change", changed);
  }, [list]);
  return useSyncExternalStore(subscribe, () => list.matches);
}

export const useWide = (): boolean => useMedia(WIDE);
