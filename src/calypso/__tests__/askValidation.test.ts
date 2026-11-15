import { describe, it, expect } from "vitest";
import { validateAskInput, stripEmDashes, MAX_TURNS } from "../ask/askValidation";

describe("ask about a float", () => {
  it("rejects an empty question", () => {
    expect(validateAskInput({ wmo: 2901623, question: "   " })).toBeNull();
  });
  it("rejects a question over 400 characters", () => {
    expect(validateAskInput({ wmo: 2901623, question: "a".repeat(401) })).toBeNull();
  });
  it("keeps only the last 6 turns of history", () => {
    const history = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", text: `t${i}` }));
    const v = validateAskInput({ wmo: 2901623, question: "hi", history });
    expect(v?.history.length).toBe(MAX_TURNS);
    expect(v?.history[0]?.text).toBe("t4");
  });
  it("never returns em dashes", () => {
    expect(stripEmDashes("cold \u2014 really cold")).toBe("cold, really cold");
  });
});
