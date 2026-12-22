// Tasks under headings, on Today and in the wide layout's list view. All in one list, so a row that changes
// section (a time passes, someone starts it) keeps an open editor. A section with a max shows that many and "Show
// 10 more" (cut.ts).
import type { ReactNode } from "react";
import { useCut } from "./cut";
import type { QuestMarks } from "./questMarks";
import { TaskItem } from "./TaskItem";
import type { Entry } from "./today";
import type { Enqueue } from "./useLocal";

export type Section = { key: string; label: string; entries: Entry[]; max?: number };
type Props = {
  sections: Section[]; showList: boolean; now: Date; marks: QuestMarks; enqueue: Enqueue;
  onFocus: (taskId: string) => void; found?: string | null;
};

export function TaskSections({ sections, showList, now, marks, enqueue, onFocus, found = null }: Props) {
  const cut = useCut(found);
  const rows = sections.filter(({ entries }) => entries.length > 0).flatMap(({ key, label, entries, max = Infinity }): ReactNode[] => {
    const { shown, more, flip } = cut(key, entries, ({ task }) => task.id, max);
    return [
      <li key={`section-${key}`} className="today-heading">
        <h2 className="found-list">
          {label}
          <span className="count">{entries.length}</span>
        </h2>
      </li>,
      ...shown.map(({ task, list }) => (
        <TaskItem key={task.id} task={task} listName={showList ? list.name : undefined} now={now} marks={marks} enqueue={enqueue}
          onFocus={onFocus} found={task.id === found} />
      )),
      more && <li key={`more-${key}`}><button type="button" className="text more" onClick={flip}>{more}</button></li>,
    ];
  });
  return <ul className="tasks">{rows}</ul>;
}
