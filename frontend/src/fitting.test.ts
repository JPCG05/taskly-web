import { expect, test } from "vitest";
import { fitting } from "./fitting";

test("every pill, when they fit with the +", () => {
  expect(fitting([100, 100], 260, 90, 50)).toBe(2);
  expect(fitting([], 100, 90, 50)).toBe(0);
});

test("else as many as leave room for All lists, never all of them", () => {
  expect(fitting([100, 100, 100], 300, 90, 50)).toBe(2);
  expect(fitting([100, 40], 185, 40, 50)).toBe(1);
  expect(fitting([300, 100], 200, 90, 50)).toBe(0);
});
