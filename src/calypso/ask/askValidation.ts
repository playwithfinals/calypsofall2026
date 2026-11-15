// Pure, testable checks for the "ask about this float" request.
export type AskTurn = { role: "user" | "assistant"; text: string };
export type AskInput = { wmo: number; question: string; note: string; history: AskTurn[] };

export const MAX_QUESTION = 400;
export const MAX_NOTE = 1200;
export const MAX_TURNS = 6;

export function validateAskInput(data: unknown): AskInput | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const wmo = Number(d['wmo']);
  if (!Number.isInteger(wmo) || wmo <= 0) return null;
  const question = typeof d['question'] === "string" ? d['question'].trim() : "";
  if (!question || question.length > MAX_QUESTION) return null;
  const note = typeof d['note'] === "string" ? d['note'].slice(0, MAX_NOTE) : "";
  const rawHistory = Array.isArray(d['history']) ? d['history'] : [];
  const history: AskTurn[] = [];
  for (const t of rawHistory.slice(-MAX_TURNS)) {
    if (!t || typeof t !== "object") continue;
    const r = (t as AskTurn).role;
    const text = (t as AskTurn).text;
    if ((r === "user" || r === "assistant") && typeof text === "string" && text.trim()) {
      history.push({ role: r, text: text.slice(0, 1200) });
    }
  }
  return { wmo, question, note, history };
}

// Field-note voice rule: never an em dash.
export function stripEmDashes(text: string): string {
  return text.replace(/\s*\u2014\s*/g, ", ").replace(/\u2013/g, "-");
}
