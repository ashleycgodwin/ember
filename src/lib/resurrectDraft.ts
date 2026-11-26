import "server-only";
import type { CardFacts, Draft, Tone } from "@/types/resurrect";
import {
  SUBJECT_LIMIT,
  WORD_LIMIT,
  countWords,
  greetingFor,
} from "@/lib/resurrectTemplate";

/**
 * Safety check for model output (Requirement 8) and the fixed Example_Drafts
 * used in Demo_Mode (Requirement 11). Pure: no clock, storage or network.
 */

/**
 * Why a draft was rejected. These are fixed labels, safe to log: they never
 * contain the draft text or any card fact.
 */
export type RejectReason =
  | "not_object"
  | "bad_subject"
  | "bad_body"
  | "subject_too_long"
  | "subject_multiline"
  | "body_too_long"
  | "forbidden_character"
  | "web_address"
  | "unknown_email";

export type SuggestionResult =
  | { ok: true; draft: Draft }
  | { ok: false; reason: RejectReason };

const FORBIDDEN_CHARS = /[<>[\]{}]/;
const WEB_ADDRESS = /https?:\/\/|www\./i;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;

function factsText(facts: CardFacts): string {
  return Object.values(facts)
    .filter((v): v is string => typeof v === "string")
    .join("\n")
    .toLowerCase();
}

function hasUnknownEmail(text: string, knownFacts: string): boolean {
  const found = text.match(EMAIL);
  if (!found) return false;
  return found.some((address) => !knownFacts.includes(address.toLowerCase()));
}

/** Steps 1 to 7 of the design. Never shortens or rewrites text. */
export function suggestionCheck(raw: unknown, facts: CardFacts): SuggestionResult {
  // 1. Object only; keep just subject and body.
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, reason: "not_object" };
  }
  const { subject: rawSubject, body: rawBody } = raw as Record<string, unknown>;
  if (typeof rawSubject !== "string") return { ok: false, reason: "bad_subject" };
  if (typeof rawBody !== "string") return { ok: false, reason: "bad_body" };

  // 2. Trim.
  const subject = rawSubject.trim();
  const body = rawBody.trim();

  // 3. Subject: non-empty, one line, 60 characters or fewer.
  if (subject.length === 0) return { ok: false, reason: "bad_subject" };
  if (/[\r\n]/.test(subject)) return { ok: false, reason: "subject_multiline" };
  if (subject.length > SUBJECT_LIMIT) return { ok: false, reason: "subject_too_long" };

  // 4. Body: non-empty, 119 words or fewer.
  if (body.length === 0) return { ok: false, reason: "bad_body" };
  if (countWords(body) > WORD_LIMIT) return { ok: false, reason: "body_too_long" };

  // 5. No angle brackets, square brackets or braces.
  if (FORBIDDEN_CHARS.test(subject) || FORBIDDEN_CHARS.test(body)) {
    return { ok: false, reason: "forbidden_character" };
  }

  // 6. No web addresses; no email address that is not already in the Card_Facts.
  if (WEB_ADDRESS.test(subject) || WEB_ADDRESS.test(body)) {
    return { ok: false, reason: "web_address" };
  }
  const known = factsText(facts);
  if (hasUnknownEmail(subject, known) || hasUnknownEmail(body, known)) {
    return { ok: false, reason: "unknown_email" };
  }

  // 7. Valid: return the trimmed text unchanged.
  return { ok: true, draft: { subject, body } };
}

// ---------- Example_Drafts (Demo_Mode) ----------

function example(subject: string, name: string, lines: string[]): Draft {
  return {
    subject,
    body: `${greetingFor(name)}\n\n${lines.join(" ")}\n\nWishing you all the best.`,
  };
}

/**
 * One fixed draft per tone. Only the greeting uses the contact's name; the
 * rest is generic wording with no card facts, dates or counts.
 */
export const EXAMPLE_DRAFTS: Record<Tone, (name: string) => Draft> = {
  quick_check_in: (name) =>
    example("Checking in", name, [
      "I was thinking of you today and wanted to say hello.",
      "I hope your work is going well and that the days are treating you kindly.",
      "I would love to hear what you are exploring these days, whenever you have a moment.",
    ]),
  congratulations: (name) =>
    example("Congratulations", name, [
      "I wanted to send my warm congratulations!",
      "Good things are worth celebrating, and I am cheering for you.",
      "I would be glad to hear how you are doing when you have a free moment.",
    ]),
  sending_promise: (name) =>
    example("Sending what I promised", name, [
      "I am writing to follow up on what I promised.",
      "Thank you for your patience.",
      "I would be glad to hear your thoughts whenever you have time.",
    ]),
};
