import type { CardFacts, Draft, Tone } from "@/types/resurrect";

/**
 * Template drafter for Resurrect. Pure: no clock, storage or network, and it
 * never changes its input. Safe to import from both server and client code,
 * so do NOT import "server-only" here.
 *
 * What the draft repeats from the card (Requirements 4.3, 4.4, 4.5):
 * - notes: NEVER repeated and never acknowledged. Card notes are the sender's
 *   private notes, written about the contact in the third person, so pasting
 *   them into an email to that person would say "her work" to her. A line such
 *   as "I keep coming back to our conversation" claimed more than the card
 *   says, so the draft says nothing about the notes at all.
 * - offered: NEVER repeated. Quick check-in says "Thank you again for your
 *   offer." and nothing more.
 * - promised: repeated only when it reads safely after a colon: first sentence
 *   only, no third-person pronouns, no form of the word "promise", at most 20
 *   words, and clear of links, day/month counts and guilt phrases. Otherwise
 *   the draft uses a generic sentence about the promise.
 * - promiseDetail and occasion: typed by the person for this draft, so they are
 *   used as typed (up to 20 words), always without quotation marks.
 * - institution and field: structured facts, mentioned when 8 words or fewer.
 * No card text is ever put inside quotation marks.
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

/** Per-fact word budgets for the text that can be repeated (whole phrases only). */
const BUDGET = { promised: 20, occasion: 20 } as const;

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
 * CONTACT has news or an award, so institution and field are kept clear of it.
 * The Occasion is exempt, as before. The person's own promise (promised,
 * promiseDetail) is also exempt: it is a Card_Fact (Requirement 4.2) about what
 * THEY will send, and it is used in the first person ("what I promised: ..."),
 * never as the contact's achievement. Notes and offered text are never
 * repeated, so the filter does not apply to them. Web addresses, day/month
 * counts and guilt phrases are filtered wherever text is used.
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

const THIRD_PERSON =
  /\b(he|she|him|her|hers|his|they|them|their|theirs|himself|herself|themselves)\b/i;
const PROMISE_WORD = /\bpromis(e|es|ed|ing)\b/i;
/** A sentence ending in one of these was probably split in the wrong place. */
const ABBREVIATION_END = /\b(dr|prof|mr|ms|mrs|mx|vs|etc|e\.g|i\.e|fig)\.$/i;

/**
 * The promised text as a phrase to put after "what I promised:", or null.
 * Only the first sentence is considered, and it must read safely on its own:
 * no third-person pronouns (the card is written about the contact), no form of
 * "promise" (it would double up with the lead-in), 20 words or fewer, and clear
 * of links, day/month counts and guilt phrases. Never a partial sentence.
 */
function safePromisedPhrase(text: string | undefined, budget: number): string | null {
  const first = splitSentences(tidy(text))[0];
  if (!first || ABBREVIATION_END.test(first)) return null;
  const phraseText = first.replace(/[.!?]$/, "").trim();
  if (!phraseText || countWords(phraseText) > budget) return null;
  if (THIRD_PERSON.test(phraseText) || PROMISE_WORD.test(phraseText)) return null;
  if (!isSafe(phraseText, true)) return null;
  return phraseText.replace(/"/g, "'");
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

const DETERMINER = /^(my|the|a|an|our|this|that|these|those|your)\b/i;
const LEADING_VERB = /^(?:to\s+)?(?:send|sending|share|sharing|forward|forwarding)\s+/i;

/**
 * The thing being sent, as a noun phrase for "As promised, I am sending ...".
 * "resume" becomes "my resume"; "the dataset" stays as it is. A leading verb the
 * person typed ("send the paper") is dropped so the sentence reads naturally.
 */
function sendingObject(phraseText: string): string {
  const stripped = phraseText.replace(LEADING_VERB, "").trim();
  const noun = stripped.length > 0 ? stripped : phraseText;
  return DETERMINER.test(noun) ? noun : `my ${noun}`;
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

  const sentences: string[] = [];

  if (effectiveTone === "congratulations") {
    const occasion = phrase(facts.occasion, BUDGET.occasion, true);
    sentences.push(
      occasion
        ? `Congratulations on ${occasion}!`
        : "I wanted to send my warm congratulations!",
    );
    sentences.push(`I have been thinking of you${ctx}.`);
  } else if (effectiveTone === "sending_promise") {
    // promiseDetail (typed for this draft) wins over promised.
    const wanted = has(facts.promiseDetail)
      ? phrase(facts.promiseDetail, BUDGET.promised, true)
      : safePromisedPhrase(facts.promised, BUDGET.promised);
    sentences.push(
      wanted ? `As promised, I am sending ${sendingObject(wanted)}.` : "I am following up on what I promised.",
    );
    sentences.push("I would be glad to hear your thoughts.");
  } else {
    sentences.push(`I was thinking of you${ctx} and wanted to say hello.`);
    const keepsPromise = !has(facts.notes) && !has(facts.offered) && has(facts.promised);
    if (has(facts.offered)) sentences.push("Thank you again for your offer.");
    if (keepsPromise) {
      const promised = safePromisedPhrase(facts.promised, BUDGET.promised);
      sentences.push(
        promised
          ? `I am still keeping in mind what I promised: ${promised}.`
          : "I am still keeping in mind what I promised.",
      );
    }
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
    "I would love to hear what you are working on these days.",
  ]);
}
