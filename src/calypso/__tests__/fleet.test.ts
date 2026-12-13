import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { isComplete, loadFleetFloat, parseFleetIndex, parseTracks, spreadOut } from "../ask/fleet.server";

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
});

describe("the daily fleet build", () => {
  it("keeps only floats whose newest profile opens", async () => {
    vi.resetModules();
    const { openFleet } = await import("../ask/fleet.server");
    const rows = [
      "bodc/1902111/profiles/R1902111_089.nc,20261211085558,49.92,-48.696,A,846,BO,x",
      "aoml/4902915/profiles/R4902915_700.nc,20261211002920,27.2,-91.06,A,854,AO,x", // all readings flagged bad
      ...Array.from({ length: 120 }, (_, i) => `aoml/${4900000 + i}/profiles/R${4900000 + i}_001.nc,20261210000000,1,1,A,846,AO,x`),
    ];
    const fake = vi.fn(async (url: string) => {
      if (url.endsWith(".txt")) return new Response(rows.join("\n"));
      if (url.includes("4902915")) return new Response(new ArrayBuffer(8)); // unreadable: counts as failed
      return new Response(nc);
    });
    const out = await openFleet(fake as unknown as typeof fetch, Date.parse("2026-12-12T00:00:00Z"), 4);
    expect(out.checked).toBe(122);
    expect(out.floats.some((x) => x.wmo === 4902915)).toBe(false);
    expect(out.floats.some((x) => x.wmo === 1902111)).toBe(true);
  });
});

describe("picking the floats on the map", () => {
  const float = (depths: number[]) =>
    ({ depthProfile: depths.map((pressureDbar) => ({ pressureDbar, temperatureC: 5, salinityPsu: 35 })) }) as Parameters<typeof isComplete>[0];
  const every100 = Array.from({ length: 20 }, (_, i) => 5 + i * 100);

  it("keeps only profiles that run from the surface to the bottom without a hole", () => {
    expect(isComplete(float(every100))).toBe(true);
    expect(isComplete(float([]))).toBe(false);
    expect(isComplete(float(every100.slice(5)))).toBe(false); // starts 505 dbar down
    expect(isComplete(float(every100.slice(0, 10)))).toBe(false); // stops at 905
    expect(isComplete(float(every100.filter((p) => p !== 905)))).toBe(false); // 200 dbar hole
  });

  it("spreads floats out, across the date line too", () => {
    const at = (wmo: number, lon: number) => ({ wmo, lat: 0, lon });
    const picked = spreadOut([at(1, 179), at(2, -179), at(3, 0), at(4, 1)], 2);
    expect(picked.map((f) => f.wmo)).toEqual([1, 3]);
    expect(spreadOut([], 5)).toEqual([]);
  });

  it("makes one track per float, one position per dive, oldest first", () => {
    const csv = [
      "platform_number,cycle_number,time,latitude,longitude",
      ",,UTC,degrees_north,degrees_east",
      "7,2,2026-12-11T00:00:00Z,1.5,2.5",
      "7,1,2026-12-01T00:00:00Z,1,2",
      "7,1,2026-12-01T05:00:00Z,1.1,2.1",
      "8,1,2026-12-01T00:00:00Z,NaN,2",
    ].join("\n");
    const tracks = parseTracks(csv);
    expect(tracks.get(7)!.map((p) => p.lat)).toEqual([1.1, 1.5]);
    expect(tracks.has(8)).toBe(false);
  });
});

describe("the data file on the page", () => {
  it("has 100 different floats, each complete and with a drift track", async () => {
    const { loadBundled } = await import("../data/bundled.js");
    const { loadArgoFloats } = await import("../data/index.js");
    loadBundled();
    const floats = loadArgoFloats() as Parameters<typeof isComplete>[0][];
    expect(new Set(floats.map((f) => f.wmo)).size).toBe(100);
    expect(floats.filter((f) => !isComplete(f))).toEqual([]);
    expect(floats.every((f) => f.trajectory.length >= 5)).toBe(true);
  });
});
