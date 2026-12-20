// The class test, and changing class from the menu: a page of its own, in place of the header, the tabs and
// the screen (ListsPage). ClassFlow holds the step and saves the choice; FlowView draws one step: the start,
// a question beside the fire that grows with each one, or the classes, with the one shown on top.
import { useEffect, useId, useRef, useState } from "react";
import type { Game } from "./api";
import { Avatar, Wordmark } from "./Chrome";
import { answer, back, begin, changesClass, chosenElsewhere, errorOn, type Flow, hasPlayed, intro, pick } from "./classFlow";
import { QUESTIONS, score } from "./classTest";
import { HERO_CLASSES, type HeroClass } from "./gameRules";
import { classLevels, HERO, heroClass } from "./heroClasses";
import { REQUEST_TIMEOUT_MS } from "./sync";
import { useGameCall } from "./useGameCall";

type Mode = "test" | "switch";
type Props = { mode: Mode; game: Game; username: string; onDone: (cls: HeroClass | null) => void }; // null: left as it was

export function ClassFlow({ mode, game, username, onDone }: Props) {
  const [flow, setFlow] = useState(() => (mode === "test" ? intro : pick(heroClass(game))));
  // The game as it was when a save began. It is what's drawn until the save ends: the sync inside it already
  // brings the new class, and "You’re a druid" mustn't flash by before onDone.
  const [saving, setSaving] = useState<Game | null>(null);
  const [failedOn, setFailedOn] = useState<Flow | null>(null);
  const server = useGameCall(REQUEST_TIMEOUT_MS); // this page has no other way out while it saves
  const shown = saving ?? game;

  const elsewhere = mode === "test" && chosenElsewhere(game, saving !== null);
  useEffect(() => {
    if (elsewhere) onDone(null);
  }, [elsewhere]);

  async function choose(cls: HeroClass) {
    if (saving) return;
    if (!changesClass(game, cls)) return onDone(null);
    setSaving(game);
    const saved = await server.call("PATCH", "/api/game/settings", { settings: { hero_class: cls } });
    if (saved !== undefined) return onDone(cls);
    setFailedOn(flow);
    setSaving(null);
  }

  return (
    <FlowView flow={flow} mode={mode} current={heroClass(shown)} played={hasPlayed(shown)} levels={classLevels(shown)} username={username} busy={saving !== null}
              error={errorOn(flow, failedOn, server.error, game)} onFlow={(next) => !saving && setFlow(next)} onChoose={(cls) => void choose(cls)}
              onLeave={() => onDone(null)} />
  );
}

type ViewProps = {
  flow: Flow;
  mode: Mode;
  current: HeroClass; // the class they are now; only "switch" shows it
  played: boolean;
  levels: Partial<Record<HeroClass, number>>; // the level of each class that has been played
  username: string;
  busy: boolean;
  error: string;
  onFlow: (next: Flow) => void;
  onChoose: (cls: HeroClass) => void;
  onLeave: () => void;
};

