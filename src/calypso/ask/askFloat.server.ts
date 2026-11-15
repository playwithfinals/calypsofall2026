import { createOpenAI } from "@ai-sdk/openai";
import { streamText } from "ai";
import { createLovableAiGatewayRunIdFetch } from "./run-id.server";
import { loadArgoFloats } from "../data/index.js";
import { stripEmDashes, type AskInput } from "./askValidation";

const GATEWAY = "https://ai.gateway.lovable.dev/v1";
const MODEL = "openai/gpt-6-astra";

export type AskResult = { answer: string } | { error: string };

const INSTRUCTIONS = `You are the voice of calypso, a high schooler's research project mapping real Argo ocean floats. You sound like a curious teenager who really loves the ocean: friendly, plain words, a little playful, never corporate.

A visitor is asking about ONE float. You get its real recorded numbers and the short field note shown on the page. Explain what the observations mean physically (thermocline, mixed layer, water masses, salinity, depth, drift) in a way a curious non-scientist gets.

Hard rules:
- Use ONLY the numbers given. Never invent readings, dates, places, or causes you can't support. If the data can't answer the question, say so plainly and say what would be needed.
- Keep it under 120 words. No headings, no bullet lists unless asked.
- Never use em dashes.
- Write the project name as lowercase "calypso".
- If the question is unrelated to the ocean or this float, gently steer back.`;

type Float = {
  wmo: number;
  lat: number;
  lon: number;
  time: string;
  surfaceTempC: number;
  maxDepthDbar: number;
  depthProfile: { pressureDbar: number; temperatureC: number; salinityPsu: number }[];
  trajectory: { lat: number; lon: number; time: string }[];
};

function describeFloat(f: Float): string {
  const p = f.depthProfile;
  const step = Math.max(1, Math.ceil(p.length / 40));
  const sampled = p.filter((_: unknown, i: number) => i % step === 0 || i === p.length - 1);
  const rows = sampled
    .map((r: Float['depthProfile'][number]) => `${r.pressureDbar} dbar: ${r.temperatureC} C, ${r.salinityPsu} PSU`)
    .join("\n");
  const traj = f.trajectory;
  const first = traj[0];
  const last = traj[traj.length - 1];
  const drift = first && last
    ? `Drift track: ${traj.length} satellite fixes from ${first.time.slice(0, 10)} (${first.lat}, ${first.lon}) to ${last.time.slice(0, 10)} (${last.lat}, ${last.lon}).`
    : "No drift track in this dataset.";
  return `Float WMO ${f.wmo}
Position at this profile: lat ${f.lat}, lon ${f.lon}
Profile recorded: ${f.time.slice(0, 10)}
Surface temperature: ${f.surfaceTempC} C
Deepest pressure: ${f.maxDepthDbar} dbar (1 dbar is about 1 m)
${drift}
Profile (pressure, temperature, salinity), ${p.length} readings, sampled:
${rows}`;
}

function statusOf(err: unknown): number | undefined {
  const e = err as { statusCode?: number; status?: number; cause?: { statusCode?: number } };
  return e?.statusCode ?? e?.status ?? e?.cause?.statusCode;
}

export async function askAboutFloat(input: AskInput, apiKey: string | undefined, signal?: AbortSignal): Promise<AskResult> {
  if (!apiKey) return { error: "Asking questions isn't set up on this copy of the site yet." };
  const float = (loadArgoFloats() as Float[]).find((f: Float) => f.wmo === input.wmo);
  if (!float) return { error: "That float isn't in this dataset." };

  const runIdFetch = createLovableAiGatewayRunIdFetch();
  const provider = createOpenAI({
    baseURL: GATEWAY,
    apiKey,
    headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
    fetch: runIdFetch.fetch,
  });

  const context = `${describeFloat(float)}\n\nField note shown on the page: ${input.note || "(none yet)"}`;
  const messages = [
    { role: "user" as const, content: `Here is the float data.\n\n${context}` },
    { role: "assistant" as const, content: "Got it. Ask me anything about this float." },
    ...input.history.map((t) => ({ role: t.role, content: t.text })),
    { role: "user" as const, content: input.question },
  ];

  try {
    const result = streamText({
      model: provider.responses(MODEL),
      instructions: INSTRUCTIONS,
      messages,
      ...(signal ? { abortSignal: signal } : {}),
      maxRetries: 0,
      providerOptions: {
        openai: {
          store: false,
          forceReasoning: true,
          reasoningEffort: "low",
          reasoningSummary: "auto",
          include: ["reasoning.encrypted_content"],
        },
      },
    });
    const text = (await result.text).trim();
    if (!text) return { error: "No answer came back for that one. Try asking it a different way." };
    return { answer: stripEmDashes(text) };
  } catch (err) {
    const status = statusOf(err);
    console.error("askAboutFloat failed", status, err);
    if (status === 429) return { error: "Too many questions at once. Give it a minute and try again." };
    if (status === 402) return { error: "The site has run out of AI credits for now." };
    if (status === 403) return { error: "The AI isn't available for this site right now." };
    return { error: "Something went wrong answering that. Try again in a bit." };
  }
}
