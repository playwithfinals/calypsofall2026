import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { needsReview, validateAskInput } from "./askValidation";
import { askAboutFloat } from "./askFloat.server";
import { allowRequest, clientKey } from "./rateLimit.server";

// A visitor's question about one float. The server looks the float up in
// the bundled data, so the model only sees real numbers. Answers are
// saved to community_questions (private; only this server code writes
// there). Ones that look like links, contact details, jailbreaks or abuse
// are saved with is_public = false so they're set aside for review. Each
// row also keeps the visit's tag and the visitor's name, if they gave one.
export const requestFloatAnswer = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => {
    const valid = validateAskInput(data);
    if (!valid) throw new Error("invalid question");
    return valid;
  })
  .handler(async ({ data }) => {
    const request = getRequest();
    // 8 questions a minute per visitor, 120 a minute for the whole site.
    if (
      !allowRequest(`ask:${clientKey(request)}`, 8, 60_000) ||
      !allowRequest("ask:all", 120, 60_000)
    ) {
      return { error: "That's a lot of questions at once. Give it a minute and try again." };
    }
    const res = await askAboutFloat(data, process.env["LOVABLE_API_KEY"], request?.signal);
    if (!("answer" in res)) return res;
    let saved = false;
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const question = data.question.trim().slice(0, 400);
      const answer = res.answer.slice(0, 2000);
      const isPublic = !needsReview(question, answer);
      const row = { wmo: String(data.wmo), question, answer, is_public: isPublic };
      const who = { session_tag: data.session ?? null, display_name: data.name ?? null };
      // session_tag and display_name are newer columns; if the table doesn't
      // have them yet, save the question without them.
      let { error } = await supabaseAdmin
        .from("community_questions")
        .insert({ ...row, ...who } as typeof row);
      if (error) ({ error } = await supabaseAdmin.from("community_questions").insert(row));
      saved = !error && isPublic;
    } catch {
      saved = false;
    }
    return { ...res, saved };
  });
