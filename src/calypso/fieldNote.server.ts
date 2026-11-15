import type { FieldNoteInput } from "./fieldNoteValidation";

// Server-only: asks Claude for one field-journal paragraph from a
// float's real numbers. Ported from the original AWS Lambda. The API
// key is read on the server only and never reaches the browser.

export const FIELD_NOTE_MODEL = "claude-haiku-4-5-20251001";

export const FIELD_NOTE_SYSTEM_PROMPT =
  "You write short field-journal entries for an interactive ocean data " +
  "map called calypso, aimed at a curious high-schooler. Voice: a " +
  "marine researcher's logbook, plain language, genuinely interesting, " +
  "never robotic or corporate, never more than 3 sentences. Never use " +
  "em dashes; use commas or periods instead. Always work in the exact " +
  "numbers given to you. Never invent data you were not given.";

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
    `Float ${input.wmo}. Surface temperature: ${input.surfaceTempC}\u00b0C. ` +
    `Max recorded depth: ${input.maxDepthDbar} dbar. Last recorded: ${input.time}.`;

  let res: Response;
  try {
    res = await fetchImpl("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: FIELD_NOTE_MODEL,
        max_tokens: 200,
        system: FIELD_NOTE_SYSTEM_PROMPT,
        messages: [{ role: "user", content: userPrompt }],
      }),
    });
  } catch (e) {
    // Logged server-side only; never echoed to the public client.
    console.error("Could not reach Anthropic API:", e);
    return { note: null, reason: "unreachable" };
  }

  if (!res.ok) {
    console.error("Anthropic API returned an error:", res.status, await res.text().catch(() => ""));
    return { note: null, reason: "upstream_error" };
  }

  const data = (await res.json().catch(() => null)) as {
    content?: Array<{ type: string; text?: string }>;
  } | null;
  const note = data?.content?.find((b) => b.type === "text")?.text?.trim();
  if (!note) return { note: null, reason: "empty" };
  return { note, reason: null };
}
