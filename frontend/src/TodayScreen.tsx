// Today's tasks, from every list: today's quests, what's starred (whatever its date), what's overdue, what's due
// today (timed ones in time order) and what's in progress, then what was finished today, crossed out until
// midnight (today.ts). TodayScreen is the phone's tab; WorkScreen.tsx shows the same sections in the wide layout,
// or as a board. The add bar (AddTask.tsx) adds a task due today, unless another day is picked, to the list picked
// there (remembered on this device; no picker with only one list).
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { AddTask } from "./AddTask";
import type { TaskList } from "./api";
import { Empty } from "./Chrome";
import { localDay } from "./due";
import { pickList, savedList, savedTodayList, saveTodayList } from "./pickList";
import type { QuestMarks } from "./questMarks";
import { todayHeadline } from "./stages";
import { StatusLine } from "./StatusLine";
import { TaskSections, type Section } from "./TaskSections";
import { openEntries, todayView, type Today } from "./today";
import type { Enqueue, Local } from "./useLocal";

const SECTIONS: [keyof Today, string][] = [["quests", "Today's quests"], ["starred", "Starred"], ["overdue", "Overdue"], ["today", "Today"], ["progress", "In progress"], ["done", "Done today"]];

export const NOTHING_TODAY = "Nothing due today. Today's quests and what's starred, overdue, due today or in progress in any list shows here.";

// max: how many each shows at first, the finished ones fewer (the wide layout's).
export function todaySections(view: Today, max?: { open: number; done: number }): Section[] {
  return SECTIONS.map(([key, label]) => ({ key, label, entries: view[key], max: key === "done" ? max?.done : max?.open }));
}

export function TodayAdd({ lists, now, wide, enqueue }: { lists: TaskList[]; now: Date; wide: boolean; enqueue: Enqueue }) {
  const [picked, setPicked] = useState(savedTodayList);
  const target = pickList(lists, picked, savedList());

  function pick(id: string) {
    setPicked(id);
    saveTodayList(id);
  }

  return (
    <AddTask listId={target} label="new task, due today" placeholder="What's for today?" defaultDay={localDay(now)}
      now={now} wide={wide} enqueue={enqueue} picker={lists.length > 1 && target && (
        <label className="select">
          <select aria-label="add to list" value={target} onChange={(e) => pick(e.target.value)}>
            {lists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
          </select>
          <ChevronDown size={14} strokeWidth={2.5} aria-hidden="true" />
        </label>
      )} />
  );
}

type Props = { lists: TaskList[]; marks: QuestMarks; local: Local; enqueue: Enqueue; onFocus: (taskId: string) => void };

export function TodayScreen({ lists, marks, local, enqueue, onFocus }: Props) {
  // Worked out on every draw (each sync redraws, at least every 30 s), as on the List screen.
  const now = new Date();
  const view = todayView(lists, now, [...marks.quests.keys()]);
  const open = openEntries(view).length;
  const status = <div className="list-footer"><StatusLine local={local} /></div>;
  if (lists.length === 0) {
    return (
      <div className="screen list-screen">
        <h1 className="headline">No lists yet.</h1>
        <Empty>Make one on the List screen.</Empty>
        {status}
      </div>
    );
  }
  return (
    <div className="screen list-screen">
      <h1 className="headline">{todayHeadline(open)}</h1>
      <TodayAdd lists={lists} now={now} wide={false} enqueue={enqueue} />
      {open + view.done.length > 0
        ? <TaskSections sections={todaySections(view)} showList now={now} marks={marks} enqueue={enqueue} onFocus={onFocus} />
        : <Empty>{NOTHING_TODAY}</Empty>}
      {status}
    </div>
  );
}
