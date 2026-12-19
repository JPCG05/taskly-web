import { expect, test } from "vitest";
import type { Game } from "./api";
import { answer, ASK_WITHIN_MS, asksForClass, back, begin, changesClass, chosenElsewhere, errorOn, type Flow, hasPlayed, intro, pick } from "./classFlow";
import type { StoredGame } from "./store";

const opened = Date.parse("2026-12-18T20:00:00.000Z");
const game = (hero_class: unknown, extra: object = {}): Game =>
  ({ settings: hero_class === undefined ? {} : { hero_class }, hero: { xp: 0 }, areas: [], ...extra }) as unknown as Game;
const stored = (hero_class: unknown, after = 800): StoredGame => ({ data: game(hero_class), me: "maria", syncedAt: new Date(opened + after).toISOString() });
const free = { asked: false, typed: false, open: false };

test("the test opens for an account without a class, as the page opens", () => {
  expect(asksForClass(stored(null), "online", opened, free)).toBe(true);
  expect(asksForClass(stored(null, 0), "online", opened, free)).toBe(true);
  expect(asksForClass(stored(null, ASK_WITHIN_MS), "online", opened, free)).toBe(true);
});

test("it doesn't for a class chosen, or a copy that doesn't say", () => {
  expect(asksForClass(undefined, "online", opened, free)).toBe(false);
  expect(asksForClass(stored("knight"), "online", opened, free)).toBe(false);
  expect(asksForClass(stored("bard"), "online", opened, free)).toBe(false); // from a newer server
  expect(asksForClass(stored(undefined), "online", opened, free)).toBe(false); // from an older one
  expect(asksForClass({ ...stored(null), data: {} as Game }, "online", opened, free)).toBe(false);
});

test("it needs a connection, and never opens in the middle of something", () => {
  expect(asksForClass(stored(null), "offline", opened, free)).toBe(false);
  expect(asksForClass(stored(null), "trouble", opened, free)).toBe(false);
  expect(asksForClass(stored(null, -1), "online", opened, free)).toBe(false); // the copy from the last visit
  expect(asksForClass(stored(null, 16_000), "online", opened, free)).toBe(false);
});

test("nor over someone typing, over an open search, or twice in a page load", () => {
  expect(asksForClass(stored(null), "online", opened, { ...free, typed: true })).toBe(false);
  expect(asksForClass(stored(null), "online", opened, { ...free, open: true })).toBe(false);
  expect(asksForClass(stored(null), "online", opened, { ...free, asked: true })).toBe(false);
});

test("without a class even staying a knight is a choice to save", () => {
  expect(changesClass(game(null), "knight")).toBe(true);
  expect(changesClass(game(null), "mage")).toBe(true);
});

test("staying what they are changes nothing", () => {
  expect(changesClass(game("archer"), "archer")).toBe(false);
  expect(changesClass(game("archer"), "knight")).toBe(true);
  expect(changesClass(game("bard"), "knight")).toBe(false); // a newer server's class, drawn as the knight, stays
  expect(changesClass(game("bard"), "druid")).toBe(true);
});

test("an open test closes when the class was chosen elsewhere, not while this device's own choice is being saved", () => {
  expect(chosenElsewhere(game(null), false)).toBe(false);
  expect(chosenElsewhere(game("druid"), false)).toBe(true);
  // The save syncs before it answers: the game has the class while the choice is still on its way.
  expect(chosenElsewhere(game("druid"), true)).toBe(false);
  expect(chosenElsewhere(game(null), true)).toBe(false);
});

test("someone has played with any XP or any area", () => {
  expect(hasPlayed(game(null))).toBe(false);
  expect(hasPlayed(game(null, { hero: { xp: 10 } }))).toBe(true);
  expect(hasPlayed(game(null, { areas: [{ id: "a" }] }))).toBe(true);
});

const given = (...classes: Parameters<typeof answer>[1][]): Flow => classes.reduce(answer, begin());

test("six answers end on the classes, showing the winner", () => {
  expect(intro.step).toBe("intro");
  expect(begin()).toMatchObject({ step: "question", q: 0, given: [] });
  expect(given("druid")).toMatchObject({ step: "question", q: 1, given: ["druid"] });
  const done = given("druid", "druid", "druid", "druid", "druid", "druid");
  expect(done).toMatchObject({ step: "pick", show: "druid" });
  expect(done.given).toHaveLength(6);
  // the spec's example: knight and mage tie, and the last question decides
  expect(given("druid", "druid", "knight", "mage", "necromancer", "mage").show).toBe("mage");
});

test("Back keeps the answers, and answering again replaces one", () => {
  const second = back(given("druid", "mage"));
  expect(second).toMatchObject({ step: "question", q: 1, given: ["druid", "mage"] });
  expect(answer(second, "archer")).toMatchObject({ q: 2, given: ["druid", "archer"] });
  const first = back(second);
  expect(answer(first, "knight")).toMatchObject({ q: 1, given: ["knight", "mage"] });
  expect(back(first)).toMatchObject({ step: "intro" });
});

test("picking without the test gives no answers", () => {
  expect(pick("archer")).toMatchObject({ step: "pick", given: [], show: "archer" });
});

test("a failed save's reason shows where it failed, and goes when the step or the class shown changes", () => {
  const why = "Couldn't reach the server.";
  const done = given("druid", "druid", "druid", "druid", "druid", "druid");
  expect(errorOn(done, done, why, game(null))).toBe(why);
  expect(errorOn(done, null, why, game(null))).toBe("");
  expect(errorOn(done, done, "", game(null))).toBe(""); // the next save has begun
  expect(errorOn({ ...done, show: "mage" }, done, why, game(null))).toBe("");
  const start = { ...intro };
  expect(errorOn(start, start, why, game(null))).toBe(why);
  expect(errorOn(begin(), start, why, game(null))).toBe("");
  expect(errorOn(back(begin()), start, why, game(null))).toBe("");
  // It did reach the server, and only the answer was lost: they are a druid now.
  const other = pick("druid");
  expect(errorOn(other, other, why, game("archer"))).toBe(why);
  expect(errorOn(other, other, why, game("druid"))).toBe("");
});
