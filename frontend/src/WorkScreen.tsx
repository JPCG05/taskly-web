// The wide layout's tasks, under the Quest bar: Today (from every list) or one list, as a list or as a board. The row
// over them stays at the top while the page scrolls: the name, a list's settings and "Due today" filter, the add bar
// and the two views. Long sections and columns show their first few (cut.ts).
import { CalendarCheck, Columns3, List, Settings2 } from "lucide-react";
import { useEffect, useState } from "react";
import { AddTask } from "./AddTask";
import type { TaskList } from "./api";
import { Board } from "./BoardScreen";
import { Empty } from "./Chrome";
import { ClearDone } from "./ClearDone";
import { dueToday, localDay } from "./due";
import { ListSettings } from "./ListSettings";
import type { QuestMarks } from "./questMarks";
import type { View } from "./screen";
import { StatusLine } from "./StatusLine";
import { TaskSections } from "./TaskSections";
import { latestFirst, openEntries, todayView } from "./today";
import { NOTHING_TODAY, TodayAdd, todaySections } from "./TodayScreen";
import { useChange } from "./useChange";
import { useHeightVar } from "./useHeightVar";
import type { Enqueue, Local } from "./useLocal";

const SHOWN = { open: 8, done: 3 };

type Props = {
  lists: TaskList[];
  list: TaskList | undefined; // none: Today
  view: View;
  me: string;
  marks: QuestMarks;
  local: Local;
  enqueue: Enqueue;
  found: string | null; // a task opened from search
  onView: (view: View) => void;
  onFocus: (taskId: string) => void;
  onDialog: (open: boolean) => void;
  onSessionLost: () => void;
};

export function WorkScreen({ lists, list, view, me, marks, local, enqueue, found, onView, onFocus, onDialog, onSessionLost }: Props) {
  const [settings, setSettings] = useState(false);
  const [dueOnly, setDueOnly] = useState(false); // "Due today": only the open tasks due today or overdue
  const { change, error } = useChange(onSessionLost);
  const pinned = useHeightVar("--stick-toolbar");
  const online = local.sync.connection === "online";
  // Worked out on every draw (each sync redraws, at least every 30 s), so it moves on at midnight.
  const now = new Date();

  useEffect(() => {
    if (found) setDueOnly(false);
  }, [found]);

  const today = list ? undefined : todayView(lists, now, [...marks.quests.keys()]);
  const due = list ? dueToday(list.tasks, now) : [];
  const entries = list ? (dueOnly ? due : list.tasks).map((task) => ({ task, list })) : [...openEntries(today!), ...today!.done];
  const sections = today
    ? todaySections(today, SHOWN)
    : [
        { key: "open", label: dueOnly ? "Due today" : "To do", entries: entries.filter(({ task }) => task.status !== "done"), max: SHOWN.open },
        { key: "done", label: "Done", entries: latestFirst(entries.filter(({ task }) => task.status === "done")), max: SHOWN.done },
      ];
  const shared = { marks, enqueue, onFocus, found };

  return (
    <div className="work">
      <div className="work-bar" ref={pinned}>
        <div className="work-name">
          <h1>{list ? list.name : "Today"}</h1>
          {list && (
            <button type="button" className="round" aria-label="list settings" title={online ? "List settings" : "Needs a connection"} disabled={!online}
                    aria-expanded={settings} onClick={() => setSettings(!settings)}>
              <Settings2 size={18} aria-hidden="true" />
            </button>
          )}
          {list && (due.length > 0 || dueOnly) && (
            <button type="button" className="filter" aria-pressed={dueOnly} onClick={() => setDueOnly(!dueOnly)}>
              <CalendarCheck size={16} strokeWidth={2.5} aria-hidden="true" />
              Due today
              <span className="count">{due.length}</span>
            </button>
          )}
        </div>
        {list ? (
          <AddTask listId={list.id} label="new task" placeholder={dueOnly ? "What needs doing today?" : "What needs doing?"}
            defaultDay={dueOnly ? localDay(now) : null} now={now} wide enqueue={enqueue} />
        ) : lists.length > 0 && <TodayAdd lists={lists} now={now} wide enqueue={enqueue} />}
        <div className="pills views" role="group" aria-label="View">
          <button type="button" className="pill" aria-pressed={view === "list"} onClick={() => onView("list")}><List size={16} aria-hidden="true" />List</button>
          <button type="button" className="pill" aria-pressed={view === "board"} onClick={() => onView("board")}><Columns3 size={16} aria-hidden="true" />Board</button>
        </div>
      </div>
      {settings && online && list && <ListSettings list={list} me={me} change={change} onClose={() => setSettings(false)} />}
      {error && <p className="error" role="alert">{error}</p>}
      {lists.length === 0 ? (
        <Empty>No lists yet. Make one with the + at the top.</Empty>
      ) : view === "board" ? (
        <div className="board"><Board {...shared} entries={entries} list={list} onDialog={onDialog} /></div>
      ) : entries.length > 0 ? (
        <>
          <TaskSections {...shared} sections={sections} showList={!list} now={now} />
          {list && !dueOnly && <ClearDone list={list} enqueue={enqueue} />}
        </>
      ) : (
        <Empty>{!list ? NOTHING_TODAY : dueOnly ? "Nothing due today." : "Nothing to do. Add something above."}</Empty>
      )}
      <StatusLine local={local} />
    </div>
  );
}
