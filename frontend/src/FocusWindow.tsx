// The Focus window: a pomodoro timer (focus, short break, long break) over the page, beside the task being worked
// on, with its list, its area, its due date, its notes and its steps. It opens from a task's timer button (which
// starts the timer too), from the clock in the header and from the phone's Focus tab. "Change task" finds another in
// any list (focusPick.ts). A finished focus session counts for the task ("3 sessions on this task", kept on this
// device only). Closing it ("Keep in the corner": the header's clock; on a phone the tab's; Escape, a click outside) leaves the timer going: it lives in
// ListsPage (useTimer).
import { Check, ChevronDown, Minus, RotateCcw, Search, Star } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Game, TaskList } from "./api";
import { PauseIcon, PlayIcon } from "./Chrome";
import { dueOf } from "./due";
import { closeWindow, openWindow } from "./motion";
import { areaOfTask, focusEntry, focusGroups } from "./focusPick";
import type { QuestMarks } from "./questMarks";
import { areaLabel } from "./questText";
import { statusChange } from "./stages";
import { ChecklistEditor } from "./TaskChecklist";
import { NotesText } from "./TaskNotes";
import { clock, DURATION, pick, remainingAt, reset, runLabel, SESSIONS, setMode, toggle, type Mode, type Timer } from "./timer";
import type { Entry } from "./today";
import type { Enqueue } from "./useLocal";
import { useNow, type TimerAction } from "./useTimer";
import { useWide } from "./useWide";

const MODES: { mode: Mode; label: string; short: string }[] = [
  { mode: "focus", label: "Focus", short: "Focus" },
  { mode: "short", label: "Short break", short: "Short" },
  { mode: "long", label: "Long break", short: "Long" },
];

const RING = 2 * Math.PI * 184; // the ring's length, r=184 on a 400 viewBox
const PEBBLES = ["pebble-a", "pebble-b", "pebble-c", "pebble-d"];

type Props = {
  lists: TaskList[]; chosen: string | null; game: Game | undefined; marks: QuestMarks;
  timer: Timer; act: TimerAction; enqueue: Enqueue; onClose: () => void;
};

