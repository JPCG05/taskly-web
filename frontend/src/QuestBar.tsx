// The Quest, folded: the wide layout's bar over the tasks, with a bit of everything. The hero (a still picture that
// moves only to celebrate), the level, the day's quests to tick, each area's level, the first boss with its HP and
// the first trackers to add to; "+2" says there's more. All of it is in the camp (QuestScreen.tsx), which "Open camp",
// the picture and every "+2" open.
import { Check, ChevronDown, Plus, Skull, Undo2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { DayQuest, Game, Task, TaskList, Tracker } from "./api";
import { roman } from "./gameRules";
import { HERO, heroClass } from "./heroClasses";
import { KnightScene } from "./KnightScene";
import { wholeNumber } from "./questEdit";
import { questTick } from "./questMarks";
import { afterDebrief, areaLabel, dayVerdictText, howMuch, levelLine, trackerGoal, trackerSoFar } from "./questText";
import { statusChange } from "./stages";
import type { Enqueue } from "./useLocal";
import { useMedia } from "./useWide";
import { useTrackerLog } from "./useTrackerLog";

const AREAS = 8;

// The day's order; when they don't all fit, the open ones first.
export function barQuests(quests: DayQuest[], tasks: Map<string, Task>, max: number): DayQuest[] {
  if (quests.length <= max) return quests;
  const done = (quest: DayQuest) => Number(questTick(quest.outcome, tasks.get(quest.task_id ?? "")).done);
  return [...quests].sort((a, b) => done(a) - done(b)).slice(0, max);
}

type Props = { game: Game | undefined; lists: TaskList[]; covered: boolean; enqueue: Enqueue; onOpen: (boss?: string) => void };

export function QuestBar({ game, lists, covered, enqueue, onOpen }: Props) {
  // As style.css, "The Quest bar": in one row from 1100px, with less in it until there's room.
  const row = useMedia("(min-width: 1100px)");
  const roomy = useMedia("(min-width: 1420px)");
  const tight = useMedia("(max-width: 1199px)");
  const narrow = useMedia("(max-width: 799px)");
  if (!game) {
    return <p className="hud-empty"><b>Quest</b> Your game shows here once it has been downloaded. That needs a connection the first time.</p>;
  }

  const now = new Date();
  const cls = heroClass(game);
  const { hero, day } = game;
  const tasks = new Map(lists.flatMap((list) => list.tasks.map((task) => [task.id, task] as const)));
  const planned = day.quests.filter((quest) => quest.kind === "quest");
  const quests = barQuests(planned, tasks, (row && !roomy) || narrow ? 2 : 3);
  const bosses = [...game.bosses, ...(game.overdue_bosses ?? game.failed_bosses ?? [])];
  const boss = bosses[0];
  const allTrackers = game.trackers.filter((tracker) => !tracker.archived);
  const trackers = allTrackers.slice(0, row && (tight || (game.areas.length > 5 && !roomy)) ? 1 : 2);
  // In the tightest row, the "+N" itself needs the room of two.
  const areas = game.areas.slice(0, row && tight && game.areas.length > AREAS ? AREAS - 2 : AREAS);
  const more = (count: number, what: string) => count > 0 && (
    <button type="button" className="bar-pill" aria-label={`${count} more ${what}: open the camp`} onClick={() => onOpen()}>+{count}</button>
  );

  return (
    <div className="quest-bar">
      <div className="bar-scene">
        <KnightScene key={cls} game={game} cls={cls} covered={covered} calm />
        <button type="button" aria-label="open the camp" title="Open camp" onClick={() => onOpen()} />
      </div>
      <div className="bar-top">
        <div className="bar-level">
          <span className="hero-level">{levelLine(hero.level, hero.roman)}</span>
          <span>{HERO[cls].name}</span>
          <Bar value={hero.into} max={hero.need} label={`${hero.into} of ${hero.need} XP to ${levelLine(hero.level + 1, roman(hero.level + 1))}`} />
          <small>{hero.into} of {hero.need} XP</small>
        </div>
        <div className="bar-quests">
          {quests.map((quest) => {
            const task = quest.task_id ? tasks.get(quest.task_id) : undefined;
            const { done, tickable } = questTick(quest.outcome, task);
            return (
              <button key={quest.id} type="button" role="checkbox" aria-checked={done} aria-label={`done: ${quest.title}`} title={quest.title}
                      className={done ? "bar-pill bar-quest done" : "bar-pill bar-quest"} disabled={!tickable}
                      onClick={() => task && void enqueue(statusChange(task, "done")!)}>
                <span className={done ? "check on" : "check"}>{done && <Check strokeWidth={3.5} aria-hidden="true" />}</span>
                <span className="bar-name">{quest.title}</span>
              </button>
            );
          })}
          {more(planned.length - quests.length, "quests")}
          {(day.cleared || day.closed) && planned.length > 0 && <span className="bar-verdict">{day.cleared ? "Day cleared" : dayVerdictText(day)}</span>}
          {planned.length === 0 && (day.closed
            ? <span className="hint">The day is closed.</span>
            : <button type="button" className="bar-pill" onClick={() => onOpen()}><Plus size={15} aria-hidden="true" />{game.areas.length > 0 ? "Plan today's quests" : "Pick your areas"}</button>)}
        </div>
        <button type="button" className="camp-toggle" aria-expanded={false} onClick={() => onOpen()}>Open camp<ChevronDown size={16} aria-hidden="true" /></button>
      </div>
      {(game.areas.length > 0 || boss || trackers.length > 0) && (
        <div className="bar-more">
          <ul className={game.areas.length > 5 ? "bar-areas many" : "bar-areas"} aria-label="Areas">
            {areas.map((area) => (
              <li key={area.id} title={`${area.name}: ${levelLine(area.level, area.roman)}`}>
                <span className="bar-area" aria-label={areaLabel(area)}>
                  {area.emoji && <span aria-hidden="true">{area.emoji}</span>}
                  <span className={area.emoji ? "bar-name" : "bar-name only"} aria-hidden="true">{area.name}</span>
                </span>
                <b>{area.roman}</b>
                <Bar value={area.into} max={area.need} label={`${area.name}: ${area.into} of ${area.need} XP to ${levelLine(area.level + 1, roman(area.level + 1))}`} />
              </li>
            ))}
            {game.areas.length > areas.length && <li className="bar-rest">{more(game.areas.length - areas.length, "areas")}</li>}
          </ul>
          {boss && (
            <button type="button" className="bar-boss" title={boss.title} aria-label={`boss "${boss.title}", ${boss.hp} of ${boss.max_hp} HP left: open the camp`}
                    onClick={() => onOpen(boss.id)}>
              <Skull size={17} aria-hidden="true" />
              <span className="bar-name">{boss.title}</span>
              <Bar value={boss.hp} max={boss.max_hp} label="HP" />
              <small>{boss.hp}/{boss.max_hp}</small>
              {bosses.length > 1 && <span className="bar-plus">+{bosses.length - 1}</span>}
            </button>
          )}
          <div className="bar-trackers" role="group" aria-label="Trackers">
            {trackers.map((tracker) => (
              <BarTracker key={tracker.id} tracker={tracker} enqueue={enqueue}
                late={tracker.direction === "at_most" && !day.closed && afterDebrief(now, game.settings.debrief_at)} />
            ))}
            {more(allTrackers.length - trackers.length, "trackers")}
          </div>
        </div>
      )}
    </div>
  );
}

function Bar({ value, max, label }: { value: number; max: number; label: string }) {
  const percent = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return <span className="bar-meter" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}><span style={{ width: `${percent}%` }} /></span>;
}

