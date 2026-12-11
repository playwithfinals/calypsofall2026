import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { getFleetFloats, getFleetRecords, loadFleetFloat } from "./ask/fleet.server";
import { allowRequest, clientKey } from "./ask/rateLimit.server";

// Every float that surfaced in the last 7 days, for the map: [wmo, lat,
// lon, "YYYY-MM-DD"] each, about 100 kB for ~3,000 floats.
export const getFleet = createServerFn({ method: "GET" }).handler(async () => {
  const { at, floats } = await getFleetFloats();
  return {
    asOf: new Date(at).toISOString(),
    floats: floats.map((f) => [f.wmo, Math.round(f.lat * 100) / 100, Math.round(f.lon * 100) / 100, f.time.slice(0, 10)] as const),
  };
});

// This week's robot records (most dives, farthest north and south, first
// dives), each held by a robot whose newest profile opens.
export const getRecords = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return { records: await getFleetRecords() };
  } catch {
    return { records: [] };
  }
});

export function validateWmo(data: unknown): number {
  const wmo = Number((data as { wmo?: unknown } | null)?.wmo);
  if (!Number.isInteger(wmo) || wmo < 1000 || wmo > 99_999_999) throw new Error("invalid float number");
  return wmo;
}

// One float's newest profile, read from its file on the GDAC.
export const getFleetFloat = createServerFn({ method: "POST" })
  .inputValidator(validateWmo)
  .handler(async ({ data: wmo }) => {
    if (!allowRequest(`fleet:${clientKey(getRequest())}`, 30, 60_000)) {
      return { error: "That's a lot of floats at once. Give it a minute." };
    }
    try {
      const float = await loadFleetFloat(wmo);
      return float ? { float } : { error: `Float ${wmo}'s newest profile has no readings flagged good yet.` };
    } catch {
      return { error: `Couldn't reach the Argo servers for float ${wmo}. Try again in a moment.` };
    }
  });
