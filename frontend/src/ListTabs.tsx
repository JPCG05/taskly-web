// The wide layout's tabs: Today, then the lists, as many as fit in the row. The rest are in "All lists", which has
// them all, with how many tasks are open, and "New list". When every list fits, a + makes a new one instead.
import { ChevronDown, Plus } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import type { TaskList } from "./api";
import { fitting } from "./fitting";
import { useDismiss } from "./useDismiss";

type Props = {
  lists: TaskList[];
  chosen: string | null; // null: Today
  online: boolean;
  onToday: () => void;
  onList: (id: string) => void;
  onNew: () => void;
};

export function ListTabs({ lists, chosen, online, onToday, onList, onNew }: Props) {
  const [open, setOpen] = useState(false);
  const [fit, setFit] = useState(lists.length);
  const row = useRef<HTMLDivElement>(null);
  const ruler = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useDismiss(open, () => setOpen(false), row, button);
  const names = lists.map((list) => list.name).join("\n");

  // The ruler holds every pill, unseen, so their widths are known whichever show.
  useLayoutEffect(() => {
    const measure = () => {
      if (!row.current || !ruler.current) return;
      const widths = Array.from(ruler.current.children, (pill) => pill.getBoundingClientRect().width);
      setFit(fitting(widths.slice(2), row.current.clientWidth - 8 - widths[0], widths[1], 52));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(row.current!);
    observer.observe(ruler.current!); // the font arriving
    return () => observer.disconnect();
  }, [names]);

  const all = fit >= lists.length;
  const hidden = all ? undefined : lists.slice(fit).find((list) => list.id === chosen);
  const pick = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  const offline = online ? undefined : "Needs a connection";

  return (
    <div className="list-tabs" ref={row}>
      <div className="ruler-box" aria-hidden="true"><div className="pills ruler" ref={ruler}>
        <span className="pill">Today</span>
        <span className="pill">All lists<ChevronDown size={15} /></span>
        {lists.map((list) => <span key={list.id} className="pill">{list.name}</span>)}
      </div></div>
      <nav className="pills" aria-label="Lists">
        <button type="button" className="pill" aria-current={chosen === null ? "page" : undefined} onClick={onToday}>Today</button>
        {lists.slice(0, fit).map((list) => (
          <button key={list.id} type="button" className="pill" aria-current={list.id === chosen ? "page" : undefined} onClick={() => onList(list.id)}>{list.name}</button>
        ))}
        {all ? (
          <button type="button" className="pill new-list" aria-label="new list" title={offline ?? "New list"} disabled={!online} onClick={onNew}>
            <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
          </button>
        ) : (
          <button type="button" className="pill all-lists" ref={button} aria-expanded={open} aria-current={hidden ? "page" : undefined} onClick={() => setOpen(!open)}>
            <span>{hidden ? hidden.name : "All lists"}</span>
            <ChevronDown size={15} aria-hidden="true" />
          </button>
        )}
        {open && !all && (
          <div className="menu-items lists-menu">
            {lists.map((list) => (
              <button key={list.id} type="button" aria-current={list.id === chosen ? "page" : undefined} onClick={pick(() => onList(list.id))}>
                <span>{list.name}</span>
                <small>{list.tasks.filter((task) => task.status !== "done").length || ""}</small>
              </button>
            ))}
            <button type="button" className="new-list" disabled={!online} title={offline} onClick={pick(onNew)}><Plus size={15} aria-hidden="true" />New list</button>
          </div>
        )}
      </nav>
    </div>
  );
}
