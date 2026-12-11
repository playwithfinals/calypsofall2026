// Gets a float's latest profile from a live Argo server when someone asks
// about it, so answers use today's data, not only the weekly snapshot.
// The visitor picks the server in the "Data servers" panel; "auto" tries
// ERDDAP, then the GDAC, then the S3 mirror. Results are cached an hour per
// float and server. If no server has anything newer, the bundled float is
// used as is.
import {
  fetchLatest,
  SERVER_IDS,
  SERVER_NAMES,
  type LatestProfile,
  type ServerId,
} from "./argoServers.server";

export { parseErddapCsv as parseLatestProfile } from "./argoServers.server";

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
  dac?: string | null;
};
export type Source = ServerId | "auto" | "snapshot";
export type LiveResult = { float: FloatData; live: boolean; server: string | null };

const cache = new Map<string, { at: number; float: FloatData | null; server: ServerId | null }>();

// The bundled float, updated with the newest profile if the server has one.
export function mergeLatest(bundled: FloatData, latest: LatestProfile | null): FloatData | null {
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
  source: Source = "auto",
  fetchImpl: typeof fetch = fetch,
): Promise<LiveResult> {
  if (source === "snapshot") return { float: bundled, live: false, server: null };
  const key = `${bundled.wmo}:${source}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < (hit.float ? HIT_TTL_MS : MISS_TTL_MS)) {
    return hit.float && hit.server
      ? { float: hit.float, live: true, server: SERVER_NAMES[hit.server] }
      : { float: bundled, live: false, server: null };
  }
  let fresh: FloatData | null = null;
  let used: ServerId | null = null;
  for (const server of source === "auto" ? SERVER_IDS : [source]) {
    try {
      fresh = mergeLatest(
        bundled,
        await fetchLatest(server, bundled.wmo, bundled.dac ?? null, fetchImpl),
      );
    } catch {
      fresh = null; // slow or down: try the next one
    }
    if (fresh) {
      used = server;
      break;
    }
  }
  cache.set(key, { at: Date.now(), float: fresh, server: used });
  return fresh && used
    ? { float: fresh, live: true, server: SERVER_NAMES[used] }
    : { float: bundled, live: false, server: null };
}
