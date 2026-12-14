// A boss: a task whose unticked checklist steps are its HP. Each tick is a hit, made in the Board's
// checklist dialog (ChecklistDialog), which a click on the card or its button opens. The boss is
// defeated when its task is done. Retire has it step down, with no XP; its task stays.
import { ListChecks } from "lucide-react";
import type { Boss, GameArea, Task } from "./api";
import { areaLabel, AskTwice } from "./QuestFields";
import { Meter } from "./TaskChecklist";
import { useGameCall } from "./useGameCall";

type Props = { boss: Boss; area: GameArea | undefined; task: Task | undefined; online: boolean; now: Date; onOpen: (taskId: string) => void };

export function BossCard({ boss, area, task, online, now, onOpen }: Props) {
  const server = useGameCall();
  const open = () => task && onOpen(task.id);
  const timer = boss.status === "active" && boss.deadline_at ? timeLeft(boss.deadline_at, now) : null;
  return (
    <li className={`boss-card ${task ? "can-open" : ""} ${task?.pending ? "pending" : ""}`.trim()}
        onClick={(e) => !(e.target as HTMLElement).closest("button, a") && open()}>
      <div className="boss-head">
        <span className="boss-title">{boss.title}</span>
        {area && <span className="area-tag" title={area.name}>{areaLabel(area)}</span>}
      </div>
      <div className="boss-hp">
        <span className="hp-word" aria-hidden="true">HP</span>
        <Meter value={boss.hp} max={boss.max_hp} label={`HP ${boss.hp}/${boss.max_hp}`} className="hp" />
      </div>
      {timer && <p className={`boss-deadline ${timer.expired ? "expired" : ""}`}>{timer.text}</p>}
      <div className="form-actions">
        {task && (
          <button type="button" className="action" aria-label={`steps of "${boss.title}"`} onClick={open}>
            <ListChecks size={15} aria-hidden="true" /> Steps
          </button>
        )}
        {online && boss.task_id && !boss.fell && (
          <AskTwice verb="Retire" question={`Retire "${boss.title}"? Its task stays.`} busy={server.busy}
            onYes={() => void server.call("DELETE", `/api/bosses/${boss.task_id}`)} />
        )}
      </div>
      {server.error && <p className="error" role="alert">{server.error}</p>}
    </li>
  );
}

function timeLeft(deadline: string, now: Date): { text: string; expired: boolean } | null {
  const milliseconds = Date.parse(deadline) - now.getTime();
  if (!Number.isFinite(milliseconds)) return null;
  if (milliseconds <= 0) return { text: "Time is up; the next sync will mark it failed.", expired: true };
  const minutes = Math.ceil(milliseconds / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  const remaining = days > 0
    ? `${days}d${hours ? ` ${hours}h` : ""}${rest ? ` ${rest}m` : ""}`
    : hours > 0 ? `${hours}h${rest ? ` ${rest}m` : ""}` : `${rest}m`;
  return { text: `Time left: ${remaining}`, expired: false };
}
