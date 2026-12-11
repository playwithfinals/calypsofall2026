// The Argo fleet: every float that surfaced in the last 7 days, from the
// Argo GDAC's index of this week's profiles. The daily data job
// (scripts/build-fleet.ts) opens each float's newest profile file and
// keeps the ones with readings flagged good; tapping a float on the page
// opens its file again, live (readProfileFile).
import { parseArgoProfile } from "./argoServers.server";
import type { FloatData } from "./liveFloat.server";

const INDEX_URL = "https://data-argo.ifremer.fr/ar_index_this_week_prof.txt";
const FILE_SERVERS = [
  "https://data-argo.ifremer.fr/dac/", // the GDAC itself
  "https://argo-gdac-sandbox.s3.amazonaws.com/pub/dac/", // its copy on S3
];
const TTL_MS = 60 * 60 * 1000; // the index and each profile are kept an hour
const TIMEOUT_MS = 10_000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// `cycle` is the dive number, from the file name (R1902111_089.nc is
// float 1902111's dive 89).
export type FleetFloat = { wmo: number; lat: number; lon: number; time: string; dac: string; file: string; cycle: number };

// One line of the index: file,date,latitude,longitude,ocean,profiler_type,
// institution,date_update, e.g.
// aoml/1901514/profiles/R1901514_549.nc,20261207192320,1.627,44.637,I,846,AO,20261208194037
// Keeps each float's newest core profile (R or D files; not the B/S
// files of extra sensors, and not descending profiles, which end in "D").
// The index lists files *updated* this week, which includes old profiles
// that scientists re-checked, so with `since` (ms) floats whose newest
// profile is older than that are left out.
export function parseFleetIndex(text: string, since = -Infinity): FleetFloat[] {
  const latest = new Map<number, FleetFloat>();
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#") || line.startsWith("file,")) continue;
    const [file = "", date = "", lat = "", lon = ""] = line.split(",");
    const m = /^([a-z]+)\/(\d+)\/profiles\/[RD](\d+)_(\d+)\.nc$/.exec(file);
    if (!m || m[2] !== m[3] || !/^\d{14}$/.test(date)) continue;
    const la = Number(lat);
    const lo = Number(lon);
    if (!lat || !lon || !Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) continue;
    const time = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T${date.slice(8, 10)}:${date.slice(10, 12)}:${date.slice(12, 14)}Z`;
    const wmo = Number(m[2]);
    const prev = latest.get(wmo);
    if (!prev || time > prev.time) latest.set(wmo, { wmo, lat: la, lon: lo, time, dac: m[1]!, file, cycle: Number(m[4]) });
  }
  return [...latest.values()].filter((f) => Date.parse(f.time) >= since).sort((a, b) => a.wmo - b.wmo);
}

let fleet: { at: number; floats: FleetFloat[] } | null = null;

// The fleet, from the cache if it's less than an hour old. If the GDAC
// doesn't answer, the last good copy is used; with none, this throws.
export async function getFleetFloats(fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<{ at: number; floats: FleetFloat[] }> {
  if (fleet && now - fleet.at < TTL_MS) return fleet;
  try {
    const res = await fetchImpl(INDEX_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`GDAC index ${res.status}`);
    const floats = parseFleetIndex(await res.text(), now - WEEK_MS);
    if (floats.length < 100) throw new Error(`GDAC index has only ${floats.length} floats`);
    fleet = { at: now, floats };
  } catch (e) {
    if (!fleet) throw e;
  }
  return fleet;
}

const profiles = new Map<string, { at: number; float: FloatData | null }>();

// One float's profile file (e.g. "bodc/1902111/profiles/R1902111_089.nc"),
// from the GDAC, or its S3 copy if the GDAC fails. Null if it has no
// readings flagged good.
export async function readProfileFile(wmo: number, file: string, fetchImpl: typeof fetch = fetch): Promise<FloatData | null> {
  const hit = profiles.get(file);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.float;
  let lastError: unknown = null;
  for (const base of FILE_SERVERS) {
    try {
      const res = await fetchImpl(base + file, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`${res.status}`);
      const p = parseArgoProfile(await res.arrayBuffer());
      const float: FloatData | null = p
        ? {
            wmo,
            lat: p.lat,
            lon: p.lon,
            time: p.time,
            surfaceTempC: p.readings[0]!.temperatureC,
            maxDepthDbar: p.readings[p.readings.length - 1]!.pressureDbar,
            depthProfile: p.readings,
            trajectory: p.fixes,
            dac: file.split("/")[0]!,
          }
        : null;
      profiles.set(file, { at: Date.now(), float });
      if (profiles.size > 500) profiles.delete(profiles.keys().next().value!);
      return float;
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

// A float's newest profile, looked up in this week's index (for "Ask this
// float"). Null if the float isn't in the index.
export async function loadFleetFloat(wmo: number, fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<FloatData | null> {
  const f = (await getFleetFloats(fetchImpl, now)).floats.find((x) => x.wmo === wmo);
  return f ? readProfileFile(wmo, f.file, fetchImpl) : null;
}

// One float per `deg`-degree square of the map (the one that came up
// last), so the map shows the whole ocean without clutter.
export function thinFleet(floats: FleetFloat[], deg = 10): FleetFloat[] {
  const cells = new Map<string, FleetFloat>();
  for (const f of floats) {
    const key = `${Math.floor((f.lat + 90) / deg)}:${Math.floor((f.lon + 180) / deg)}`;
    const prev = cells.get(key);
    if (!prev || f.time > prev.time) cells.set(key, f);
  }
  return [...cells.values()].sort((a, b) => a.wmo - b.wmo);
}

// For the daily data job: opens every float's newest file (a few at a
// time) and keeps those with readings flagged good.
export async function buildFleet(fetchImpl: typeof fetch = fetch, now = Date.now(), workers = 12) {
  const all = (await getFleetFloats(fetchImpl, now)).floats;
  const good: FleetFloat[] = [];
  let next = 0;
  let failed = 0;
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (next < all.length) {
        const f = all[next++]!;
        try {
          if (await readProfileFile(f.wmo, f.file, fetchImpl)) good.push(f);
        } catch {
          failed++;
        }
      }
    }),
  );
  good.sort((a, b) => a.wmo - b.wmo);
  return { checked: all.length, failed, floats: good };
}
