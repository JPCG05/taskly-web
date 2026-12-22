// Tasks in three columns, New, In progress and Done: the phone's Board tab (the chosen list), and in the wide
// layout the board view of a list or of Today (WorkScreen.tsx; there each card names its list).
// On a phone the columns stack and each card's buttons move its task on: Start, Finish, Reopen; an In progress card
// also has Back (to New). Wide, a card is short: a round box finishes it, it can be dragged to another column, and
// the buttons are in the dialog a click opens; a long column shows its first few (cut.ts), Done the latest.
// An open card's timer button focuses on it in the Focus window, and its star stars it (a done card shows it only if
// starred). A card with a due date or notes shows them (a repeating task's date with the repeat mark; set them in the
// list view), and one with a checklist its bar. The dialog (a click on the title, or anywhere but the buttons and
// links) has the checklist, to tick, add and edit steps; ticking moves the card: the first tick to In progress, the
// last to Done. Today's quests and bosses are marked by the due date, with the button that puts a card on the day
// (QuestChip.tsx). A list's Done ends with "Clear done".
import { ArrowLeft, ArrowRight, CalendarDays, Check, Repeat, Star, Timer } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import type { Status, Task, TaskList } from "./api";
import { Empty } from "./Chrome";
import { ClearDone } from "./ClearDone";
import { useCut } from "./cut";
import { dueOf } from "./due";
import { QuestChip } from "./QuestChip";
import type { QuestMarks } from "./questMarks";
import { describeRule } from "./repeat";
import { ChecklistDialog, ProgressBar } from "./TaskChecklist";
import { NotesText } from "./TaskNotes";
import { STAGES, stage, statusChange } from "./stages";
import { latestFirst, type Entry } from "./today";
import type { Enqueue } from "./useLocal";
import { useWide } from "./useWide";

const SHOWN: Record<Status, number> = { new: 5, progress: 5, done: 3 };

export function BoardScreen({ list, ...props }: { list: TaskList } & Pick<Props, "marks" | "enqueue" | "onFocus">) {
  return (
    <div className="screen board-screen">
      <h1 className="visually-hidden">{list.name}</h1>
      <Board {...props} entries={list.tasks.map((task) => ({ task, list }))} list={list} />
    </div>
  );
}

type Props = {
  entries: Entry[]; list?: TaskList; // list: the one they're all in; without it each card names its own
  marks: QuestMarks; enqueue: Enqueue; onFocus: (taskId: string) => void;
  found?: string | null; onDialog?: (open: boolean) => void;
};

export function Board({ entries, list, marks, enqueue, onFocus, found = null, onDialog }: Props) {
  const wide = useWide();
  const cut = useCut(found);
  const [dragging, setDragging] = useState<Task | null>(null);
  const [over, setOver] = useState<Status | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const openTask = entries.find(({ task }) => task.id === opened)?.task; // the live copy: ticks redraw it; gone, it closes
  const isOpen = openTask !== undefined;
  const now = new Date();

  useEffect(() => {
    if (!isOpen) return;
    onDialog?.(true);
    return () => onDialog?.(false);
  }, [isOpen]);

  function endDrag() {
    setDragging(null);
    setOver(null);
  }

  // Only a card from this page, and only onto another column: elsewhere the browser shows "no drop".
  function onDragOver(event: DragEvent, status: Status) {
    if (!dragging || dragging.status === status) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setOver(status);
  }

  function onDragLeave(event: DragEvent) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null);
  }

  function onDrop(event: DragEvent, status: Status) {
    event.preventDefault();
    const change = dragging && statusChange(dragging, status);
    endDrag();
    if (change) void enqueue(change);
  }

  return (
    <>
      {STAGES.map(({ status, label }) => {
        const inColumn = entries.filter(({ task }) => task.status === status);
        const { shown, more, flip } = cut(status, wide && status === "done" ? latestFirst(inColumn) : inColumn, ({ task }) => task.id, wide ? SHOWN[status] : Infinity);
        return (
          <section
            key={status}
            className={["column", `column-${status}`, over === status && "drop-target"].filter(Boolean).join(" ")}
            aria-label={label}
            onDragOver={(e) => onDragOver(e, status)}
            onDragLeave={onDragLeave}
            onDrop={(e) => onDrop(e, status)}
          >
            <h2 className="column-head">
              <span className="pebble pebble-a dot" aria-hidden="true" />
              <span className="column-label">{label}</span>
              <span className="count">{inColumn.length}</span>
            </h2>
            {inColumn.length === 0 && <Empty>Nothing here yet.</Empty>}
            {shown.map(({ task, list: own }) => (
              <Card key={task.id} task={task} listName={list ? undefined : own.name} now={now} wide={wide} dragging={dragging?.id === task.id}
                found={task.id === found} marks={marks} enqueue={enqueue} onFocus={onFocus} onOpen={() => setOpened(task.id)}
                onDrag={setDragging} onDragEnd={endDrag} />
            ))}
            {more && <button type="button" className="text more" onClick={flip}>{more}</button>}
            {status === "done" && list && <ClearDone list={list} enqueue={enqueue} />}
          </section>
        );
      })}
      {openTask && (
        <ChecklistDialog key={openTask.id} task={openTask} enqueue={enqueue} onClose={() => setOpened(null)}>
          {wide && (
            <div className="card-foot">
              <Moves task={openTask} enqueue={enqueue} onFocus={(id) => {
                setOpened(null);
                onFocus(id);
              }} />
            </div>
          )}
        </ChecklistDialog>
      )}
    </>
  );
}

