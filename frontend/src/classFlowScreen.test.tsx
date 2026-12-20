import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { answer, back, begin, intro, pick, type Flow } from "./classFlow";
import { FlowView, SaveFailed } from "./ClassFlowScreen";
import { HERO_CLASSES, type HeroClass } from "./gameRules";
import { HERO } from "./heroClasses";

vi.mock("./useGameCall", () => ({ useGameCall: vi.fn() })); // it opens the device's database, which Node doesn't have

type Props = ComponentProps<typeof FlowView>;

function draw(flow: Flow, extra: Partial<Props> = {}): string {
  const html = renderToStaticMarkup(
    <FlowView flow={flow} mode="test" current="knight" played={false} levels={{}} username="maria" busy={false} error="" onFlow={() => {}} onChoose={() => {}} onLeave={() => {}} {...extra} />,
  );
  expect(html.toLowerCase()).not.toContain("last word");
  expect(html.match(/<h1/g)).toHaveLength(1);
  expect(html).toContain("maria");
  return html;
}
const button = (text: string) => new RegExp(`<button[^>]*>${text}</button>`);
const times = (html: string, text: string) => html.split(text).length - 1;
const result = (cls: HeroClass) => Array.from({ length: 6 }).reduce<Flow>((flow) => answer(flow, cls), begin());
const cards = (html: string) => HERO_CLASSES.filter((cls) => html.includes(`<span class="flow-card-name">${HERO[cls].name}`));

test("the start, for someone who has played", () => {
  const html = draw(intro, { played: true });
  expect(html).toContain(">Are you really a knight?</h1>");
  expect(html).toContain("Until now, everyone was. There are new classes to play, so answer 6 quick questions and see which one sounds like you.");
  expect(html).toMatch(button("Take the test"));
  expect(html).toMatch(button("Stay a knight"));
  expect(html).not.toContain("Pick a class myself");
  for (const cls of HERO_CLASSES) expect(html).toContain(HERO[cls].still);
});

test("the start, for someone new", () => {
  const html = draw(intro);
  expect(html).toContain(">Who are you in this story?</h1>");
  expect(html).toContain("Taskly turns your to-dos into quests, with a character who grows as you finish them. Answer 6 quick questions and we’ll suggest a class.");
  expect(html).toMatch(button("Take the test"));
  expect(html).toMatch(button("Pick a class myself"));
  expect(html).not.toContain("Stay a knight");
  for (const cls of HERO_CLASSES) expect(html).toContain(HERO[cls].still); // the monk too
});

test("a question, its six answers and Back", () => {
  const html = draw(answer(begin(), "archer"));
  expect(html).toContain("Question 2 of 6");
  expect(html).toContain(">What does a really good day look like?</h1>");
  for (const text of ["A long list, all crossed off", "No rush, and everything moved a bit", "One thing, done really well", "Something finally clicked", "An old project, alive again", "Calm all day, and still got it all done"]) {
    expect(html).toMatch(button(text));
  }
  expect(times(html, 'aria-pressed="false"')).toBe(6);
  expect(html).toMatch(button("Back"));
});

test("after Back the answer given is the pressed one", () => {
  const html = draw(back(answer(begin(), "druid")));
  expect(html).toContain("Question 1 of 6");
  expect(html).toMatch(/aria-pressed="true"[^>]*>Do a little of it every day</);
  expect(times(html, 'aria-pressed="true"')).toBe(1);
});

test("the result: the winner, and the other five", () => {
  const html = draw(result("archer"), { played: true });
  expect(html).toContain(">You sound like an archer.</h1>");
  expect(html).toContain(HERO.archer.why);
  expect(html).toContain(HERO.archer.earns);
  expect(html).toMatch(button("Be an archer"));
  expect(html).toContain("Or pick another class");
  expect(html).toContain("Each class has its own level, and your knight keeps theirs. You can change your class any time from the menu.");
  expect(cards(html)).toEqual(["knight", "mage", "druid", "necromancer", "monk"]);
  expect(html).not.toContain("Your result");
  expect(draw(result("druid"))).toContain("You sound like a druid.");
});

