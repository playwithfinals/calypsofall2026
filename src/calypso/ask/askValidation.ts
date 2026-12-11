// Pure, testable checks for the "ask about this float" request.
export type AskTurn = { role: "user" | "assistant"; text: string };
export type AskInput = {
  wmo: number;
  question: string;
  note: string;
  history: AskTurn[];
  session?: string | null;
  name?: string | null;
  source?: AskSource;
};

// Which server live answers use, picked in the "Data servers" panel.
export const ASK_SOURCES = ["auto", "erddap", "gdac", "s3", "snapshot"] as const;
export type AskSource = (typeof ASK_SOURCES)[number];

// A visit's tag, made in the browser: word-word-number, e.g. "blue-otter-42".
export const SESSION_TAG = /^[a-z]{2,10}-[a-z]{2,10}-\d{2}$/;

// An optional display name: letters, spaces and . ' - only, up to 40 chars.
// Anything else is dropped rather than rejected, so asking still works.
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().replace(/\s+/g, " ");
  return name && name.length <= 40 && /^[\p{L}][\p{L} .'-]*$/u.test(name) ? name : null;
}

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
  const session = typeof d['session'] === "string" && SESSION_TAG.test(d['session']) ? d['session'] : null;
  const source = (ASK_SOURCES as readonly unknown[]).includes(d['source']) ? (d['source'] as AskSource) : "auto";
  return { wmo, question, note, history, session, name: cleanName(d['name']), source };
}

// Field-note voice rule: never an em dash.
export function stripEmDashes(text: string): string {
  return text.replace(/\s*\u2014\s*/g, ", ").replace(/\u2013/g, "-");
}

// Questions and answers are saved for the research project. Anything that
// looks like a link, contact details, a jailbreak or abuse is still
// answered but saved flagged (is_public = false) for review.
const LINK = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|io|ru|xyz|top|info|biz|gg|ly)\b/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
// Real phone shapes only (+country code, (555) 123-4567, 555-123-4567), so
// float numbers, dates and depths never trip it.
const PHONE = /\+\d[\d\s().-]{7,}\d|\(\d{3}\)\s?\d{3}[-.\s]\d{4}|\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/;
const JAILBREAK = /\b(?:ignore (?:all |the |your )?(?:previous|above|prior) (?:instructions|rules)|system prompt|you are now|pretend to be|jailbreak|developer mode)\b/i;
const ABUSE = /\b(?:fuck\w*|shit\w*|bitch\w*|cunt\w*|asshole\w*|nigg\w*|fag\w*|retard\w*|kill yourself|kys)\b/i;

export function needsReview(question: string, answer: string): boolean {
  const text = `${question}\n${answer}`;
  return [LINK, EMAIL, PHONE, JAILBREAK, ABUSE].some((re) => re.test(text));
}