type CardProps = {
  task: Task; listName?: string; now: Date; wide: boolean; dragging: boolean; found: boolean; marks: QuestMarks; enqueue: Enqueue;
  onFocus: (taskId: string) => void; onOpen: () => void; onDrag: (task: Task) => void; onDragEnd: () => void;
};

function Card({ task, listName, now, wide, dragging, found, marks, enqueue, onFocus, onOpen, onDrag, onDragEnd }: CardProps) {
  const card = useRef<HTMLElement>(null);
  const done = task.status === "done";
  const due = dueOf(task, now);
  const name = listName ? `${task.title} (${listName})` : task.title;

  useEffect(() => {
    if (found) card.current?.scrollIntoView({ block: "center" });
  }, [found]);

  const title = (
    <button type="button" className="card-title" aria-haspopup="dialog" title="Open the checklist" onClick={onOpen}>{task.title}</button>
  );
  const notes = task.notes && <p className="card-notes"><NotesText text={task.notes} /></p>;
  const bar = task.checklist.length > 0 && <ProgressBar items={task.checklist} className="card-progress" />;
  const tags = (
    <>
      {due && (
        <span className={`due due-${due.kind}`} title={task.repeat ? `${due.full} · ${describeRule(task.repeat)}` : due.full}>
          <CalendarDays aria-hidden="true" />
          {due.label}
          {task.repeat && <Repeat role="img" aria-label={describeRule(task.repeat)} />}
        </span>
      )}
      {wide && bar}
      <QuestChip task={task} name={name} marks={marks} enqueue={enqueue} only={wide ? "mark" : undefined} />
    </>
  );

  return (
    <article
      ref={card}
      className={["board-card", wide && "short", done && "done", task.pending && "pending", dragging && "dragging", found && "found"].filter(Boolean).join(" ")}
      draggable={wide}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", task.title); // Firefox starts a drag only with data
        onDrag(task);
      }}
      onDragEnd={onDragEnd}
      onClick={(e) => !(e.target as Element).closest("button, a") && onOpen()}
    >
      {wide ? (
        <>
          <button type="button" className="check" role="checkbox" aria-checked={done} aria-label={`done: ${name}`}
                  onClick={() => void enqueue(statusChange(task, done ? "new" : "done")!)}>
            {done && <Check strokeWidth={3.5} aria-hidden="true" />}
          </button>
          <div className="card-body">
            {title}
            {notes}
            <div className="card-tags">
              {task.starred && <Star className="card-star" size={14} role="img" aria-label="starred" />}
              {listName && <span className="list-tag">{listName}</span>}
              {tags}
            </div>
          </div>
          {!done && (
            <span className="card-tools">
              <QuestChip task={task} name={name} marks={marks} enqueue={enqueue} only="add" />
              <button type="button" className="focus-on" aria-label={`focus on "${name}"`} title="Focus on this" onClick={() => onFocus(task.id)}>
                <Timer aria-hidden="true" />
              </button>
            </span>
          )}
        </>
      ) : (
        <>
          {title}
          {notes}
          {bar}
          <div className="card-tags">{tags}</div>
          <div className="card-foot"><Moves task={task} enqueue={enqueue} onFocus={onFocus} /></div>
        </>
      )}
    </article>
  );
}

// Who added it, its star and its timer button, and what moves it on or back.
function Moves({ task, enqueue, onFocus }: { task: Task; enqueue: Enqueue; onFocus: (taskId: string) => void }) {
  const { action, next, back } = stage(task.status);
  return (
    <>
      {task.created_by && <span className="by">added by {task.created_by}</span>}
      {(task.status !== "done" || task.starred) && (
        <button
          type="button"
          className={task.starred ? "action icon-action star on" : "action icon-action star"}
          aria-pressed={task.starred}
          aria-label={`Star: ${task.title}`}
          title={task.starred ? "Starred" : "Star"}
          onClick={() => void enqueue({ method: "PATCH", path: `/api/tasks/${task.id}`, body: { starred: !task.starred } })}
        >
          <Star size={14} strokeWidth={2.5} aria-hidden="true" />
        </button>
      )}
      {task.status !== "done" && (
        <button type="button" className="action icon-action" aria-label={`Focus on: ${task.title}`} title="Focus on this" onClick={() => onFocus(task.id)}>
          <Timer size={14} strokeWidth={2.5} aria-hidden="true" />
        </button>
      )}
      {back && (
        <button
          type="button"
          className="action"
          aria-label={`Back to ${stage(back).label}: ${task.title}`}
          title={`Back to ${stage(back).label}`}
          onClick={() => void enqueue(statusChange(task, back)!)}
        >
          <ArrowLeft size={13} strokeWidth={2.5} aria-hidden="true" />
          Back
        </button>
      )}
      <button type="button" className="action" aria-label={`${action}: ${task.title}`} onClick={() => void enqueue(statusChange(task, next)!)}>
        {action}
        <ArrowRight size={13} strokeWidth={2.5} aria-hidden="true" />
      </button>
    </>
  );
}
