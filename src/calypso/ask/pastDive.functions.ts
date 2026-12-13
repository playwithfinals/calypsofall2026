import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { readPastDive } from "./fleet.server";
import { allowRequest, clientKey } from "./rateLimit.server";

// One float on the time machine's map: e.g. { wmo: 1900022, cycle: 31, dac: "aoml" }.
export function validateDive(data: unknown): { wmo: number; cycle: number; dac: string } {
  const d = (data ?? {}) as { wmo?: unknown; cycle?: unknown; dac?: unknown };
  const { wmo, cycle, dac } = d;
  const whole = (n: unknown, max: number): n is number =>
    Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;
  if (
    !whole(wmo, 9_999_999) ||
    !whole(cycle, 9999) ||
    typeof dac !== "string" ||
    !/^[a-z]{2,12}$/.test(dac)
  )
    throw new Error("invalid dive");
  return { wmo, cycle, dac };
}

// Reads a past dive from the Argo archive. Null if it can't be read.
export const getPastDive = createServerFn({ method: "POST" })
  .inputValidator(validateDive)
  .handler(async ({ data }) => {
    if (!allowRequest(`past:${clientKey(getRequest())}`, 40, 60_000)) return null;
    return readPastDive(data.wmo, data.cycle, data.dac).catch(() => null);
  });
