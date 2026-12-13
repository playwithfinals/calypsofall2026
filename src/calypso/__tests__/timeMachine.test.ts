import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { fetchSurface, readPastDive } from "../ask/fleet.server";
import { validateDive } from "../ask/pastDive.functions";

const file = readFileSync(join(__dirname, "fixtures", "R1902111_089.nc"));
const nc = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;

describe("the date button", () => {
  it("takes each dive's shallowest good temperature", async () => {
    // float, dive, time, lat, lon, mode, pres/temp/psal, their QC, adjusted, their QC
    const row = (wmo: number, dive: number, p: number, t: number, qc: string) =>
      `${wmo},${dive},2012-06-03T00:00:00Z,1,2,R,${p},${t},35,1,${qc},1,NaN,NaN,NaN,,,`;
    const csv = [
      "names",
      "units",
      row(7, 3, 8, 20.5, "1"),
      row(7, 3, 4, 21, "1"),
      row(7, 3, 1, 99, "4"),
      row(8, 1, 5, 3, "2"),
    ].join("\n");
    const dives = await fetchSurface(
      [7, 8],
      (async () => new Response(csv)) as unknown as typeof fetch,
    );
    expect(dives.map((d) => [d.wmo, d.cycle, d.temp, d.lat, d.lon])).toEqual([
      [7, 3, 21, 1, 2],
      [8, 1, 3, 1, 2],
    ]);
  });

  it("reads a past dive, trying the checked file first and then the raw one", async () => {
    const asked: string[] = [];
    const fake = (async (url: string) => {
      asked.push(url);
      return /\/R1902111_089\.nc$/.test(url) ? new Response(nc) : new Response("", { status: 404 });
    }) as unknown as typeof fetch;
    const dive = await readPastDive(1902111, 89, "bodc", fake);
    expect(asked[0]).toMatch(/\/bodc\/1902111\/profiles\/D1902111_089\.nc$/);
    expect(dive).toMatchObject({
      wmo: 1902111,
      dac: "bodc",
      trajectory: [{ lat: 49.92, lon: -48.696 }],
    });
  });

  it("only takes a real float, dive and data centre", () => {
    expect(validateDive({ wmo: 1902111, cycle: 89, dac: "bodc" })).toEqual({
      wmo: 1902111,
      cycle: 89,
      dac: "bodc",
    });
    for (const bad of [
      null,
      {},
      { wmo: 1.5, cycle: 1, dac: "bodc" },
      { wmo: 1, cycle: 1, dac: "../x" },
      { wmo: 1, cycle: -1, dac: "aoml" },
    ])
      expect(() => validateDive(bad)).toThrow();
  });

  it("ships a history of exactly the floats on the map", () => {
    const months = JSON.parse(readFileSync("public/data/history.json", "utf8"));
    const sample = JSON.parse(readFileSync("src/calypso/data/argo_sample.json", "utf8"));
    const today = new Set(sample.floats.map((f: { wmo: number }) => f.wmo));
    expect(months.length).toBeGreaterThan(12);
    for (const { month, floats } of months) {
      expect(new Set(floats.map((f: unknown[]) => f[0])).size).toBe(floats.length);
      for (const [wmo, , , time, lat, lon, temp] of floats) {
        expect(today.has(wmo)).toBe(true);
        expect(time.startsWith(month)).toBe(true);
        expect(Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && temp > -2.5 && temp < 36).toBe(true);
      }
    }
  });
});
