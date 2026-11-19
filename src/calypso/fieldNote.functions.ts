import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { validateFieldNoteInput } from "./fieldNoteValidation";
import { generateLiveFieldNote } from "./fieldNote.server";
import { allowRequest, clientKey } from "./ask/rateLimit.server";

// Live field note for one float. Without an ANTHROPIC_API_KEY secret it
// returns { note: null, reason: "not_configured" } and the browser falls
// back to the local rule-based note, exactly like the original app.
export const requestFieldNote = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => {
    const valid = validateFieldNoteInput(data);
    if (!valid) throw new Error("missing, malformed, or out-of-range float data");
    return valid;
  })
  .handler(async ({ data }) => {
    // 30 notes a minute per visitor, 300 for the whole site. Over the
    // limit the browser simply falls back to the local rule-based note.
    if (!allowRequest(`note:${clientKey(getRequest())}`, 30, 60_000) || !allowRequest("note:all", 300, 60_000)) {
      return { note: null, reason: "rate_limited" as const };
    }
    return generateLiveFieldNote(data, process.env["ANTHROPIC_API_KEY"]);
  });
