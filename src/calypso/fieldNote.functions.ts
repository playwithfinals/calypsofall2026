import { createServerFn } from "@tanstack/react-start";
import { validateFieldNoteInput } from "./fieldNoteValidation";
import { generateLiveFieldNote } from "./fieldNote.server";

// Live field note for one float. Without an ANTHROPIC_API_KEY secret it
// returns { note: null, reason: "not_configured" } and the browser falls
// back to the local rule-based note, exactly like the original app.
export const requestFieldNote = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => {
    const valid = validateFieldNoteInput(data);
    if (!valid) throw new Error("missing, malformed, or out-of-range float data");
    return valid;
  })
  .handler(async ({ data }) => generateLiveFieldNote(data, process.env["ANTHROPIC_API_KEY"]));
