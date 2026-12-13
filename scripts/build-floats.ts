// Run by the daily data job: writes src/calypso/data/argo_sample.json, the
// 100 floats on the map.
//
//   1. Read the Argo GDAC's list of this week's profiles.
//   2. Open every float's newest file and keep the complete profiles.
//   3. Pick floats spread evenly over the ocean.
//   4. Get where each one drifted from Ifremer's ERDDAP.
//
// If anything is short, nothing is written and yesterday's file stays.
// Usage: bun scripts/build-floats.ts, then python pipeline/fingerprint.py --stamp
import { writeFileSync } from "node:fs";
import { fetchTracks, openFleet, spreadOut } from "../src/calypso/ask/fleet.server";

const COUNT = 100;
const SPARES = 25; // a few extra, in case a float has too short a track
const MIN_TRACK = 5;

const { checked, failed, floats } = await openFleet();
console.log(
  `${checked} floats surfaced this week: ${floats.length} complete profiles, ${failed} files didn't load`,
);
if (floats.length < 500 || failed > checked / 10) {
  console.error("Too few floats opened; nothing written.");
  process.exit(1);
}

const candidates = spreadOut(floats, COUNT + SPARES);
const tracks = new Map<number, (typeof floats)[number]["trajectory"]>();
for (let i = 0; i < candidates.length; i += 25) {
  const batch = candidates.slice(i, i + 25).map((f) => f.wmo);
  const found = await fetchTracks(batch).catch(() => fetchTracks(batch)); // one retry
  for (const [wmo, track] of found) tracks.set(wmo, track);
}

const chosen = candidates
  .filter((f) => (tracks.get(f.wmo)?.length ?? 0) >= MIN_TRACK)
  .slice(0, COUNT);
if (chosen.length < COUNT) {
  console.error(`Only ${chosen.length} floats have a drift track; nothing written.`);
  process.exit(1);
}

const round = (v: number, digits: number) => Number(v.toFixed(digits));
writeFileSync(
  "src/calypso/data/argo_sample.json",
  JSON.stringify({
    source: "live GDAC (https direct)",
    generated_at: new Date().toISOString().slice(0, 16) + "Z",
    floats: chosen.map((f) => {
      // ERDDAP can be a few hours behind the GDAC, so the newest position
      // is added if the track doesn't have it yet.
      const track = tracks.get(f.wmo)!;
      const here = { lat: f.lat, lon: f.lon, time: f.time };
      const behind = Date.parse(f.time) - Date.parse(track[track.length - 1]!.time) > 3_600_000;
      return {
        wmo: f.wmo,
        dac: f.dac,
        lat: round(f.lat, 3),
        lon: round(f.lon, 3),
        time: f.time,
        pressure_dbar: f.depthProfile.map((r) => round(r.pressureDbar, 1)),
        temperature_c: f.depthProfile.map((r) => round(r.temperatureC, 3)),
        salinity_psu: f.depthProfile.map((r) => round(r.salinityPsu, 3)),
        trajectory: (behind ? [...track, here] : track)
          .slice(-15)
          .map((p) => ({ lat: round(p.lat, 3), lon: round(p.lon, 3), time: p.time })),
      };
    }),
  }) + "\n",
);
console.log(`wrote ${chosen.length} floats`);
