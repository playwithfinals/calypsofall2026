// Fetches a float's latest profile from Argo's ERDDAP server (Ifremer) when
// someone asks about it, so answers use today's data, not only the weekly
// snapshot. One small request per float per hour. If the server is slow or
// has nothing newer, the bundled float is used as is.

const ERDDAP = "https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats.csv";
const LOOKBACK_DAYS = 12; // one or two 10-day cycles
const TIMEOUT_MS = 6000;
const HIT_TTL_MS = 60 * 60 * 1000;
const MISS_TTL_MS = 10 * 60 * 1000;

type Reading = { pressureDbar: number; temperatureC: number; salinityPsu: number };
type Fix = { lat: number; lon: number; time: string };
export type FloatData = {
  wmo: number;
  lat: number;
  lon: number;
  time: string;
  surfaceTempC: number;
  maxDepthDbar: number;
  depthProfile: Reading[];
  trajectory: Fix[];
};
export type LiveResult = { float: FloatData; live: boolean };

const cache = new Map<number, { at: number; float: FloatData | null }>();

// Columns requested from ERDDAP, in this order.
export const COLUMNS =
  "cycle_number,time,latitude,longitude,data_mode," +
  "pres,temp,psal,pres_qc,temp_qc,psal_qc," +
  "pres_adjusted,temp_adjusted,psal_adjusted,pres_adjusted_qc,temp_adjusted_qc,psal_adjusted_qc";

const GOOD_QC = new Set(["1", "2"]); // good, probably good

// Picks the values Argo recommends, like argopy's "standard" mode: adjusted
// values for corrected profiles (data mode A or D), raw values for
// real-time ones (R), and only readings flagged good or probably good.
function reading(cols: string[]): Reading | null {
  const [, , , , mode, p, t, s, pq, tq, sq, pa, ta, sa, paq, taq, saq] = cols;
  const useAdjusted = mode === "A" || mode === "D";
  const v = useAdjusted ? [pa, ta, sa, paq, taq, saq] : [p, t, s, pq, tq, sq];
  if (![v[3], v[4], v[5]].every((q) => GOOD_QC.has(q ?? ""))) return null;
  const r = { pressureDbar: Number(v[0]), temperatureC: Number(v[1]), salinityPsu: Number(v[2]) };
  return [r.pressureDbar, r.temperatureC, r.salinityPsu].every(
    (x) => v[0] !== "" && Number.isFinite(x),
  )
    ? r
    : null;
}

// Parses ERDDAP's CSV (header row, units row, then data) and keeps the
// newest cycle. Returns null if there's nothing usable.
export function parseLatestProfile(csv: string) {
  const rows = csv.trim().split("\n").slice(2);
  let best = -1;
  const byCycle = new Map<
    number,
    { time: string; lat: number; lon: number; readings: Reading[] }
  >();
  for (const line of rows) {
    const cols = line.split(",");
    const [cyc, time, lat, lon] = cols;
    const c = Number(cyc);
    const r = reading(cols);
    if (!Number.isFinite(c) || !time || !r) continue;
    if (!byCycle.has(c)) byCycle.set(c, { time, lat: Number(lat), lon: Number(lon), readings: [] });
    byCycle.get(c)!.readings.push(r);
    if (c > best) best = c;
  }
  const latest = byCycle.get(best);
  if (!latest || !latest.readings.length) return null;
  const fixes = [...byCycle.keys()]
    .sort((a, b) => a - b)
    .map((k) => {
      const p = byCycle.get(k)!;
      return { lat: p.lat, lon: p.lon, time: p.time };
    });
  const readings = latest.readings.sort((a, b) => a.pressureDbar - b.pressureDbar);
  return { time: latest.time, lat: latest.lat, lon: latest.lon, readings, fixes };
}

// The bundled float, updated with the newest profile if ERDDAP has one.
export function mergeLatest(
  bundled: FloatData,
  latest: ReturnType<typeof parseLatestProfile>,
): FloatData | null {
  if (!latest || Date.parse(latest.time) <= Date.parse(bundled.time)) return null;
  const known = new Set(bundled.trajectory.map((f) => f.time.slice(0, 16)));
  const newFixes = latest.fixes.filter(
    (f) => !known.has(f.time.slice(0, 16)) && Date.parse(f.time) > Date.parse(bundled.time),
  );
  return {
    ...bundled,
    time: latest.time,
    lat: latest.lat,
    lon: latest.lon,
    depthProfile: latest.readings,
    surfaceTempC: latest.readings[0]!.temperatureC,
    maxDepthDbar: latest.readings[latest.readings.length - 1]!.pressureDbar,
    trajectory: [...bundled.trajectory, ...newFixes].slice(-15),
  };
}

export async function getLatestFloat(
  bundled: FloatData,
  fetchImpl: typeof fetch = fetch,
): Promise<LiveResult> {
  const hit = cache.get(bundled.wmo);
  if (hit && Date.now() - hit.at < (hit.float ? HIT_TTL_MS : MISS_TTL_MS)) {
    return hit.float ? { float: hit.float, live: true } : { float: bundled, live: false };
  }
  let fresh: FloatData | null = null;
  try {
    const start = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000).toISOString().slice(0, 10);
    const query = `${COLUMNS}&platform_number="${Math.trunc(bundled.wmo)}"&time>=${start}T00:00:00Z`;
    const res = await fetchImpl(`${ERDDAP}?${encodeURI(query)}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) fresh = mergeLatest(bundled, parseLatestProfile(await res.text()));
  } catch {
    // slow or down: use the bundled data
  }
  cache.set(bundled.wmo, { at: Date.now(), float: fresh });
  return fresh ? { float: fresh, live: true } : { float: bundled, live: false };
}