export function FocusWindow({ lists, chosen, game, marks, timer, act, enqueue, onClose: onGone }: Props) {
  const wide = useWide();
  const dialog = useRef<HTMLDialogElement>(null);
  // Into the header's clock, where the timer goes on.
  const onClose = () => closeWindow(dialog.current, onGone, document.querySelector(".mini-timer"));
  const play = useRef<HTMLButtonElement>(null);
  const [changing, setChanging] = useState(false);
  const now = useNow(timer.running);
  const left = remainingAt(timer, now);
  const label = runLabel(timer, now);
  const entry = focusEntry(lists, timer.taskId, chosen);

  useEffect(() => {
    const shown = dialog.current;
    openWindow(shown);
    play.current?.focus();
    return () => shown?.close();
  }, []);

  // The next one, picked, so the session under way counts for what the window shows.
  function finish({ task }: Entry) {
    const rest = lists.map((list) => ({ ...list, tasks: list.tasks.filter((other) => other.id !== task.id) }));
    act((t) => pick(t, focusEntry(rest, null, chosen)?.task.id ?? null));
    setChanging(true);
    void enqueue(statusChange(task, "done")!);
  }

  return (
    <dialog
      ref={dialog}
      className="focus-window"
      aria-label="Focus"
      onCancel={(e) => {
        e.preventDefault(); // closed by unmounting, so React and the dialog agree
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()} // the backdrop
    >
      <div className="focus-body">
        <div className="focus-head">
          <div className="pills" role="group" aria-label="Timer">
            {MODES.map((m) => (
              <button key={m.mode} type="button" className="pill" aria-pressed={timer.mode === m.mode} onClick={() => act((t) => setMode(t, m.mode))}>{wide ? m.label : m.short}</button>
            ))}
          </div>
          <button type="button" className="action" onClick={onClose}>{wide ? <><Minus size={15} aria-hidden="true" />Keep in the corner</> : "Close"}</button>
        </div>

        <div className="focus-timer">
          <div className="dial">
            <svg viewBox="0 0 400 400" aria-hidden="true">
              <circle className="ring-track" cx="200" cy="200" r="184" strokeWidth={10} />
              <circle className="ring" cx="200" cy="200" r="184" strokeWidth={12} strokeDasharray={RING}
                strokeDashoffset={RING * (1 - left / DURATION[timer.mode])} transform="rotate(-90 200 200)" />
            </svg>
            <div className="dial-face">
              <span className="digits" role="timer" aria-label={`${Math.floor(left / 60)} minutes ${left % 60} seconds left`}>{clock(left)}</span>
              <span className="caption">{MODES.find((m) => m.mode === timer.mode)!.label}</span>
            </div>
          </div>
          <div className="controls">
            <button type="button" className="round outline" aria-label="Reset" title="Reset" onClick={() => act(reset)}><RotateCcw size={20} aria-hidden="true" /></button>
            <button type="button" ref={play} className="play pebble-play" aria-label={label} title={label}
                    onClick={() => act((t, at) => toggle(t.running ? t : pick(t, entry?.task.id ?? null), at))}>
              {timer.running ? <PauseIcon size={26} /> : <PlayIcon size={26} />}
            </button>
            <div className="pebbles" role="img" aria-label={`${timer.sessions} of ${SESSIONS} focus sessions done`}>
              {PEBBLES.map((shape, i) => <span key={shape} className={`pebble ${shape}${i < timer.sessions ? " filled" : ""}`} />)}
            </div>
          </div>
          <span className="hint">{timer.sessions} of {SESSIONS} sessions before a long break</span>
        </div>

        <div className="focus-task-side">
          <span className="side-label">Working on</span>
          {entry ? (
            <WorkingOn key={entry.task.id} entry={entry} game={game} sessions={timer.counts[entry.task.id] ?? 0} brief={changing} enqueue={enqueue} />
          ) : (
            <h2>Nothing to work on yet</h2>
          )}
          {entry && (
            <div className="form-actions">
              <button type="button" className="primary" onClick={() => finish(entry)}><Check size={16} strokeWidth={2.5} aria-hidden="true" />Mark done</button>
              <button type="button" className="action change-task" aria-expanded={changing} onClick={() => setChanging(!changing)}>
                Change task<ChevronDown size={16} aria-hidden="true" />
              </button>
            </div>
          )}
          {entry && changing && (
            <TaskPicker lists={lists} marks={marks} shownId={entry.task.id} onPick={(id) => {
              act((t) => pick(t, id));
              setChanging(false);
            }} />
          )}
        </div>
      </div>
    </dialog>
  );
}

// "Due today, 5:30 PM", "Due Dec 30"; an overdue one's label already says so.
function dueWords(due: NonNullable<ReturnType<typeof dueOf>>): string {
  if (due.kind === "overdue") return due.label;
  const day = due.kind === "today" || due.kind === "tomorrow" ? due.label.charAt(0).toLowerCase() + due.label.slice(1) : due.label;
  return `Due ${day}`;
}

// brief: while another is being picked, only the title and its tags.
function WorkingOn({ entry: { task, list }, game, sessions, brief, enqueue }: { entry: Entry; game: Game | undefined; sessions: number; brief: boolean; enqueue: Enqueue }) {
  const due = dueOf(task, new Date());
  const area = areaOfTask(game, task);
  const boss = game?.bosses.find((b) => b.task_id === task.id && b.status === "active");
  return (
    <>
      <h2>{task.title}</h2>
      <div className="card-tags">
        <span className="list-tag">{list.name}</span>
        {area && <span className="area-tag">{areaLabel(area)}</span>}
        {due && <span className={`due due-${due.kind}`} title={due.full}>{dueWords(due)}</span>}
        {boss && <span className="due boss-tag">Boss, {boss.hp} HP left</span>}
        {sessions > 0 && <span className="hint">{sessions === 1 ? "1 session" : `${sessions} sessions`} on this task</span>}
      </div>
      {!brief && task.notes && <p className="focus-notes"><NotesText text={task.notes} /></p>}
      {!brief && task.checklist.length > 0 && <ChecklistEditor task={task} title={task.title} enqueue={enqueue} onClose={() => {}} bare />}
    </>
  );
}

// Every open task, each title in full, with its list and due date.
function TaskPicker({ lists, marks, shownId, onPick }: { lists: TaskList[]; marks: QuestMarks; shownId: string; onPick: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const now = new Date();
  const groups = focusGroups(lists, marks, now, query);
  return (
    <div className="focus-picker">
      <label className="focus-find">
        <Search size={17} aria-hidden="true" />
        <input type="search" aria-label="find a task" placeholder="Find a task in any list" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
      </label>
      <div className="focus-tasks">
        {groups.map(({ name, entries }, index) => (
          <section key={`${index}-${name}`} aria-label={name}>
            <h3>{name}</h3>
            <ul>
              {entries.map(({ task, list }) => {
                const due = dueOf(task, now);
                return (
                  <li key={task.id}>
                    <button type="button" className="focus-task" aria-pressed={task.id === shownId} onClick={() => onPick(task.id)}>
                      <span className="focus-task-title">{task.title}</span>
                      <span className="card-tags">
                        {task.starred && <Star className="card-star" size={14} role="img" aria-label="starred" />}
                        <span className="list-tag">{list.name}</span>
                        {due && <span className={`due due-${due.kind}`}>{due.label}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {groups.length === 0 && <p className="hint">No open task matches.</p>}
      </div>
    </div>
  );
}
