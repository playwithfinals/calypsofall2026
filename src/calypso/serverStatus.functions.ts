import { createServerFn } from "@tanstack/react-start";
import { PING_URLS, SERVER_IDS, SERVER_NAMES, type ServerId } from "./ask/argoServers.server";

// Which Argo servers are reachable right now, and how fast. Each check is
// one tiny request; results are kept for 5 minutes, so the status panel
// costs almost nothing however many people visit.
const TTL_MS = 5 * 60 * 1000;
export type ServerState = { id: ServerId; name: string; ok: boolean; ms: number | null };
let last: { at: number; servers: ServerState[] } | null = null;

async function ping(id: ServerId): Promise<ServerState> {
  const t = Date.now();
  try {
    const res = await fetch(PING_URLS[id], { signal: AbortSignal.timeout(4000) });
    await res.body?.cancel();
    return { id, name: SERVER_NAMES[id], ok: res.ok, ms: res.ok ? Date.now() - t : null };
  } catch {
    return { id, name: SERVER_NAMES[id], ok: false, ms: null };
  }
}

export const checkArgoServers = createServerFn({ method: "GET" }).handler(async () => {
  if (!last || Date.now() - last.at > TTL_MS) {
    last = { at: Date.now(), servers: await Promise.all(SERVER_IDS.map(ping)) };
  }
  return { checkedAt: new Date(last.at).toISOString(), servers: last.servers };
});
