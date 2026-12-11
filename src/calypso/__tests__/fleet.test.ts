import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { loadFleetFloat, parseFleetIndex } from "../ask/fleet.server";
import { validateWmo } from "../fleet.functions";

// Real lines from the Argo GDAC's index of this week's profiles, and a
// real profile file (float 1902111, cycle 89).
const fixtures = join(__dirname, "fixtures");
const index = readFileSync(join(fixtures, "ar_index_this_week_prof_sample.txt"), "utf8");
const file = readFileSync(join(fixtures, "R1902111_089.nc"));
const nc = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;

describe("the fleet index", () => {
  const fleet = parseFleetIndex(index);

  it("keeps one entry per float: its newest core profile", () => {
    const f = fleet.find((x) => x.wmo === 1902111)!;
    expect(f).toEqual({
      wmo: 1902111,
      lat: 49.92,
      lon: -48.696,
      time: "2026-12-11T08:55:58Z",
      dac: "bodc",
      file: "bodc/1902111/profiles/R1902111_089.nc",
      cycle: 89,
    });
    expect(new Set(fleet.map((x) => x.wmo)).size).toBe(fleet.length);
  });

  it("skips other sensors' files, descending profiles and the header", () => {
    expect(fleet.every((f) => /^[a-z]+\/\d+\/profiles\/[RD]\d+_\d+\.nc$/.test(f.file))).toBe(true);
    expect(parseFleetIndex("# header\nfile,date,latitude,longitude\n")).toEqual([]);
    expect(parseFleetIndex("aoml/1/profiles/BR1_001.nc,20261201000000,1,1\naoml/1/profiles/R1_001D.nc,20261201000000,1,1")).toEqual([]);
  });

  it("leaves out floats whose newest profile is older than `since`", () => {
    // Float 3902557's April profiles were re-checked this week, so they are
    // in the weekly index, but the float didn't surface this week.
    const old = "aoml/3902557/profiles/D3902557_081.nc,20260509050345,-58.378,136.823,I,846,AO,20261209100926";
    expect(parseFleetIndex(old)).toHaveLength(1);
    expect(parseFleetIndex(old, Date.parse("2026-12-05T00:00:00Z"))).toEqual([]);
    expect(parseFleetIndex(index, Date.parse("2026-12-05T00:00:00Z")).some((f) => f.wmo === 1902111)).toBe(true);
  });

  it("drops rows without a usable position", () => {
    expect(parseFleetIndex("aoml/1901514/profiles/R1901514_549.nc,20261207192320,,44.6,I,846,AO,x")).toEqual([]);
    expect(parseFleetIndex("aoml/1901514/profiles/R1901514_549.nc,20261207192320,99999,44.6,I,846,AO,x")).toEqual([]);
  });
});

describe("opening a fleet float", () => {
  it("reads its newest file from the GDAC, and uses the S3 copy if the GDAC fails", async () => {
    const calls: string[] = [];
    const fake = vi.fn(async (url: string) => {
      calls.push(url);
      if (url.endsWith(".txt")) return new Response(index + "\n" + Array.from({ length: 120 }, (_, i) => `aoml/${4900000 + i}/profiles/R${4900000 + i}_001.nc,20261210000000,1,1,A,846,AO,x`).join("\n"));
      if (url.startsWith("https://data-argo.ifremer.fr/dac/")) return new Response("", { status: 503 });
      return new Response(nc);
    });
    const now = Date.parse("2026-12-12T00:00:00Z");
    const f = await loadFleetFloat(1902111, fake as unknown as typeof fetch, now);
    expect(calls.slice(1)).toEqual([
      "https://data-argo.ifremer.fr/dac/bodc/1902111/profiles/R1902111_089.nc",
      "https://argo-gdac-sandbox.s3.amazonaws.com/pub/dac/bodc/1902111/profiles/R1902111_089.nc",
    ]);
    expect(f).toMatchObject({ wmo: 1902111, time: "2026-12-11T08:55:58Z", dac: "bodc", surfaceTempC: 4.325 });
    expect(f!.depthProfile.length).toBeGreaterThan(500);
    // a float that isn't in this week's index
    expect(await loadFleetFloat(1234567, fake as unknown as typeof fetch, now)).toBeNull();
  });

  it("only accepts real float numbers", () => {
    expect(validateWmo({ wmo: 1902111 })).toBe(1902111);
    for (const bad of [{ wmo: "x" }, { wmo: 1.5 }, { wmo: -3 }, null, { wmo: 1e12 }]) expect(() => validateWmo(bad)).toThrow();
  });
});

describe("this week's robot records", () => {
  it("gives a record only to a robot whose newest profile opens", async () => {
    vi.resetModules();
    const { getFleetRecords } = await import("../ask/fleet.server");
    const line = (wmo: number, cycle: number, lat: number, day: string) =>
      `aoml/${wmo}/profiles/R${wmo}_${String(cycle).padStart(3, "0")}.nc,202612${day}000000,${lat},10,A,846,AO,x`;
    const rows = [
      line(4902915, 700, 27.2, "10"), // most dives, but its file won't open
      line(4902912, 698, 26.6, "10"),
      line(4903981, 1, 84.2, "09"),
      line(3902557, 102, -64.5, "08"),
      ...Array.from({ length: 120 }, (_, i) => line(4900000 + i, 50, 10, "10")),
    ];
    const fake = vi.fn(async (url: string) => {
      if (url.endsWith(".txt")) return new Response(rows.join("\n"));
      if (url.includes("4902915")) return new Response("", { status: 404 });
      return new Response(nc);
    });
    const r = await getFleetRecords(fake as unknown as typeof fetch, Date.parse("2026-12-12T00:00:00Z"));
    expect(r.map((x) => [x.value, x.wmo])).toEqual([
      ["Dive 698", 4902912],
      ["84.2°N", 4903981],
      ["64.5°S", 3902557],
      ["1", 4903981],
    ]);
    expect(r[3]!.label).toBe("robot on its first dive");
  });
});
