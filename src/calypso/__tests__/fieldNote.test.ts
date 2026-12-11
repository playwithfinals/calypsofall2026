import { describe, expect, it, vi } from "vitest";

import { validateFieldNoteInput } from "../fieldNoteValidation";
import { generateLiveFieldNote } from "../fieldNote.server";

const good = { wmo: 123, surfaceTempC: 20.5, maxDepthDbar: 500, time: "2020-01-01" };

describe("field note request validation", () => {
  it("accepts a well-formed float", () => {
    expect(validateFieldNoteInput(good)).toEqual(good);
  });

  it("rejects missing fields", () => {
    expect(validateFieldNoteInput({ wmo: 123 })).toBeNull();
  });

  it("rejects an oversized body", () => {
    expect(validateFieldNoteInput({ ...good, junk: "x".repeat(3000) })).toBeNull();
  });

  it.each([
    ["surfaceTempC too high", { ...good, surfaceTempC: 999 }],
    ["surfaceTempC too low", { ...good, surfaceTempC: -999 }],
    ["maxDepthDbar negative", { ...good, maxDepthDbar: -1 }],
    ["maxDepthDbar above 6000", { ...good, maxDepthDbar: 999999 }],
    ["time not a real date", { ...good, time: "not a date" }],
    ["time over 40 chars", { ...good, time: "x".repeat(100) }],
    ["wmo over 20 chars", { ...good, wmo: "x".repeat(100) }],
  ])("rejects out-of-range input: %s", (_label, body) => {
    expect(validateFieldNoteInput(body)).toBeNull();
  });
});

describe("live field note generation", () => {
  it("reports not_configured without an API key and makes no call", async () => {
    const fetchMock = vi.fn();
    const res = await generateLiveFieldNote(good, undefined, fetchMock as unknown as typeof fetch);
    expect(res).toEqual({ note: null, reason: "not_configured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the key to Lovable's AI gateway and the real numbers in the prompt", async () => {
    const fetchMock = vi.fn(
      async (_url: string, _opts: RequestInit) =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: "Float 123 has been drifting since 2020." } }],
          }),
        ),
    );
    const res = await generateLiveFieldNote(
      good,
      "fake-test-key",
      fetchMock as unknown as typeof fetch,
    );
    const [url, opts] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://ai.gateway.lovable.dev/v1/chat/completions");
    expect((opts.headers as Record<string, string>)["authorization"]).toBe("Bearer fake-test-key");
    const prompt = JSON.parse(String(opts.body)).messages[1].content as string;
    expect(prompt).toContain("20.5");
    expect(prompt).toContain("500");
    expect(res).toEqual({ note: "Float 123 has been drifting since 2020.", reason: null });
  });

  it("does not leak upstream error details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn(async () => new Response("rate limited", { status: 429 }));
    const res = await generateLiveFieldNote(good, "k", fetchMock as unknown as typeof fetch);
    expect(res).toEqual({ note: null, reason: "upstream_error" });
  });

  it("does not leak network error details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn(async () => {
      throw new Error("ECONNREFUSED 10.0.0.1:443");
    });
    const res = await generateLiveFieldNote(good, "k", fetchMock as unknown as typeof fetch);
    expect(JSON.stringify(res)).not.toContain("ECONNREFUSED");
    expect(res.reason).toBe("unreachable");
  });
});
