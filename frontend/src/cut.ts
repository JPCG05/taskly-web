// Long columns and sections show their first few tasks and "Show 10 more" (the wide layout's tasks, the Quest's
// trackers). What is hidden is settled as the group is first drawn and only ever shrinks: a task that arrives
// later (just added, dropped on the column, finished here) always shows, and one that showed never goes away.
import { useRef, useState } from "react";

// hidden: the ids still hidden. Drops those that show now, and answers what shows.
export function cutItems<T>(items: T[], idOf: (item: T) => string, max: number, hidden: Set<string>): T[] {
  return items.filter((item, index) => {
    if (index < max) hidden.delete(idOf(item));
    return !hidden.has(idOf(item));
  });
}

export type Cut<T> = { shown: T[]; more: string; flip: () => void }; // more: the button's words, "" for no button

// always: an id to show wherever it is (a task opened from search).
export function useCut(always?: string | null) {
  const hidden = useRef(new Map<string, Set<string>>());
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());

  return function cut<T>(group: string, items: T[], idOf: (item: T) => string, max: number): Cut<T> {
    const flip = () => {
      hidden.current.delete(group); // folded again, it's settled afresh
      setOpen((was) => {
        const next = new Set(was);
        if (!next.delete(group)) next.add(group);
        return next;
      });
    };
    if (open.has(group)) return { shown: items, more: items.length > max + 1 ? "Show fewer" : "", flip };
    let ids = hidden.current.get(group);
    if (!ids) hidden.current.set(group, (ids = new Set(items.length > max + 1 ? items.slice(max).map(idOf) : []))); // one alone isn't worth a button
    if (always) ids.delete(always);
    const shown = cutItems(items, idOf, max, ids);
    const rest = items.length - shown.length;
    return { shown, more: rest > 0 ? `Show ${rest} more` : "", flip };
  };
}
