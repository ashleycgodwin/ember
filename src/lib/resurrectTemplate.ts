import type { CardFacts, Draft, Tone } from "@/types/resurrect";

/**
 * Template drafter for Resurrect. Pure: no clock, storage or network, and it
 * never changes its input. Safe to import from both server and client code,
 * so do NOT import "server-only" here.
 */

export const WORD_LIMIT = 119;
export const SUBJECT_LIMIT = 60;

export type HintKey = "no_promise" | "no_occasion";

/** Exact hint text from Requirements 5.1 and 5.2. */
export const HINTS: Record<HintKey, string> = {
  no_promise:
    "No promise is saved on this card yet. Add one below or edit the card, and this draft will get more specific.",
  no_occasion:
    "Tell Ember what you are celebrating and the draft will mention it.",
};

const SUBJECTS: Record<Tone, string> = {
  quick_check_in: "Checking in",
  congratulations: "Congratulations",
  sending_promise: "Sending what I promised",
};

const SIGN_OFF = "Wishing you all the best.";

/** Per-fact word budgets (whole sentences only). */
const BUDGET = { notes: 25, promised: 20, offered: 20, occasion: 20 } as const;

/** Institution and field are mentioned only when together this short. */
const CONTEXT_WORD_LIMIT = 8;

const TITLES = new Set(["dr", "prof", "professor", "mr", "ms", "mx", "mrs"]);

/** The single word counter: split on whitespace, count non-empty pieces. */
export function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

export function greetingFor(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "Hello,";
  const first = words[0];
  const isTitle = TITLES.has(first.replace(/\.+$/, "").toLowerCase());
  if (isTitle) {
    if (words.length < 2) return "Hello,";
    return `Dear ${first} ${words[words.length - 1]},`;
  }
  return `Dear ${first},`;
}

