// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

vi.mock("server-only", () => ({}));

import { EXAMPLE_DRAFTS, suggestionCheck } from "@/lib/resurrectDraft";
import { draftFromTemplate } from "@/lib/resurrectTemplate";
import type { CardFacts, Tone } from "@/types/resurrect";

/**
 * Parity between the code check (suggestionCheck) and the power's shell checker
 * (check-draft.sh): they must agree on the generic and pressure phrase rules.
 * **Validates: Requirements 8.13, 11.4**
 */

const SCRIPT = path.join(
  process.cwd(),
  "powers/academic-outreach/skills/follow-up-email/scripts/check-draft.sh",
);

const SUBJECT = "The paper you mentioned";

/** Runs the real script. Returns true when it reports a generic or pressure FAIL. */
function scriptFlags(subject: string, body: string): boolean {
  let out: string;
  try {
    out = execFileSync("sh", [SCRIPT], { input: `Subject: ${subject}\n\n${body}\n`, encoding: "utf8" });
  } catch (e) {
    out = String((e as { stdout?: string }).stdout ?? "");
  }
  return /^FAIL {2}(Generic openers|Guilt or pressure phrasing)/m.test(out);
}

function codeFlags(subject: string, body: string, facts: CardFacts = { name: "Dr. Lee" }): boolean {
  const r = suggestionCheck({ subject, body }, facts);
  return !r.ok && (r.reason === "generic_phrase" || r.reason === "pressure_phrase");
}

const wrap = (phrase: string) => `Dear Dr. Lee,\n\nThank you for your time. ${phrase}.\n\nWith thanks.`;

const FLAGGED = [
  "I hope you are doing well",
  "Hope you're well",
  "I hope you are well",
  "I wanted to check in",
  "a quick check-in",
  "Just checking in",
  "stay connected",
  "keep in touch",
  "I hope Zurich is treating you well this term",
  "I hope your work is going well",
  "I hope everything is going well",
  "I hope this email finds you well",
  "Hope you\u2019re well",
  "Sorry for the radio silence",
  "It has been three months since we spoke",
];

const ALLOWED = [
  "No pressure at all if the timing is tight",
  "if the timing suits you",
  "I hope to hear your thoughts",
  "I hope you can join the session",
  "Please check inbox folders",
  "I was thinking of you and your work on archives",
  "I would be glad to hear your thoughts",
];

describe("code check and shell checker agree", () => {
  for (const phrase of FLAGGED) {
    it(`both flag: ${phrase}`, () => {
      expect(scriptFlags(SUBJECT, wrap(phrase))).toBe(true);
      expect(codeFlags(SUBJECT, wrap(phrase))).toBe(true);
    });
  }
  for (const phrase of ALLOWED) {
    it(`neither flags: ${phrase}`, () => {
      expect(scriptFlags(SUBJECT, wrap(phrase))).toBe(false);
      expect(codeFlags(SUBJECT, wrap(phrase))).toBe(false);
    });
  }

  it("both reject the founder's real pasted draft", () => {
    const body = [
      "Dear Keanu,",
      "",
      "I hope you are doing well. I was thinking of you recently and wanted to check in.",
      "No pressure at all, just wanting to stay connected.",
      "I hope UCLA is treating you well this term.",
      "",
      "Best regards,",
    ].join("\n");
    expect(scriptFlags("Reconnecting", body)).toBe(true);
    expect(codeFlags("Reconnecting", body)).toBe(true);
  });
});

// The script also scans the subject, so it would flag our fixed subject "Checking in".
// The code check allows that subject on purpose (founder decision), so for our own drafts
// the script is given a neutral subject and compares the body only.
describe("our own drafts pass both checkers", () => {
  const tones: Tone[] = ["quick_check_in", "congratulations", "sending_promise"];

  for (const tone of tones) {
    it(`EXAMPLE_DRAFTS ${tone}`, () => {
      const d = EXAMPLE_DRAFTS[tone]("Dr. Amara Okafor");
      // The promise example presupposes a promise on the card.
      const facts = tone === "sending_promise" ? { name: "Dr. Amara Okafor", promiseDetail: "something to send" } : { name: "Dr. Amara Okafor" };
      expect(suggestionCheck(d, facts).ok).toBe(true);
      expect(scriptFlags(SUBJECT, d.body)).toBe(false);
    });
  }

  const full: CardFacts = {
    name: "Dr. Amara Okafor",
    institution: "Example University",
    field: "history of science",
    notes: "We talked about her work on 19th-century archives.",
    offered: "She offered to introduce me to a colleague.",
    promised: "the dataset",
    occasion: "the grant award",
  };
  const thin: CardFacts = { name: "Sam Rivera" };

  for (const [label, facts] of [["full", full], ["thin", thin]] as const) {
    for (const tone of tones) {
      it(`template draft, ${label} card, ${tone}`, () => {
        const d = draftFromTemplate(facts, tone);
        expect(suggestionCheck(d, facts).ok).toBe(true);
        expect(scriptFlags(SUBJECT, d.body)).toBe(false);
      });
    }
  }
});
