import { describe, expect, it } from "vitest";
import { returnMessage, splitReturn } from "./googleCalendar";

describe("coming back from Google", () => {
  it("takes the result out of the address", () => {
    expect(splitReturn("?google=connected&x=1")).toEqual({ result: "connected", rest: "?x=1" });
    expect(splitReturn("?google=declined")).toEqual({ result: "declined", rest: "" });
    expect(splitReturn("")).toEqual({ result: null, rest: "" });
  });

  it("says what happened", () => {
    expect(returnMessage(null)).toBeNull();
    expect(returnMessage("connected")?.error).toBe(false);
    expect(returnMessage("scopes")?.text).toMatch(/both permissions/);
    expect(returnMessage("anything else")?.error).toBe(true);
  });
});
