import { createServerFn } from "@tanstack/react-start";

// Is Argo's ERDDAP server (used for live answers) reachable? Checks its
// tiny version page and keeps the result for 5 minutes, so the status dot
// under the map costs almost nothing however many people visit.
const PING = "https://erddap.ifremer.fr/erddap/version";
const TTL_MS = 5 * 60 * 1000;
let last: { ok: boolean; ms: number | null; checkedAt: string } | null = null;

export const checkArgoServer = createServerFn({ method: "GET" }).handler(async () => {
  if (last && Date.now() - Date.parse(last.checkedAt) < TTL_MS) return last;
  const t = Date.now();
  let ok = false;
  try {
    const res = await fetch(PING, { signal: AbortSignal.timeout(4000) });
    ok = res.ok;
  } catch {
    ok = false;
  }
  last = { ok, ms: ok ? Date.now() - t : null, checkedAt: new Date().toISOString() };
  return last;
});
