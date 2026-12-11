// Every Argo float that surfaced in the last 7 days, live from the Argo
// GDAC's own index of this week's updated profiles (one ~270 kB file, refreshed by
// the GDAC several times a day). Clicking a float loads its newest profile
// file straight from the GDAC, read with our NetCDF reader.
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

const profiles = new Map<number, { at: number; float: FloatData | null }>();

// One float's newest profile, in the same shape as the bundled floats.
// Null if the float isn't in this week's index or its newest profile has
// no readings flagged good.
export async function loadFleetFloat(wmo: number, fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<FloatData | null> {
  const hit = profiles.get(wmo);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.float;
  const f = (await getFleetFloats(fetchImpl, now)).floats.find((x) => x.wmo === wmo);
  if (!f) return null;
  let lastError: unknown = null;
  for (const base of FILE_SERVERS) {
    try {
      const res = await fetchImpl(base + f.file, { signal: AbortSignal.timeout(TIMEOUT_MS) });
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
            dac: f.dac,
          }
        : null;
      profiles.set(wmo, { at: Date.now(), float });
      if (profiles.size > 500) profiles.delete(profiles.keys().next().value!);
      return float;
    } catch (e) {
      lastError = e; // try the S3 copy
    }
  }
  throw lastError;
}

// This week's robot records. A robot only holds a record if its newest
// profile can be opened (has readings flagged good); otherwise the next
// one in line gets it. Checking also caches the holders' profiles, so a
// tap opens them at once. Each record tries at most 4 robots.
export type FleetRecord = { value: string; label: string; wmo: number; lat: number; lon: number };
let records: { at: number; list: FleetRecord[] } | null = null;

export async function getFleetRecords(fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<FleetRecord[]> {
  const { at, floats } = await getFleetFloats(fetchImpl, now);
  if (records && records.at === at) return records.list;
  const firstDives = floats.filter((f) => f.cycle <= 1);
  const lat = (v: number) => `${Math.abs(v).toFixed(1)}\u00b0${v >= 0 ? "N" : "S"}`;
  const kinds: { order: (a: FleetFloat, b: FleetFloat) => number; value: (f: FleetFloat) => string; label: string }[] = [
    { order: (a, b) => b.cycle - a.cycle, value: (f) => `Dive ${f.cycle.toLocaleString("en-US")}`, label: "the most dives of any robot this week" },
    { order: (a, b) => b.lat - a.lat, value: (f) => lat(f.lat), label: "the farthest north a robot came up" },
    { order: (a, b) => a.lat - b.lat, value: (f) => lat(f.lat), label: "the farthest south a robot came up" },
  ];
  const holder = async (candidates: FleetFloat[]) => {
    for (const f of candidates.slice(0, 4)) {
      if (await loadFleetFloat(f.wmo, fetchImpl, now).catch(() => null)) return f;
    }
    return null;
  };
  const found = await Promise.all([
    ...kinds.map(async (k) => {
      const f = await holder([...floats].sort(k.order));
      return f && { value: k.value(f), label: k.label, wmo: f.wmo, lat: f.lat, lon: f.lon };
    }),
    (async () => {
      const f = await holder([...firstDives].sort((a, b) => b.time.localeCompare(a.time)));
      const n = firstDives.length;
      return f && { value: String(n), label: n === 1 ? "robot on its first dive" : "robots on their first dive", wmo: f.wmo, lat: f.lat, lon: f.lon };
    })(),
  ]);
  const list = found.filter((r): r is FleetRecord => r !== null);
  records = { at, list };
  return list;
}
