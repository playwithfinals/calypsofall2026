import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { validateAskInput } from "./askValidation";
import { askAboutFloat } from "./askFloat.server";

// Visitor question about one float. The server looks the float up in
// the bundled dataset itself, so the model only ever sees real numbers.
// Every answered question is saved to the public community log; only
// this server path can write there, so a saved answer always came from
// a real model call on real readings.
export const requestFloatAnswer = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => {
    const valid = validateAskInput(data);
    if (!valid) throw new Error("invalid question");
    return valid;
  })
  .handler(async ({ data }) => {
    const res = await askAboutFloat(data, process.env["LOVABLE_API_KEY"], getRequest()?.signal);
    if (!("answer" in res)) return res;
    let saved = false;
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin.from("community_questions").insert({
        wmo: String(data.wmo),
        question: data.question.trim().slice(0, 400),
        answer: res.answer.slice(0, 2000),
      });
      saved = !error;
    } catch {
      saved = false;
    }
    return { ...res, saved };
  });
