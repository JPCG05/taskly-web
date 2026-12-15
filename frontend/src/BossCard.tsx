// A boss: a task whose unticked checklist steps are its HP. Each tick is a hit, made in the Board's
// checklist dialog (ChecklistDialog), which a click on the card or its button opens. The boss is
// defeated when its task is done. An overdue boss can be retaken, optionally with a fresh time limit.
import { ListChecks } from "lucide-react";
import { useState } from "react";
import type { Boss, GameArea, Task } from "./api";
import { areaLabel, AskTwice } from "./QuestFields";
import { Meter } from "./TaskChecklist";
import { useGameCall } from "./useGameCall";

type Props = { boss: Boss; area: GameArea | undefined; task: Task | undefined; online: boolean; now: Date; onOpen: (taskId: string) => void };

export function BossCard({ boss, area, task, online, now, onOpen }: Props) {
  const [retakeTimeLimitHours, setRetakeTimeLimitHours] = useState("");
  const [timerEditHours, setTimerEditHours] = useState("");
  const [editingTimer, setEditingTimer] = useState(false);
  const server = useGameCall();
  const open = () => task && onOpen(task.id);
  const timer = boss.status === "active" && boss.deadline_at ? timeLeft(boss.deadline_at, now) : null;
  const overdue = boss.status === "failed" || !!timer?.expired;
  const parsedRetakeLimit = retakeTimeLimitHours === "" ? null : Number(retakeTimeLimitHours);
  const validRetakeLimit = parsedRetakeLimit === null ||
    (Number.isInteger(parsedRetakeLimit) && parsedRetakeLimit >= 1 && parsedRetakeLimit <= 8760);
  const parsedTimerEdit = timerEditHours === "" ? null : Number(timerEditHours);
  const validTimerEdit = parsedTimerEdit === null ||
    (Number.isInteger(parsedTimerEdit) && parsedTimerEdit >= 1 && parsedTimerEdit <= 8760);

  function editTimer() {
    const remainingHours = boss.deadline_at
      ? Math.max(1, Math.ceil((Date.parse(boss.deadline_at) - now.getTime()) / 3_600_000))
      : null;
    setTimerEditHours(remainingHours === null ? "" : String(remainingHours));
    setEditingTimer(true);
  }

  async function saveTimer() {
    const updated = await server.call("PATCH", `/api/bosses/${boss.task_id}/timer`,
      { time_limit_hours: parsedTimerEdit });
    if (updated) setEditingTimer(false);
  }

  return (
    <li className={`boss-card ${task ? "can-open" : ""} ${task?.pending ? "pending" : ""}`.trim()}
        onClick={(e) => !(e.target as HTMLElement).closest("button, a, input, .boss-retake, .boss-timer-edit") && open()}>
      <div className="boss-head">
        <span className="boss-title">{boss.title}</span>
        {area && <span className="area-tag" title={area.name}>{areaLabel(area)}</span>}
      </div>
      <div className="boss-hp">
        <span className="hp-word" aria-hidden="true">HP</span>
        <Meter value={boss.hp} max={boss.max_hp} label={`HP ${boss.hp}/${boss.max_hp}`} className="hp" />
      </div>
      {overdue ? (
        <p className="boss-deadline expired">Overdue — retake this boss to continue.</p>
      ) : timer ? <p className="boss-deadline">{timer.text}</p> : null}
      {overdue && boss.task_id && !boss.fell && (
        <div className="boss-retake">
          <label>
            Add time from now (hours, optional)
            <input type="number" min={1} max={8760} step={1} inputMode="numeric" value={retakeTimeLimitHours}
                   disabled={!online || server.busy} onChange={(e) => setRetakeTimeLimitHours(e.target.value)} />
          </label>
          <p className="hint">
            Leave blank to retake without a timer.
            {task?.status === "done" ? " Retaking reopens the task and resets its checklist." : ""}
          </p>
          <button type="button" className="action" disabled={!online || server.busy || !validRetakeLimit}
                  title={online ? undefined : "Retaking needs a connection"}
                  onClick={() => {
                    setEditingTimer(false);
                    void server.call("POST", `/api/bosses/${boss.task_id}/retake`,
                      { time_limit_hours: parsedRetakeLimit });
                  }}>
            Retake boss
          </button>
        </div>
      )}
      {overdue && !boss.task_id && <p className="hint">Its task was removed, so this boss cannot be retaken.</p>}
      {!overdue && editingTimer && boss.task_id && (
        <div className="boss-timer-edit">
          <label>
            Remaining hours from now (optional)
            <input type="number" min={1} max={8760} step={1} inputMode="numeric" value={timerEditHours}
                   disabled={!online || server.busy} onChange={(e) => setTimerEditHours(e.target.value)} />
          </label>
          <p className="hint">Leave blank to remove the timer.</p>
          <div className="form-actions">
            <button type="button" className="action" disabled={!online || server.busy || !validTimerEdit}
                    title={online ? undefined : "Changing a timer needs a connection"}
                    onClick={() => void saveTimer()}>
              Save timer
            </button>
            <button type="button" className="text" disabled={server.busy} onClick={() => setEditingTimer(false)}>Cancel</button>
          </div>
        </div>
      )}
      <div className="form-actions">
        {task && (
          <button type="button" className="action" aria-label={`steps of "${boss.title}"`} onClick={open}>
            <ListChecks size={15} aria-hidden="true" /> Steps
          </button>
        )}
        {online && boss.status === "active" && !timer?.expired && boss.task_id && !boss.fell && (
          <>
            {!editingTimer && (
              <button type="button" className="action" disabled={server.busy} onClick={editTimer}>
                {boss.deadline_at ? "Change timer" : "Set timer"}
              </button>
            )}
            <AskTwice verb="Retire" question={`Retire "${boss.title}"? Its task stays.`} busy={server.busy}
              onYes={() => void server.call("DELETE", `/api/bosses/${boss.task_id}`)} />
          </>
        )}
      </div>
      {server.error && <p className="error" role="alert">{server.error}</p>}
    </li>
  );
}

function timeLeft(deadline: string, now: Date): { text: string; expired: boolean } | null {
  const milliseconds = Date.parse(deadline) - now.getTime();
  if (!Number.isFinite(milliseconds)) return null;
  if (milliseconds <= 0) return { text: "Overdue", expired: true };
  const minutes = Math.ceil(milliseconds / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  const remaining = days > 0
    ? `${days}d${hours ? ` ${hours}h` : ""}${rest ? ` ${rest}m` : ""}`
    : hours > 0 ? `${hours}h${rest ? ` ${rest}m` : ""}` : `${rest}m`;
  return { text: `Time left: ${remaining}`, expired: false };
}
