import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { buildAskMessages, keyFacts } from "../ask/askFloat.server";
import { loadArgoFloats } from "../data/index.js";

type Reading = { pressureDbar: number; temperatureC: number; salinityPsu: number };
type Float = { wmo: number; depthProfile: Reading[] };
const floats = loadArgoFloats() as Float[];

describe("the model gets the true extremes, not just a sample", () => {
  it("reports the warmest, coldest, saltiest and freshest of every reading", () => {
    for (const f of floats) {
      const p = f.depthProfile;
      const facts = keyFacts(p);
      expect(facts).toContain(`warmest ${Math.max(...p.map((r) => r.temperatureC))} C`);
      expect(facts).toContain(`coldest ${Math.min(...p.map((r) => r.temperatureC))} C`);
      expect(facts).toContain(`saltiest ${Math.max(...p.map((r) => r.salinityPsu))} PSU`);
      expect(facts).toContain(`freshest ${Math.min(...p.map((r) => r.salinityPsu))} PSU`);
    }
  });

  it("puts them in the prompt, and an extreme the sample misses is still there", () => {
    // Find a float whose warmest reading is NOT one of the sampled rows.
    const missed = floats.find((f) => {
      const p = f.depthProfile;
      const step = Math.max(1, Math.ceil(p.length / 40));
      const warm = p.reduce((a, b) => (b.temperatureC > a.temperatureC ? b : a));
      const i = p.indexOf(warm);
      return i % step !== 0 && i !== p.length - 1;
    });
    expect(missed).toBeDefined();
    const prompt = buildAskMessages(missed as Parameters<typeof buildAskMessages>[0], { wmo: missed!.wmo, question: "warmest?", note: "", history: [] })
      .map((m) => m.content)
      .join("\n");
    const warm = Math.max(...missed!.depthProfile.map((r) => r.temperatureC));
    expect(prompt).toContain(`Key facts from all ${missed!.depthProfile.length} readings`);
    expect(prompt).toContain(`warmest ${warm} C`);
  });

  it("asks for plain text, so no stray markdown asterisks", () => {
    const server = readFileSync("src/calypso/ask/askFloat.server.ts", "utf8");
    expect(server).toMatch(/Plain text only: no markdown/);
  });
});