function has(value: string | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function resolveTone(
  tone: Tone,
  facts: CardFacts,
): { effectiveTone: Tone; hint: HintKey | null } {
  if (tone === "sending_promise" && !has(facts.promised) && !has(facts.promiseDetail)) {
    return { effectiveTone: "quick_check_in", hint: "no_promise" };
  }
  if (tone === "congratulations" && !has(facts.occasion)) {
    return { effectiveTone: "quick_check_in", hint: "no_occasion" };
  }
  return { effectiveTone: tone, hint: null };
}

// ---------- helpers ----------

function tidy(text: string | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

const UNSAFE_PATTERNS: RegExp[] = [
  /https?:\/\//i,
  /\bwww\./i,
  /\b[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|org|net|edu|io|ac\.[a-z]{2})\b/i,
  /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a few|several|many)\s+(days?|months?)\b/i,
  /\b(sorry|neglect\w*|out of touch|guilty|apologi[sz]e)\b/i,
];

/**
 * Achievement or news wording. Requirement 5.6 forbids claiming that the
 * CONTACT has news or an award, so offered, institution and field are kept
 * clear of it. The notes and the Occasion are exempt, as before. The person's
 * own promise (promised, promiseDetail) is also exempt: it is a Card_Fact
 * (Requirement 4.2) about what THEY will send, and it is always quoted in the
 * first person ("As I promised, I am sending ..."), never as the contact's
 * achievement. Web addresses, day/month counts and guilt phrases still apply.
 */
const ACHIEVEMENT_PATTERN =
  /\b(award(s|ed)?|prize|won|published|publication|promoted|promotion|tenure|fellowship|appointed|achievement|breakthrough|news)\b/i;

function isSafe(text: string, allowAchievement = false): boolean {
  if (UNSAFE_PATTERNS.some((p) => p.test(text))) return false;
  return allowAchievement || !ACHIEVEMENT_PATTERN.test(text);
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function endCleanly(sentence: string): string {
  const s = sentence.replace(/[\s,;:]+$/, "");
  return /[.!?]$/.test(s) ? s : `${s}.`;
}

/**
 * Take whole sentences from the start of `text` until the word budget is used.
 * Never cuts mid-sentence. If the first sentence is too long, tries the part
 * before its first comma or semicolon (3+ words). Otherwise returns null.
 */
function summarize(
  text: string | undefined,
  budget: number,
  allowAchievement = false,
): string | null {
  const sentences = splitSentences(tidy(text)).filter((s) => isSafe(s, allowAchievement));
  if (sentences.length === 0) return null;

  const first = sentences[0];
  if (countWords(first) > budget) {
    const clause = first.split(/[,;]/)[0].trim();
    if (countWords(clause) >= 3 && countWords(clause) <= budget && isSafe(clause, allowAchievement)) {
      return endCleanly(clause).replace(/"/g, "'");
    }
    return null;
  }

  const kept: string[] = [];
  let used = 0;
  for (const s of sentences) {
    const n = countWords(s);
    if (used + n > budget) break;
    kept.push(s);
    used += n;
  }
  return endCleanly(kept.join(" ")).replace(/"/g, "'");
}

/** A short phrase (occasion or promise detail), with no end punctuation. */
function phrase(
  text: string | undefined,
  budget: number,
  allowAchievement = false,
): string | null {
  const t = tidy(text).replace(/[.!?\s]+$/, "");
  if (!t || !isSafe(t, allowAchievement)) return null;
  if (countWords(t) <= budget) return t.replace(/"/g, "'");
  const clause = t.split(/[,;]/)[0].trim();
  if (countWords(clause) >= 3 && countWords(clause) <= budget && isSafe(clause, allowAchievement)) {
    return clause.replace(/"/g, "'");
  }
  return null;
}

function contextPhrase(facts: CardFacts): string {
  const institution = tidy(facts.institution);
  const field = tidy(facts.field);
  const total = countWords(institution) + countWords(field);
  if (total === 0 || total > CONTEXT_WORD_LIMIT) return "";
  if (!isSafe(`${institution} ${field}`)) return "";
  if (field && institution) return ` and your work in ${field} at ${institution}`;
  if (field) return ` and your work in ${field}`;
  return ` and your time at ${institution}`;
}

function assemble(greeting: string, sentences: string[]): string {
  return `${greeting}\n\n${sentences.join(" ")}\n\n${SIGN_OFF}`;
}

// ---------- the drafter ----------

export function draftFromTemplate(facts: CardFacts, tone: Tone): Draft {
  const { effectiveTone } = resolveTone(tone, facts);
  const subject = SUBJECTS[effectiveTone];
  const greeting = greetingFor(tidy(facts.name));
  const ctx = contextPhrase(facts);

  const notes = summarize(facts.notes, BUDGET.notes, true);
  const offered = summarize(facts.offered, BUDGET.offered);
  const notesSentence = notes
    ? `I keep coming back to our conversation: "${notes}"`
    : null;

  const sentences: string[] = [];

  if (effectiveTone === "congratulations") {
    const occasion = phrase(facts.occasion, BUDGET.occasion, true);
    sentences.push(
      occasion
        ? `Congratulations on ${occasion}!`
        : "I wanted to send my warm congratulations!",
    );
    sentences.push(`I have been thinking of you${ctx}.`);
    if (notesSentence) sentences.push(notesSentence);
  } else if (effectiveTone === "sending_promise") {
    // promiseDetail wins over promised.
    const detail = has(facts.promiseDetail)
      ? phrase(facts.promiseDetail, BUDGET.promised, true)
      : null;
    const promised = has(facts.promiseDetail)
      ? null
      : summarize(facts.promised, BUDGET.promised, true);
    if (detail) {
      sentences.push(`As I promised, I am sending ${detail}.`);
    } else if (promised) {
      sentences.push(`I am following up on what I promised: "${promised}"`);
    } else {
      sentences.push("I am writing to follow up on what I promised.");
    }
    sentences.push("I would be glad to hear your thoughts.");
    if (notesSentence) sentences.push(notesSentence);
  } else {
    sentences.push(`I was thinking of you${ctx} and wanted to say hello.`);
    const promised = !notes && !offered ? summarize(facts.promised, BUDGET.promised, true) : null;
    if (notesSentence) sentences.push(notesSentence);
    if (offered) sentences.push(`Thank you again for your offer: "${offered}"`);
    if (promised) sentences.push(`I am still keeping in mind what I promised: "${promised}"`);
    if (sentences.length === 1) {
      sentences.push("I would love to hear what you are working on these days.");
    }
  }

  const body = assemble(greeting, sentences.slice(0, 3));
  if (countWords(body) > WORD_LIMIT) {
    return { subject, body: minimalBody(greeting) };
  }
  return { subject, body };
}

function minimalBody(greeting: string): string {
  return assemble(greeting, [
    "I was thinking of you and wanted to say hello.",
    "I hope all is well with your work.",
  ]);
}
