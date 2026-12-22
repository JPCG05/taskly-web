import { expect, test } from "vitest";
import { cutItems } from "./cut";

const id = (x: string) => x;
const start = (items: string[], max: number) => new Set(items.slice(max));

test("the first ones show, the rest are hidden", () => {
  const items = ["a", "b", "c", "d"];
  expect(cutItems(items, id, 2, start(items, 2))).toEqual(["a", "b"]);
  expect(cutItems(["a"], id, 2, start(["a"], 2))).toEqual(["a"]);
});

test("one that arrives later shows, even at the end", () => {
  const hidden = start(["a", "b", "c"], 2);
  expect(cutItems(["a", "b", "c", "new"], id, 2, hidden)).toEqual(["a", "b", "new"]);
});

test("a hidden one moves up as those above it go, and then stays", () => {
  const hidden = start(["a", "b", "c", "d"], 2);
  expect(cutItems(["b", "c", "d"], id, 2, hidden)).toEqual(["b", "c"]);
  expect(cutItems(["new", "b", "c", "d"], id, 2, hidden)).toEqual(["new", "b", "c"]);
});
