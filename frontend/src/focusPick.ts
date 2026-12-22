// The Focus window's tasks, pure: which one it works on, and those to change to.
import type { Game, GameArea, Task, TaskList } from "./api";
import type { QuestMarks } from "./questMarks";
import { searchTasks } from "./search";
import { focusTask } from "./stages";
import { todayView, type Entry } from "./today";

// The one picked, in any list, while it's open; else the chosen list's; else the first open one anywhere.
export function focusEntry(lists: TaskList[], picked: string | null, chosen: string | null): Entry | undefined {
  const inOrder = [...lists.filter((list) => list.id === chosen), ...lists.filter((list) => list.id !== chosen)];
  const has = lists.find((list) => list.tasks.some((task) => task.id === picked && task.status !== "done"));
  for (const list of has ? [has] : inOrder) {
    const task = focusTask(list.tasks, picked);
    if (task) return { task, list };
  }
  return undefined;
}

export type FocusGroup = { name: string; entries: Entry[] };

// What's for today first (the quests, the bosses, the rest), then each list's other open tasks; a task shows
// once. With words typed, the open tasks that match, by list.
export function focusGroups(lists: TaskList[], marks: QuestMarks, now: Date, query: string): FocusGroup[] {
  const open = (entries: Entry[]) => entries.filter((entry) => entry.task.status !== "done");
  if (query.trim()) {
    return searchTasks(lists, query)
      .map(({ list, tasks }) => ({ name: list.name, entries: open(tasks.map((task) => ({ task, list }))) }))
      .filter((group) => group.entries.length > 0);
  }
  const used = new Set<string>();
  const group = (name: string, entries: Entry[]): FocusGroup => {
    const fresh = open(entries).filter((entry) => !used.has(entry.task.id));
    for (const entry of fresh) used.add(entry.task.id);
    return { name, entries: fresh };
  };
  const all = lists.map((list) => ({ name: list.name, entries: list.tasks.map((task) => ({ task, list })) }));
  const today = todayView(lists, now, [...marks.quests.keys()]);
  return [
    group("Today's quests", today.quests),
    group("Bosses", all.flatMap(({ entries }) => entries.filter((entry) => marks.bosses.has(entry.task.id)))),
    group("For today", [...today.starred, ...today.overdue, ...today.today, ...today.progress]),
    ...all.map(({ name, entries }) => group(name, entries)),
  ].filter(({ entries }) => entries.length > 0);
}

// The Quest's area a task counts for, as one of today's quests or as a boss.
export function areaOfTask(game: Game | undefined, task: Task): GameArea | undefined {
  const id = game?.day.quests.find((quest) => quest.task_id === task.id)?.area_id ?? game?.bosses.find((boss) => boss.task_id === task.id)?.area_id;
  return game?.areas.find((area) => area.id === id);
}
