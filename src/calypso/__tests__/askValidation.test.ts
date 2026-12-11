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

describe("visit tag and optional name", () => {
  const base = { wmo: 1902111, question: "how deep?" };
  it("keeps a well-formed tag and a plain name", () => {
    const v = validateAskInput({ ...base, session: "blue-otter-42", name: "  Ana  María " })!;
    expect(v.session).toBe("blue-otter-42");
    expect(v.name).toBe("Ana María");
  });
  it("drops odd tags and names but still accepts the question", () => {
    const v = validateAskInput({ ...base, session: "x'); drop table", name: "<script>" })!;
    expect(v.session).toBeNull();
    expect(v.name).toBeNull();
    expect(validateAskInput({ ...base, name: "x".repeat(41) })!.name).toBeNull();
  });
});

describe("server choice", () => {
  const base = { wmo: 1902111, question: "how deep?" };
  it("accepts the five choices and falls back to auto", () => {
    for (const s of ["auto", "erddap", "gdac", "s3", "snapshot"]) expect(validateAskInput({ ...base, source: s })!.source).toBe(s);
    expect(validateAskInput({ ...base, source: "http://evil" })!.source).toBe("auto");
    expect(validateAskInput(base)!.source).toBe("auto");
  });
});