// A press adds one, or opens a small field where it's counted in minutes, reps or pages. Then Undo takes the
// name's place for 5 seconds, so the bar keeps its size. late: an "at most" one, reported when the day closes.
function BarTracker({ tracker, late, enqueue }: { tracker: Tracker; late: boolean; enqueue: Enqueue }) {
  const { last, add, undo } = useTrackerLog(tracker, enqueue);
  const [typed, setTyped] = useState<string | null>(null); // null: the field is closed
  const byAmount = tracker.unit !== "count" && tracker.unit !== "yesno";
  const soFar = tracker.period === "week" ? tracker.week_total : tracker.today_total;

  function addTyped(event: FormEvent) {
    event.preventDefault();
    const amount = wholeNumber(typed ?? "");
    if (!amount) return;
    add(amount);
    setTyped(null);
  }

  if (typed !== null) {
    return (
      <form className="bar-pill bar-log" onSubmit={addTyped} autoComplete="off" onKeyDown={(e) => e.key === "Escape" && setTyped(null)}
            onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setTyped(null)}>
        <input type="number" inputMode="numeric" min={1} max={100000} step={1} placeholder={howMuch(tracker.unit)} value={typed} autoFocus
          aria-label={`${howMuch(tracker.unit)} on ${tracker.name}`} onChange={(e) => setTyped(e.target.value)} />
        <button type="submit" disabled={!wholeNumber(typed)} aria-label={`add to ${tracker.name}`}><Plus size={16} aria-hidden="true" /></button>
      </form>
    );
  }
  return (
    <span className="bar-pill bar-tracker" title={`${tracker.name}: ${trackerSoFar(tracker)}. ${trackerGoal(tracker)}`}>
      {last ? (
        <button type="button" className="bar-undo" onClick={undo} aria-label={`undo +${last.amount} on ${tracker.name}`}><Undo2 size={14} aria-hidden="true" />Undo</button>
      ) : (
        <span className="bar-name">{tracker.name}</span>
      )}
      <b>{soFar}/{tracker.target}</b>
      {!late && (
        <button type="button" className="bar-add" aria-label={byAmount ? `add to ${tracker.name}` : `+1 on ${tracker.name}`} onClick={() => (byAmount ? setTyped("") : add(1))}>
          <Plus size={15} aria-hidden="true" />
        </button>
      )}
    </span>
  );
}
