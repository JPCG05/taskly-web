// The class test: six questions whose six answers each give 2 points to one class and 1 to another, and
// the scoring that picks the class (the spec's "Scoring"). Pure; the screens are drawn over it.
import { HERO_CLASSES, type HeroClass } from "./gameRules";

type Answer = { main: HeroClass; second: HeroClass; text: string };
type Question = { title: string; answers: Answer[] };

export const QUESTIONS: Question[] = [
  {
    title: "A big job lands on your plate. What do you do first?",
    answers: [
      { main: "mage", second: "necromancer", text: "Read up on it until it makes sense" },
      { main: "knight", second: "archer", text: "Start on it right away" },
      { main: "necromancer", second: "druid", text: "Dig out something old I can reuse" },
      { main: "archer", second: "mage", text: "Find the one part that matters most" },
      { main: "druid", second: "monk", text: "Do a little of it every day" },
      { main: "monk", second: "knight", text: "Clear my head, then get going" },
    ],
  },
  {
    title: "What does a really good day look like?",
    answers: [
      { main: "knight", second: "necromancer", text: "A long list, all crossed off" },
      { main: "druid", second: "monk", text: "No rush, and everything moved a bit" },
      { main: "monk", second: "knight", text: "Calm all day, and still got it all done" },
      { main: "archer", second: "mage", text: "One thing, done really well" },
      { main: "mage", second: "archer", text: "Something finally clicked" },
      { main: "necromancer", second: "druid", text: "An old project, alive again" },
    ],
  },
  {
    title: "Halfway through, it goes wrong. What now?",
    answers: [
      { main: "archer", second: "mage", text: "Step back and try another angle" },
      { main: "necromancer", second: "knight", text: "Save what I can and rebuild" },
      { main: "mage", second: "druid", text: "Stop and work out why" },
      { main: "druid", second: "monk", text: "Give it time and come back to it" },
      { main: "monk", second: "necromancer", text: "Breathe, then start again from the top" },
      { main: "knight", second: "archer", text: "Push through it" },
    ],
  },
  {
    title: "When do you do your best work?",
    answers: [
      { main: "druid", second: "monk", text: "After some time outside" },
      { main: "monk", second: "archer", text: "Early, before the world wakes up" },
      { main: "mage", second: "knight", text: "With all my notes in front of me" },
      { main: "knight", second: "druid", text: "With other people around" },
      { main: "necromancer", second: "mage", text: "Late, when everyone is asleep" },
      { main: "archer", second: "necromancer", text: "When nobody can interrupt me" },
    ],
  },
  {
    title: "A friend is stuck on something hard. How do you help?",
    answers: [
      { main: "necromancer", second: "mage", text: "Find out how it was solved before" },
      { main: "knight", second: "monk", text: "Show up and do it with them" },
      { main: "monk", second: "druid", text: "Help them slow down and breathe" },
      { main: "archer", second: "knight", text: "Tell them the one thing to fix first" },
      { main: "druid", second: "necromancer", text: "Check in on them every few days" },
      { main: "mage", second: "archer", text: "Explain how it all works" },
    ],
  },
  {
    title: "You get a free hour. What do you do with it?",
    answers: [
      { main: "mage", second: "necromancer", text: "Read about something new" },
      { main: "archer", second: "monk", text: "Get ahead on what matters most" },
      { main: "monk", second: "knight", text: "Practise something until it’s easy" },
      { main: "druid", second: "mage", text: "Go for a walk" },
      { main: "knight", second: "archer", text: "Clear a few small things off my list" },
      { main: "necromancer", second: "druid", text: "Open a project I never finished" },
    ],
  },
];

// What answer `main` of question i gives to cls: 2, 1 or 0.
function points(i: number, main: HeroClass, cls: HeroClass): number {
  const answer = QUESTIONS[i].answers.find((a) => a.main === main);
  return answer?.main === cls ? 2 : answer?.second === cls ? 1 : 0;
}

// given: the answer picked in each question, named by its 2-point class. On a tie the last question's
// points count half as much again for the tied classes, then the one before, and so on back.
export function score(given: HeroClass[]): { total: Record<HeroClass, number>; winner: HeroClass } {
  const total = Object.fromEntries(HERO_CLASSES.map((cls) => [cls, 0])) as Record<HeroClass, number>;
  given.forEach((main, i) => {
    for (const cls of HERO_CLASSES) total[cls] += points(i, main, cls);
  });
  const leaders = (among: readonly HeroClass[]) => {
    const best = Math.max(...among.map((cls) => total[cls]));
    return among.filter((cls) => total[cls] === best);
  };
  let tied = leaders(HERO_CLASSES);
  for (let i = given.length - 1; i >= 0 && tied.length > 1; i--) {
    for (const cls of tied) total[cls] += points(i, given[i], cls) * 0.5;
    tied = leaders(tied);
  }
  return { total, winner: tied[0] };
}
