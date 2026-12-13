import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { allowRequest, clientKey } from "./rateLimit.server";
import { readWholeLife } from "./wholeLife.server";

export function validateFloat(data: unknown): { wmo: number; dac: string } {
  const { wmo, dac } = (data ?? {}) as { wmo?: unknown; dac?: unknown };
  if (
    !Number.isInteger(wmo) ||
    (wmo as number) < 1 ||
    (wmo as number) > 9_999_999 ||
    typeof dac !== "string" ||
    !/^[a-z]{2,12}$/.test(dac)
  )
    throw new Error("invalid float");
  return { wmo: wmo as number, dac };
}

// Every dive of one float, from the Argo archive. Null if it can't be read.
export const getWholeLife = createServerFn({ method: "POST" })
  .inputValidator(validateFloat)
  .handler(async ({ data }) => {
    if (!allowRequest(`life:${clientKey(getRequest())}`, 30, 60_000)) return null;
    return readWholeLife(data.wmo, data.dac).catch(() => null);
  });