test("someone new hears only that the class can change", () => {
  const html = draw(result("archer"));
  expect(html).toContain("You can change your class any time from the menu.");
  expect(html).not.toContain("Each class has its own level");
});

test("previewing another class keeps the result marked", () => {
  const html = draw({ ...result("archer"), show: "druid" });
  expect(html).toContain(">Or a druid, if you like.</h1>");
  expect(html).toMatch(button("Be a druid"));
  expect(times(html, "Your result")).toBe(1);
  expect(html).toMatch(/Archer.{0,80}Your result/);
  expect(cards(html)).toEqual(["knight", "mage", "archer", "necromancer", "monk"]);
  expect(draw({ ...result("druid"), show: "archer" })).toContain("Or an archer, if you like.");
});

test("picking without a result", () => {
  const html = draw(pick("knight"));
  expect(html).toContain(">Be a knight?</h1>");
  expect(html).toMatch(button("Be a knight"));
  expect(html).not.toContain("Your result");
  expect(draw(pick("archer"))).toContain(">Be an archer?</h1>");
});

test("changing class starts from the current one", () => {
  const html = draw(pick("archer"), { mode: "switch", current: "archer", played: true });
  expect(html).toContain(">You’re an archer.</h1>");
  expect(html).toMatch(button("Stay an archer"));
  expect(html).toContain("Switch to another class");
  expect(html).toContain(">Each class has its own level. Your other classes keep theirs.<");
  expect(html).not.toContain("Your class now");
});

test("a class that has been played shows its level, on its card and when it is the one shown", () => {
  const html = draw(pick("druid"), { mode: "switch", current: "druid", played: true, levels: { knight: 3, druid: 1 } });
  expect(html).toMatch(/>You’re a druid\.<\/h1><p class="flow-level">Level 1<\/p>/);
  expect(html).toMatch(/Knight<span class="flow-level">Level 3<\/span>/);
  expect(times(html, "flow-level")).toBe(2);
  expect(draw(pick("druid"))).not.toContain("flow-level");
});

test("changing to another class marks the current one", () => {
  const html = draw(pick("druid"), { mode: "switch", current: "archer", played: true });
  expect(html).toContain(">Be a druid?</h1>");
  expect(html).toMatch(button("Be a druid"));
  expect(times(html, "Your class now")).toBe(1);
  expect(html).toMatch(/Archer.{0,80}Your class now/);
});

test("a failed save says why, next to a button that still works", () => {
  for (const flow of [result("archer"), intro]) {
    const html = draw(flow, { played: true, error: "Couldn't reach the server." });
    expect(html).toMatch(/<\/button>(<\/div>)?<div class="flow-failed"><p[^>]*role="alert"[^>]*>Couldn&#x27;t reach the server\.<\/p><button[^>]*>Not now<\/button>/);
    expect(html).not.toContain("disabled");
  }
  expect(draw(result("archer"))).not.toContain('role="alert"');
  expect(draw(result("archer"), { busy: true })).toMatch(/aria-disabled="true"[^>]*>Be an archer</);
});

test("Not now is there only after a failed save, and leaves", () => {
  for (const [flow, mode] of [[intro, "test"], [result("archer"), "test"], [pick("knight"), "test"], [pick("druid"), "switch"]] as const) {
    expect(draw(flow, { mode, played: true })).not.toContain("Not now");
    expect(draw(flow, { mode, played: true, busy: true })).not.toContain("Not now");
    expect(times(draw(flow, { mode, played: true, error: "No." }), "Not now")).toBe(1);
  }
  const onLeave = vi.fn();
  const [, notNow] = SaveFailed({ error: "No.", onLeave }).props.children;
  notNow.props.onClick();
  expect(onLeave).toHaveBeenCalledOnce();
});
