import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { validateAskInput } from "./askValidation";
import { askAboutFloat } from "./askFloat.server";

// Visitor question about one float. The server looks the float up in
// the bundled dataset itself, so the model only ever sees real numbers.
export const requestFloatAnswer = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => {
    const valid = validateAskInput(data);
    if (!valid) throw new Error("invalid question");
    return valid;
  })
  .handler(async ({ data }) =>
    askAboutFloat(data, process.env["LOVABLE_API_KEY"], getRequest()?.signal),
  );
