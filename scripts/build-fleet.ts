// Run by the daily data job: writes public/data/fleet.json. Of the Argo
// floats that surfaced in the last 7 days, it opens each one's newest
// profile and keeps those with readings flagged good; the map gets one per
// 10-degree square.
// Usage: bun scripts/build-fleet.ts
import { writeFileSync } from "node:fs";
import { buildFleet, thinFleet } from "../src/calypso/ask/fleet.server";

const { checked, failed, floats } = await buildFleet();
console.log(`${checked} floats in this week's index, ${floats.length} with good readings, ${failed} files didn't load`);
// A bad day on the servers: keep yesterday's file.
if (floats.length < 1000 || failed > checked / 10) {
  console.error("Too few floats opened; not writing fleet.json.");
  process.exit(1);
}
const shown = thinFleet(floats, 10);
console.log(`${shown.length} on the map (one per 10-degree square)`);
const round = (v: number) => Math.round(v * 100) / 100;
writeFileSync(
  "public/data/fleet.json",
  JSON.stringify({
    generated_at: new Date().toISOString().slice(0, 16) + "Z",
    source: "Argo GDAC (data-argo.ifremer.fr), ar_index_this_week_prof.txt",
    floats: shown.map((f) => [f.wmo, round(f.lat), round(f.lon), f.time.slice(0, 10), f.file]),
  }) + "\n",
);
