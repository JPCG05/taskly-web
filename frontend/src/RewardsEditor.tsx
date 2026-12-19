// Your own rewards: a treat at a level, of a class or of an area. The server takes the whole list each time
// (questEdit.rewardsBody) and keeps the claims of the ones that stay. It needs a connection.
import { X } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { Game } from "./api";
import { HERO_CLASSES, roman } from "./gameRules";
import { HERO, heroClass, rewardOf } from "./heroClasses";
import { newReward, nextLevel, rewardsBody, wholeNumber } from "./questEdit";
import { Field, Select } from "./QuestFields";
import { areaLabel, levelLine } from "./questText";
import { useGameCall } from "./useGameCall";

const PATH = "/api/game/settings";

export function RewardsEditor({ game, onClose }: { game: Game; onClose: () => void }) {
  const [text, setText] = useState("");
  const [typed, setTyped] = useState<string | null>(null); // null: the level follows what "Level of" has picked
  const [of, setOf] = useState<string>(heroClass(game)); // a class's id or an area's
  const server = useGameCall();
  const level = typed ?? String(nextLevel(game, of));
  const at = wholeNumber(level);
  const options: [string, string][] = [
    ...HERO_CLASSES.map((cls): [string, string] => [cls, HERO[cls].name]),
    ...game.areas.map((a): [string, string] => [a.id, areaLabel(a)]),
  ];

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!at) return;
    if (await server.call("PATCH", PATH, rewardsBody(game.rewards, { add: newReward(text, at, of) }))) {
      setText("");
      setTyped(null);
    }
  }

  return (
    <form className="quest-form" aria-label="rewards" onSubmit={add} autoComplete="off">
      {game.rewards.length > 0 && (
        <ul className="choices">
          {game.rewards.map((r) => (
            <li key={r.id} className="picked">
              <span className="choice-title">{r.text}</span>
              <span className="reward-level">{rewardOf(r, game)} · {levelLine(r.level, roman(r.level))}</span>
              <button type="button" className="delete" aria-label={`remove the reward "${r.text}" (${rewardOf(r, game)}, level ${r.level})`} disabled={server.busy}
                onClick={() => void server.call("PATCH", PATH, rewardsBody(game.rewards, { remove: r.id }))}>
                <X aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Field label="New reward">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="A treat worth waiting for" />
      </Field>
      <div className="fields">
        <Field label="At level">
          <input type="number" inputMode="numeric" min={2} max={1000} step={1} value={level} onChange={(e) => setTyped(e.target.value)} />
        </Field>
        <Field label="Level of"><Select value={of} options={options} onChange={setOf} /></Field>
      </div>
      {server.error && <p className="error" role="alert">{server.error}</p>}
      <div className="form-actions">
        <button type="submit" className="primary" disabled={!text.trim() || !at || at < 2 || server.busy}>Add reward</button>
        <button type="button" className="text" onClick={onClose}>Done</button>
      </div>
    </form>
  );
}
