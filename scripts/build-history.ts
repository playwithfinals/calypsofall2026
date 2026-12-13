// Where today's 100 floats were in earlier months: public/data/history.json,
// for the date button. Every float in src/calypso/data/argo_sample.json gets
// its first dive of each month since it was launched: when and where it
// came up, and how warm the surface was, all from Ifremer's ERDDAP.
// Run it after build-floats.ts, so the two files hold the same floats.
// Usage: bun scripts/build-history.ts
import { readFileSync, writeFileSync } from "node:fs";
import { fetchSurface, type SurfaceDive } from "../src/calypso/ask/fleet.server";

// [wmo, dive, data centre, time, lat, lon, surface °C]
type Row = [number, number, string, string, number, number, number];

const sample = JSON.parse(readFileSync("src/calypso/data/argo_sample.json", "utf8"));
const dacs = new Map<number, string>(
  sample.floats.map((f: { wmo: number; dac: string }) => [f.wmo, f.dac]),
);
const wmos = [...dacs.keys()];

async function dives(batch: number[]): Promise<SurfaceDive[]> {
  for (let tries = 1; ; tries++) {
    try {
      return await fetchSurface(batch);
    } catch (e) {
      if (tries === 4) throw e;
      await new Promise((ok) => setTimeout(ok, tries * 5000));
    }
  }
}

// If ERDDAP doesn't answer, what yesterday's file says about these floats.
const FILE = "public/data/history.json";
const before: { month: string; floats: Row[] }[] = JSON.parse(readFileSync(FILE, "utf8"));
const yesterday = (batch: number[]): SurfaceDive[] =>
  before
    .flatMap((m) => m.floats)
    .filter(([wmo]) => batch.includes(wmo))
    .map(([wmo, cycle, , time, lat, lon, temp]) => ({ wmo, cycle, time, lat, lon, temp }));

// A value no ocean has, flagged good by mistake, is left out.
const possible = (d: SurfaceDive) =>
  Math.abs(d.lat) <= 90 && Math.abs(d.lon) <= 180 && d.temp > -2.5 && d.temp < 36;

const thisMonth = new Date().toISOString().slice(0, 7);
const months = new Map<string, Map<number, SurfaceDive>>();
for (let i = 0; i < wmos.length; i += 20) {
  const batch = wmos.slice(i, i + 20);
  const found = await dives(batch).catch((e) => {
    console.warn(`::warning::ERDDAP didn't answer (${e}); kept yesterday's history`);
    return yesterday(batch);
  });
  for (const d of found) {
    const month = d.time.slice(0, 7);
    if (month >= thisMonth || !possible(d)) continue;
    if (!months.has(month)) months.set(month, new Map());
    const first = months.get(month)!.get(d.wmo);
    if (!first || d.time < first.time) months.get(month)!.set(d.wmo, d);
  }
}

const out = [...months.keys()].sort().map((month) => ({
  month,
  floats: [...months.get(month)!.values()]
    .sort((a, b) => a.wmo - b.wmo)
    .map((d): Row => [
      d.wmo,
      d.cycle,
      dacs.get(d.wmo)!,
      d.time,
      +d.lat.toFixed(3),
      +d.lon.toFixed(3),
      +d.temp.toFixed(3),
    ]),
}));
const seen = new Set(out.flatMap((m) => m.floats.map((f) => f[0])));
if (seen.size < wmos.length * 0.8) throw new Error(`only ${seen.size} floats have a history`);
writeFileSync(FILE, `[\n${out.map((m) => JSON.stringify(m)).join(",\n")}\n]\n`);
console.log(`${out.length} months from ${out[0]!.month}, ${seen.size} of ${wmos.length} floats`);
