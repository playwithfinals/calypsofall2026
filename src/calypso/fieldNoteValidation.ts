// Request validation for the live field-note endpoint, ported from the
// original Lambda handler. Real range checks, not just type checks:
// this endpoint is public, and `time` is interpolated into the model
// prompt, so junk or oversized input is rejected before any API call.

export type FieldNoteInput = {
  wmo: number | string;
  surfaceTempC: number;
  maxDepthDbar: number;
  time: string;
};

export const MAX_FIELD_NOTE_BODY_CHARS = 2000;

export function validateFieldNoteInput(body: unknown): FieldNoteInput | null {
  if (body == null || typeof body !== "object") return null;
  let size = 0;
  try {
    size = JSON.stringify(body).length;
  } catch {
    return null;
  }
  if (size > MAX_FIELD_NOTE_BODY_CHARS) return null;

  const { wmo, surfaceTempC, maxDepthDbar, time } = body as Record<string, unknown>;
  const valid =
    (typeof wmo === "number" || typeof wmo === "string") &&
    String(wmo).length <= 20 &&
    typeof surfaceTempC === "number" &&
    surfaceTempC >= -5 &&
    surfaceTempC <= 40 &&
    typeof maxDepthDbar === "number" &&
    maxDepthDbar >= 0 &&
    maxDepthDbar <= 6000 &&
    typeof time === "string" &&
    time.length <= 40 &&
    !Number.isNaN(Date.parse(time));

  if (!valid) return null;
  return { wmo, surfaceTempC, maxDepthDbar, time } as FieldNoteInput;
}