export function FlowView({ flow, mode, current, played, levels, username, busy, error, onFlow, onChoose, onLeave }: ViewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const progress = useId();

  // Each step, and each class looked at, starts from its top, read out from its title.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [flow.step, flow.q, flow.show]);

  // aria-disabled, not disabled: the button keeps the focus, for trying again when the save failed.
  const saves = (cls: HeroClass) => ({ type: "button" as const, "aria-disabled": busy || undefined, onClick: () => onChoose(cls) });
  const failed = error && <SaveFailed error={error} onLeave={onLeave} />;

  function start() {
    return (
      <main className="flow-start">
        <div className="flow-words">
          <h1 ref={heading} tabIndex={-1}>{played ? "Are you really a knight?" : "Who are you in this story?"}</h1>
          <p className="flow-lead">
            {played
              ? "Until now, everyone was. There are new classes to play, so answer 6 quick questions and see which one sounds like you."
              : "Taskly turns your to-dos into quests, with a character who grows as you finish them. Answer 6 quick questions and we’ll suggest a class."}
          </p>
          <div className="flow-actions">
            <button type="button" className="primary" onClick={() => onFlow(begin())}>Take the test</button>
            {played
              ? <button className="text" {...saves("knight")}>Stay a knight</button>
              : <button type="button" className="text" onClick={() => onFlow(pick("knight"))}>Pick a class myself</button>}
          </div>
          {failed}
        </div>
        <div className="flow-strips">
          {LINEUP.map((cls) => <img key={cls} src={HERO[cls].still} alt={picture(cls)} />)}
        </div>
      </main>
    );
  }

  function question() {
    const { title, answers } = QUESTIONS[flow.q];
    return (
      <main className="flow-question">
        <div className="flow-words">
          <p className="flow-progress" id={progress}>Question {flow.q + 1} of {QUESTIONS.length}</p>
          <h1 ref={heading} tabIndex={-1} aria-describedby={progress}>{title}</h1>
          <div className="flow-answers">
            {answers.map(({ main, text }) => (
              <button key={text} type="button" aria-pressed={flow.given[flow.q] === main} onClick={() => onFlow(answer(flow, main))}>{text}</button>
            ))}
          </div>
          <button type="button" className="text" onClick={() => onFlow(back(flow))}>Back</button>
        </div>
        <EmptySeat q={flow.q} />
      </main>
    );
  }

  function classes() {
    const cls = flow.show;
    const { a, why, earns, still } = HERO[cls];
    const switching = mode === "switch";
    const result = flow.given.length === QUESTIONS.length ? score(flow.given).winner : null;
    const marked = switching ? current : result; // the class that stays marked while others are looked at
    const title = cls === marked ? (switching ? `You’re ${a}.` : `You sound like ${a}.`) : result ? `Or ${a}, if you like.` : `Be ${a}?`;
    const others = HERO_CLASSES.filter((other) => other !== cls).sort((x, y) => Number(y === marked) - Number(x === marked));
    return (
      <main className="flow-classes">
        <div className="flow-shown">
          <img src={still} alt={picture(cls)} />
          <div className="flow-words">
            <h1 ref={heading} tabIndex={-1}>{title}</h1>
            {levels[cls] !== undefined && <p className="flow-level">Level {levels[cls]}</p>}
            <p className="flow-lead">{why}</p>
            <p className="flow-earns">{earns}</p>
            <button className="primary" {...saves(cls)}>{switching && cls === current ? "Stay" : "Be"} {a}</button>
            {failed}
            <p className="flow-note">
              {switching ? "Each class has its own level. Your other classes keep theirs."
                : played ? "Each class has its own level, and your knight keeps theirs. You can change your class any time from the menu."
                : "You can change your class any time from the menu."}
            </p>
          </div>
        </div>
        <section className="flow-others">
          <h2>{switching ? "Switch to another class" : "Or pick another class"}</h2>
          <div className="flow-cards">
            {others.map((other) => (
              <button key={other} type="button" className="flow-card" onClick={() => onFlow({ ...flow, show: other })}>
                <img src={HERO[other].still} alt="" />
                <span className="flow-card-words">
                  <span className="flow-card-name">{HERO[other].name}{levels[other] !== undefined && <span className="flow-level">Level {levels[other]}</span>}{other === marked && <span className="flow-mark">{switching ? "Your class now" : "Your result"}</span>}</span>
                  <span className="flow-card-why">{HERO[other].why}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      </main>
    );
  }

  return (
    <div className="class-flow">
      <header className="top">
        <Wordmark />
        <div className="who">
          <Avatar name={username} />
          <span className="who-name">{username}</span>
        </div>
      </header>
      {{ intro: start, question, pick: classes }[flow.step]()}
    </div>
  );
}

// Why the save failed, and the way out without a class: the next load of the page asks again.
export function SaveFailed({ error, onLeave }: { error: string; onLeave: () => void }) {
  return (
    <div className="flow-failed">
      <p className="error" role="alert">{error}</p>
      <button type="button" className="text" onClick={onLeave}>Not now</button>
    </div>
  );
}

// The start's six strips, the knight among the middle two: the one everyone has been.
const LINEUP: HeroClass[] = ["necromancer", "mage", "knight", "monk", "archer", "druid"];

// "An archer in the elven wood"
const picture = (cls: HeroClass) => `${HERO[cls].a[0].toUpperCase()}${HERO[cls].a.slice(1)} ${HERO[cls].place}`;

// Per question: how big the fire is, and how far its glow reaches.
const FIRES = [
  { size: 0.4, rx: 120, ry: 42 }, { size: 0.56, rx: 155, ry: 52 }, { size: 0.75, rx: 190, ry: 62 },
  { size: 0.96, rx: 225, ry: 73 }, { size: 1.18, rx: 262, ry: 84 }, { size: 1.4, rx: 300, ry: 96 },
];

function EmptySeat({ q }: { q: number }) {
  const { size, rx, ry } = FIRES[q];
  return (
    <svg className="flow-seat" viewBox="0 0 480 620" preserveAspectRatio="xMidYMax slice" role="img" aria-label="An empty seat by a fire that grows with each question">
      <defs>
        <linearGradient id="seat-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#15112a" /><stop offset="1" stopColor="#4a2c48" /></linearGradient>
        <radialGradient id="seat-glow"><stop offset="0" stopColor="#e2702c" stopOpacity="0.95" /><stop offset="0.5" stopColor="#8a3f1c" stopOpacity="0.55" /><stop offset="1" stopColor="#8a3f1c" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="480" height="440" fill="url(#seat-sky)" />
      <path d="M70 80h3v3h-3zM160 150h2v2h-2zM250 60h3v3h-3zM410 210h2v2h-2zM110 250h2v2h-2zM300 190h3v3h-3z" fill="#f4ecdc" />
      <circle cx="380" cy="110" r="34" fill="#efe4cc" />
      <path d="M0 440 0 372 70 318 150 384 250 302 340 378 410 336 480 380 480 440z" fill="#251d35" />
      <path d="M0 436h480v184H0z" fill="#17101a" />
      <path d="M62 452 92 300 122 452zM392 446 418 322 444 446z" fill="#3a1c1c" />
      <path d="M92 300 122 452 96 452zM418 322 444 446 420 446z" fill="#2a1418" />
      <ellipse cx="270" cy="545" rx={rx} ry={ry} fill="url(#seat-glow)" />
      <path d="M118 498 188 498 196 552 108 552z" fill="#3e2619" />
      <path d="M162 498 188 498 196 552 166 552z" fill="#5c3722" />
      <ellipse cx="153" cy="498" rx="35" ry="9" fill="#a06f3e" />
      <g className="flow-fire">
        <g transform={`translate(280 552) scale(${size})`}>
          <g className="flow-flames">
            <path d="M0-150 44-40 34 0-34 0-44-40z" fill="#e8502a" />
            <path d="M4-112 30-32 24 0-22 0-28-30z" fill="#ff9436" />
            <path d="M2-70 15-18 12 0-12 0-14-18z" fill="#fff0b0" />
            <path d="M-46-58-30 0-62 0z" fill="#f06a2a" />
            <path d="M46-50 60 0 30 0z" fill="#ff9a3c" />
          </g>
        </g>
      </g>
      <path d="M208 556 222 540 242 544 246 562 226 570zM290 568 298 552 320 550 328 566 310 576z" fill="#7a4636" />
      <path d="M246 566 258 550 280 552 286 568 264 578z" fill="#8c5240" />
      <path d="M328 558 336 542 354 544 360 558 344 568z" fill="#643a30" />
    </svg>
  );
}
