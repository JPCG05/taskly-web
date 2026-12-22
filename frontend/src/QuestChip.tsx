// What the Quest makes of a task, on Today, the List and the Board: a Boss tag, and a button that makes an
// open task one of today's quests (just the crossed swords) or takes it off again (lit, and saying Quest;
// the task itself stays). A done quest, or one on a day that's closed, is only marked.
import { Skull, Swords } from "lucide-react";
import type { Task } from "./api";
import { questChange, type QuestMarks } from "./questMarks";
import type { Enqueue } from "./useLocal";

// only: just what it is, or just the button that adds it (the wide Board's cards have them apart).
type Props = { task: Task; name: string; marks: QuestMarks; enqueue: Enqueue; only?: "mark" | "add" };

export function QuestChip({ task, name, marks, enqueue, only }: Props) {
  const quest = marks.quests.get(task.id);
  const { day } = marks;
  const open = task.status !== "done" && quest !== "done";
  const button = day && open && only !== (quest ? "add" : "mark") && (
    <button
      type="button"
      className={quest ? "due quest-tag" : "due due-add"}
      aria-pressed={Boolean(quest)}
      aria-label={quest ? `take "${name}" off today's quests` : `add "${name}" to today's quests`}
      title={quest ? "Take off today's quests" : "Add to today's quests"}
      onClick={() => void enqueue(questChange(day, task.id, !quest))}
    >
      <Swords aria-hidden="true" />
      {quest && "Quest"}
    </button>
  );
  if (only === "add") return button || null;
  return (
    <>
      {marks.bosses.has(task.id) && <span className="due boss-tag"><Skull aria-hidden="true" />Boss</span>}
      {button || (quest && <span className="due quest-tag"><Swords aria-hidden="true" />Quest</span>)}
    </>
  );
}
