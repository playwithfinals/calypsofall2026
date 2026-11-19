import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { needsReview, validateAskInput } from "./askValidation";
import { askAboutFloat } from "./askFloat.server";
import { allowRequest, clientKey } from "./rateLimit.server";

// Visitor question about one float. The server looks the float up in
// the bundled dataset itself, so the model only ever sees real numbers.
// Every answered question is saved to the community log; only this
// server path can write there, so a saved answer always came from a real
// model call on real readings. Answers that look like links, contact
// details, jailbreak attempts or abuse are saved hidden (is_public =
// false) and only show up publicly once approved.
export const requestFloatAnswer = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => {
    const valid = validateAskInput(data);
    if (!valid) throw new Error("invalid question");
    return valid;
  })
  .handler(async ({ data }) => {
    const request = getRequest();
    // 8 questions a minute per visitor, 120 a minute for the whole site.
    if (!allowRequest(`ask:${clientKey(request)}`, 8, 60_000) || !allowRequest("ask:all", 120, 60_000)) {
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
      const { error } = await supabaseAdmin.from("community_questions").insert({
        wmo: String(data.wmo),
        question,
        answer,
        is_public: isPublic,
      });
      saved = !error && isPublic;
    } catch {
      saved = false;
    }
    return { ...res, saved };
  });
