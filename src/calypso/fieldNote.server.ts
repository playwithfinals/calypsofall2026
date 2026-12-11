import type { FieldNoteInput } from "./fieldNoteValidation";
import { LOVABLE_AI_GATEWAY, LOVABLE_AI_MODEL } from "./lovableAi.server";

// Server only: asks Lovable AI for a short note from a float's numbers.
// The key never reaches the browser.

export const FIELD_NOTE_MODEL = LOVABLE_AI_MODEL;

export const FIELD_NOTE_SYSTEM_PROMPT =
  "You write a short note about one Argo ocean float for calypso, an " +
  "ocean data map for high-school readers. At most 3 plain, direct " +
  "sentences, like a researcher's logbook entry. Use the exact numbers " +
  "given and never invent data. No em dashes, no exclamation marks, no " +
  "hype words (fascinating, incredible, amazing, journey, dive into).";

const MAX_NOTE_CHARS = 600;

export type FieldNoteResult =
  | { note: string; reason: null }
  | { note: null; reason: "not_configured" | "unreachable" | "upstream_error" | "empty" };

export async function generateLiveFieldNote(
  input: FieldNoteInput,
  apiKey: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<FieldNoteResult> {
  if (!apiKey) return { note: null, reason: "not_configured" };

  const userPrompt =
    `Float ${input.wmo}. Surface temperature: ${input.surfaceTempC}°C. ` +
    `Max recorded depth: ${input.maxDepthDbar} dbar. Last recorded: ${input.time}.`;

  let res: Response;
  try {
    res = await fetchImpl(`${LOVABLE_AI_GATEWAY}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: FIELD_NOTE_MODEL,
        messages: [
          { role: "system", content: FIELD_NOTE_SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
      }),
    });
  } catch (e) {
    // Logged on the server only, not sent to the browser.
    console.error("Could not reach Lovable AI:", e);
    return { note: null, reason: "unreachable" };
  }

  if (!res.ok) {
    console.error("Lovable AI returned an error:", res.status, await res.text().catch(() => ""));
    return { note: null, reason: "upstream_error" };
  }

  const data = (await res.json().catch(() => null)) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  } | null;
  const note = data?.choices?.[0]?.message?.content
    ?.trim()
    .replace(/\s*—\s*/g, ", ")
    .slice(0, MAX_NOTE_CHARS);
  if (!note) return { note: null, reason: "empty" };
  return { note, reason: null };
}
