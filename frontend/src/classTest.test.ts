import { expect, test } from "vitest";
import { QUESTIONS, score } from "./classTest";
import { HERO_CLASSES } from "./gameRules";

test("each question has one answer of 2 points and one of 1 point for every class", () => {
  expect(QUESTIONS).toHaveLength(6);
  for (const { answers } of QUESTIONS) {
    expect(answers.map((a) => a.main).sort()).toEqual([...HERO_CLASSES].sort());
    expect(answers.map((a) => a.second).sort()).toEqual([...HERO_CLASSES].sort());
    for (const a of answers) expect(a.main).not.toBe(a.second);
  }
});

test("a tie: the last question's points count half as much again", () => {
  const { total, winner } = score(["monk", "monk", "mage", "druid", "necromancer", "mage"]);
  expect(winner).toBe("mage");
  expect(total).toMatchObject({ knight: 2, mage: 6, archer: 0, druid: 3, necromancer: 3, monk: 5 });
});

test("every way to answer has one winner, and no class is favoured", () => {
  const wins: Record<string, number> = {};
  for (let code = 0; code < 6 ** 6; code++) {
    const given = QUESTIONS.map((q, i) => q.answers[Math.floor(code / 6 ** i) % 6].main);
    const { total, winner } = score(given);
    const best = Math.max(...Object.values(total));
    expect(Object.values(total).filter((n) => n === best)).toEqual([total[winner]]);
    wins[winner] = (wins[winner] ?? 0) + 1;
  }
  expect(wins).toEqual({ knight: 7779, mage: 7740, archer: 7786, druid: 7812, necromancer: 7802, monk: 7737 });
});

test.each(HERO_CLASSES)("answering as a %s all the way gives that class", (cls) => {
  expect(score(Array(6).fill(cls)).winner).toBe(cls);
});
