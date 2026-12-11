import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { loadArgoFloats } from "./data/index.js";
import { getLatestFloat, type FloatData, type Source } from "./ask/liveFloat.server";
import { ASK_SOURCES } from "./ask/askValidation";
import { erddapFloatsWithNewer } from "./ask/argoServers.server";
import { allowRequest, clientKey } from "./ask/rateLimit.server";

// The "Update" button by the map: asks the chosen Argo server for every
// float's latest profile and returns the ones newer than the bundled
// snapshot. Each float is cached an hour per server (liveFloat.server.ts),
// so repeated clicks and many visitors cost the Argo servers almost nothing.

const CONCURRENCY = 8; // floats fetched at once: quick, still gentle on the servers
const DEADLINE_MS = 20_000; // a whole update never takes longer than this
// Hosting on Cloudflare Workers can cap outside requests per visit at 50.
// A normal update makes about 20; past this budget the remaining floats
// are counted as not reached instead of the whole update failing.
const MAX_REQUESTS = 45;

// "Which floats have anything new" is kept 5 minutes, so a busy hour costs
// ERDDAP a dozen tiny queries.
const INDEX_TTL_MS = 5 * 60 * 1000;
let indexCache: { key: string; at: number; newer: Set<number> } | null = null;

async function floatsWithNewer(floats: FloatData[], fetchImpl: typeof fetch) {
  const key = floats.map((f) => `${f.wmo}@${f.time}`).join(",");
  if (indexCache && indexCache.key === key && Date.now() - indexCache.at < INDEX_TTL_MS) {
    return indexCache.newer;
  }
  const newer = await erddapFloatsWithNewer(floats, fetchImpl);
  indexCache = { key, at: Date.now(), newer };
  return newer;
}

export function clearIndexCache() {
  indexCache = null;
}

// Adds an overall deadline and the request budget to one update.
function withLimits(fetchImpl: typeof fetch, deadline: AbortSignal, budget: number): typeof fetch {
  let used = 0;
  return ((input: RequestInfo | URL, init?: RequestInit) => {
    if (++used > budget) return Promise.reject(new Error("request budget used up"));
    const signal =
      init?.signal && typeof AbortSignal.any === "function"
        ? AbortSignal.any([init.signal, deadline])
        : (init?.signal ?? deadline);
    return fetchImpl(input, { ...init, signal });
  }) as typeof fetch;
}

export type LiveFloat = {
  wmo: number;
  server: string;
  time: string;
  lat: number;
  lon: number;
  // Readings as parallel arrays (pressure dbar, temperature °C, salinity psu),
  // which is about a third the size of an array of objects.
  p: number[];
  t: number[];
  s: number[];
  trajectory: { lat: number; lon: number; time: string }[];
};

export function validateSource(data: unknown): Source {
  const s = (data as { source?: unknown } | null)?.source;
  return (ASK_SOURCES as readonly unknown[]).includes(s) ? (s as Source) : "auto";
}

export async function refreshAll(
  floats: FloatData[],
  source: Source,
  fetchImpl: typeof fetch = fetch,
  deadlineMs = DEADLINE_MS,
  budget = MAX_REQUESTS,
): Promise<{ checked: number; unreachable: number; updated: LiveFloat[] }> {
  const timed = withLimits(fetchImpl, AbortSignal.timeout(deadlineMs), budget);
  const updated: LiveFloat[] = [];
  let unreachable = 0;
  if (source === "snapshot") return { checked: floats.length, unreachable, updated };

  // ERDDAP first says which floats have anything new, so only those are
  // fetched (usually a handful). If it can't, "auto" checks every float on
  // the GDAC file server instead.
  let targets = floats;
  let perFloatSource: Source = source;
  if (source === "auto" || source === "erddap") {
    try {
      const newer = await floatsWithNewer(floats, timed);
      targets = floats.filter((f) => newer.has(f.wmo));
    } catch {
      if (source === "erddap")
        return { checked: floats.length, unreachable: floats.length, updated };
      perFloatSource = "gdac";
    }
  }

  let next = 0;
  async function worker() {
    while (next < targets.length) {
      const bundled = targets[next++]!;
      const { float, live, server, answered } = await getLatestFloat(
        bundled,
        perFloatSource,
        timed,
      );
      if (!answered) unreachable++;
      if (!live || !server) continue;
      updated.push({
        wmo: float.wmo,
        server,
        time: float.time,
        lat: float.lat,
        lon: float.lon,
        p: float.depthProfile.map((r) => r.pressureDbar),
        t: float.depthProfile.map((r) => r.temperatureC),
        s: float.depthProfile.map((r) => r.salinityPsu),
        trajectory: float.trajectory,
      });
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, worker));
  updated.sort((a, b) => a.wmo - b.wmo);
  return { checked: floats.length, unreachable, updated };
}

export const refreshFloats = createServerFn({ method: "POST" })
  .inputValidator(validateSource)
  .handler(async ({ data: source }) => {
    const request = getRequest();
    // Cached per float, so this only guards against scripts.
    if (!allowRequest(`live:${clientKey(request)}`, 12, 60_000)) {
      return { error: "Too many updates at once. Give it a minute." };
    }
    const result = await refreshAll(loadArgoFloats() as FloatData[], source);
    return { source, checkedAt: new Date().toISOString(), ...result };
  });
