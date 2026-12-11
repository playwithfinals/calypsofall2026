import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { readProfileFile } from "./ask/fleet.server";
import { allowRequest, clientKey } from "./ask/rateLimit.server";

// A float and its newest profile file, as listed in the daily fleet file,
// e.g. { wmo: 1902111, file: "bodc/1902111/profiles/R1902111_089.nc" }.
export function validateFleetPick(data: unknown): { wmo: number; file: string } {
  const d = (data ?? {}) as { wmo?: unknown; file?: unknown };
  const wmo = Number(d.wmo);
  const m = /^[a-z]+\/(\d+)\/profiles\/[RD](\d+)_\d+\.nc$/.exec(String(d.file ?? ""));
  if (!Number.isInteger(wmo) || !m || Number(m[1]) !== wmo || m[2] !== m[1]) throw new Error("invalid float");
  return { wmo, file: m[0] };
}

// Opens one float's newest profile, read live from the Argo GDAC.
export const getFleetFloat = createServerFn({ method: "POST" })
  .inputValidator(validateFleetPick)
  .handler(async ({ data: { wmo, file } }) => {
    if (!allowRequest(`fleet:${clientKey(getRequest())}`, 30, 60_000)) {
      return { error: "That's a lot of floats at once. Give it a minute." };
    }
    try {
      const float = await readProfileFile(wmo, file);
      return float ? { float } : { error: `Float ${wmo}'s newest profile has no readings flagged good.` };
    } catch {
      return { error: `Couldn't reach the Argo servers for float ${wmo}. Try again in a moment.` };
    }
  });
