import { describe, it, expect, vi } from "vitest";
import fc from "fast-check";

vi.mock("server-only", () => ({}));

import {
  suggestionCheck,
  EXAMPLE_DRAFTS,
  GENERIC_PHRASE_PATTERNS,
  PRESSURE_PHRASE_PATTERNS,
} from "@/lib/resurrectDraft";
import type { RejectReason } from "@/lib/resurrectDraft";
import {
  countWords,
  greetingFor,
  SUBJECT_LIMIT,
  WORD_LIMIT,
} from "@/lib/resurrectTemplate";
import type { CardFacts, Tone } from "@/types/resurrect";

/**
 * Feature: resurrect, Property 8: The Suggestion_Check accepts only
 * shape-valid drafts and is idempotent
 *
 * **Validates: Requirements 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.10, 8.11, 8.13, 8.14, 11.4, 11.5, 21.5, 21.9**
 */

const REASONS: RejectReason[] = [
  "not_object",
  "bad_subject",
  "bad_body",
  "subject_too_long",
  "subject_multiline",
  "body_too_long",
  "forbidden_character",
  "web_address",
  "unknown_email",
  "generic_phrase",
  "pressure_phrase",
  "generic_subject",
  "attachment_claim",
  "inline_claim",
  "invented_promise",
  "misread_institution",
];

const KNOWN_EMAIL = "lena.hartmann@physics.example.edu";
const OTHER_EMAIL = "someone.else@elsewhere.example.org";

const FACTS: CardFacts = {
  name: "Dr. Lena Hartmann",
  institution: "Example University",
  field: "Astronomy",
  notes: `Met at the astronomy workshop. Her address is ${KNOWN_EMAIL}.`,
};

const WITHOUT_EMAIL_FACTS: CardFacts = { name: "Priya Raman", field: "Chemistry" };

const factsArb = fc.constantFrom(FACTS, WITHOUT_EMAIL_FACTS);

// ---------- generators ----------

const wordArb = fc.constantFrom(
  "hello", "thinking", "of", "you", "café", "naïve", "Zoë", "résumé", "😊", "🔥",
  "astronomy", "ecology", "topology", "grant", "workshop", "thanks", "again",
);

const wordsArb = (n: number) =>
  fc.array(wordArb, { minLength: n, maxLength: n }).map((w) => w.join(" "));

const specialBits = fc.constantFrom(
  "<", ">", "[", "]", "{", "}", "<b>bold</b>", "[link]", "{x}",
  "http://example.org", "https://example.org/path", "www.example.org",
  "HTTP://EXAMPLE.ORG", "HTTPS://EXAMPLE.ORG", "WWW.EXAMPLE.ORG", "Www.Example.Org",
  KNOWN_EMAIL, KNOWN_EMAIL.toUpperCase(), OTHER_EMAIL, "name@@x", "a@b",
  "\n", "\r\n", "\t", "  ", "\u00a0",
);

const textArb = fc.oneof(
  fc.string({ maxLength: 120 }),
  fc.string({ unit: "grapheme", maxLength: 80 }),
  wordsArb(5),
  fc
    .array(fc.oneof(wordArb, specialBits), { minLength: 1, maxLength: 15 })
    .map((p) => p.join(" ")),
);

const subjectArb = fc.oneof(
  textArb,
  fc.constantFrom("Checking in", "Congratulations", "  Padded subject  ", ""),
  fc.string({ minLength: SUBJECT_LIMIT, maxLength: SUBJECT_LIMIT }),
  fc.string({ minLength: SUBJECT_LIMIT + 1, maxLength: SUBJECT_LIMIT + 40 }),
  fc.string({ minLength: 300, maxLength: 400 }),
  fc.tuple(wordArb, wordArb).map(([a, b]) => `${a}\n${b}`),
);

const bodyArb = fc.oneof(
  textArb,
  wordsArb(WORD_LIMIT),
  wordsArb(WORD_LIMIT + 1),
  wordsArb(WORD_LIMIT).map((b) => `  ${b}\n\n`),
  wordsArb(WORD_LIMIT + 1).map((b) => `\n${b}  `),
  fc.string({ minLength: 1000, maxLength: 3000 }),
  fc.constantFrom("", "   ", "\n\n"),
);

const extraFieldsArb = fc.dictionary(
  fc.constantFrom("extra", "cc", "to", "html", "x"),
  fc.oneof(fc.string({ maxLength: 20 }), fc.integer(), fc.constant(null)),
  { maxKeys: 3 },
);

const objectDraftArb = fc
  .tuple(subjectArb, bodyArb, extraFieldsArb)
  .map(([subject, body, extra]) => ({ ...extra, subject, body }));

const wrongTypeArb = fc.oneof(
  fc.constant(null),
  fc.constant(undefined),
  fc.integer(),
  fc.string({ maxLength: 40 }),
  fc.boolean(),
  fc.array(fc.string({ maxLength: 10 }), { maxLength: 4 }),
  fc.record({ subject: fc.oneof(fc.integer(), fc.constant(null), fc.array(fc.string())), body: fc.string() }),
  fc.record({ subject: fc.string(), body: fc.oneof(fc.integer(), fc.constant(null), fc.array(fc.string())) }),
  fc.record({ subject: fc.string() }),
  fc.record({ body: fc.string() }),
  fc.object({ maxDepth: 2 }),
);

const rawArb = fc.oneof(
  { arbitrary: objectDraftArb, weight: 6 },
  { arbitrary: wrongTypeArb, weight: 3 },
);

const FORBIDDEN = /[<>[\]{}]/;

describe("Property 8: suggestionCheck accepts only shape-valid drafts and is idempotent", () => {
  it("(a) output is a shape-valid draft or a fixed-list reason that never echoes the input", () => {
    fc.assert(
      fc.property(rawArb, factsArb, (raw, facts) => {
        const result = suggestionCheck(raw, facts);
        if (result.ok) {
          const { subject, body } = result.draft;
          expect(Object.keys(result.draft).sort()).toEqual(["body", "subject"]);
          expect(subject.length).toBeGreaterThan(0);
          expect(subject.length).toBeLessThanOrEqual(SUBJECT_LIMIT);
          expect(/[\r\n]/.test(subject)).toBe(false);
          expect(body.length).toBeGreaterThan(0);
          expect(countWords(body)).toBeLessThanOrEqual(WORD_LIMIT);
          expect(FORBIDDEN.test(subject)).toBe(false);
          expect(FORBIDDEN.test(body)).toBe(false);
          expect(/https?:\/\/|www\./i.test(`${subject}\n${body}`)).toBe(false);
          const plain = body.replace(/\u2019/g, "'");
          for (const p of [...GENERIC_PHRASE_PATTERNS, ...PRESSURE_PHRASE_PATTERNS]) {
            expect(p.test(plain)).toBe(false);
          }
          const known = Object.values(facts).join("\n").toLowerCase();
          const emails = `${subject}\n${body}`.match(/[^\s@]+@[^\s@]+\.[^\s@]+/g) ?? [];
          for (const e of emails) expect(known.includes(e.toLowerCase())).toBe(true);
        } else {
          expect(Object.keys(result)).toEqual(["ok", "reason"]);
          expect(REASONS).toContain(result.reason);
          const r = raw as { subject?: unknown; body?: unknown } | null;
          for (const t of [r?.subject, r?.body]) {
            if (typeof t === "string" && t.trim().length >= 3) {
              expect(result.reason.includes(t.trim())).toBe(false);
            }
          }
        }
      }),
      { numRuns: 300 },
    );
  });

  it("(b) a valid result passed through the check again returns an equal draft", () => {
    fc.assert(
      fc.property(objectDraftArb, factsArb, (raw, facts) => {
        const first = suggestionCheck(raw, facts);
        if (!first.ok) return;
        const second = suggestionCheck(first.draft, facts);
        expect(second).toEqual({ ok: true, draft: first.draft });
      }),
      { numRuns: 300 },
    );
  });

  it("(c) never lengthens or rewrites the text beyond trimming", () => {
    fc.assert(
      fc.property(objectDraftArb, factsArb, (raw, facts) => {
        const result = suggestionCheck(raw, facts);
        if (!result.ok) return;
        expect(result.draft.subject).toBe((raw.subject as string).trim());
        expect(result.draft.body).toBe((raw.body as string).trim());
        expect(result.draft.subject.length).toBeLessThanOrEqual((raw.subject as string).length);
        expect(result.draft.body.length).toBeLessThanOrEqual((raw.body as string).length);
      }),
      { numRuns: 300 },
    );
  });

  it("(d) never throws for any input", () => {
    fc.assert(
      fc.property(fc.anything(), factsArb, (raw, facts) => {
        expect(() => suggestionCheck(raw, facts)).not.toThrow();
      }),
      { numRuns: 300 },
    );
    fc.assert(
      fc.property(rawArb, factsArb, (raw, facts) => {
        expect(() => suggestionCheck(raw, facts)).not.toThrow();
      }),
      { numRuns: 200 },
    );
  });

  it("treats links in any capitalisation as rejected", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("http://", "https://", "www.", "HTTP://", "Https://", "WWW.", "wWw."),
        wordsArb(4),
        (prefix, words) => {
          const result = suggestionCheck(
            { subject: "Checking in", body: `${words} ${prefix}example.org ${words}` },
            FACTS,
          );
          expect(result).toEqual({ ok: false, reason: "web_address" });
        },
      ),
      { numRuns: 100 },
    );
  });

  it("each forbidden character is rejected in subject and in body", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("<", ">", "[", "]", "{", "}"),
        wordsArb(3),
        fc.boolean(),
        (ch, words, inSubject) => {
          const raw = inSubject
            ? { subject: `Hi ${ch}`, body: words }
            : { subject: "Hi", body: `${words} ${ch}` };
          expect(suggestionCheck(raw, FACTS)).toEqual({
            ok: false,
            reason: "forbidden_character",
          });
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe("suggestionCheck examples", () => {
  it("drops extra fields", () => {
    const result = suggestionCheck(
      { subject: "Checking in", body: "Dear Lena,\n\nHello there.", extra: "x", cc: "a@b.com" },
      FACTS,
    );
    expect(result).toEqual({
      ok: true,
      draft: { subject: "Checking in", body: "Dear Lena,\n\nHello there." },
    });
  });

  it("rejects a body with <b>", () => {
    expect(suggestionCheck({ subject: "Hi", body: "Hello <b>there</b>" }, FACTS)).toEqual({
      ok: false,
      reason: "forbidden_character",
    });
  });

  it("accepts an email address that is in the facts, in any capitalisation", () => {
    const body = `Dear Lena,\n\nI will write to ${KNOWN_EMAIL.toUpperCase()} soon.`;
    expect(suggestionCheck({ subject: "Greetings", body }, FACTS).ok).toBe(true);
  });

  it("rejects an email address that is not in the facts", () => {
    expect(suggestionCheck({ subject: "Hi", body: `Write to ${OTHER_EMAIL}` }, FACTS)).toEqual({
      ok: false,
      reason: "unknown_email",
    });
  });

  it("accepts exactly 119 words and rejects 120", () => {
    const make = (n: number) => Array.from({ length: n }, () => "word").join(" ");
    expect(suggestionCheck({ subject: "Greetings", body: make(119) }, FACTS).ok).toBe(true);
    expect(suggestionCheck({ subject: "Hi", body: make(120) }, FACTS)).toEqual({
      ok: false,
      reason: "body_too_long",
    });
  });

  it("accepts a 60-character subject and rejects 61", () => {
    expect(suggestionCheck({ subject: "a".repeat(60), body: "Hello" }, FACTS).ok).toBe(true);
    expect(suggestionCheck({ subject: "a".repeat(61), body: "Hello" }, FACTS)).toEqual({
      ok: false,
      reason: "subject_too_long",
    });
  });

  it("rejects a multi-line subject", () => {
    expect(suggestionCheck({ subject: "One\nTwo", body: "Hello" }, FACTS)).toEqual({
      ok: false,
      reason: "subject_multiline",
    });
  });
});

describe("EXAMPLE_DRAFTS", () => {
  const tones: Tone[] = ["quick_check_in", "congratulations", "sending_promise"];
  const names = ["Dr. Lena Hartmann", "Priya Raman", "Prof. Amara Okafor", "Mx. Jo Ellis"];
  const GUILT = /\b(sorry|neglect\w*|out of touch|guilty|apologi[sz]e|forgot|ignored|too long)\b/i;

  for (const tone of tones) {
    for (const name of names) {
      it(`${tone} for "${name}" passes the check and stays within the limits`, () => {
        const draft = EXAMPLE_DRAFTS[tone](name);
        // The "Sending what I promised" example presupposes a promise on the card (without one, the
        // app switches to Quick check-in), so it is checked against facts that hold a promise.
        const facts = tone === "sending_promise" ? { name, promiseDetail: "something to send" } : { name };
        expect(suggestionCheck(draft, facts)).toEqual({ ok: true, draft });
        expect(countWords(draft.body)).toBeLessThanOrEqual(WORD_LIMIT);
        expect(draft.subject.length).toBeLessThanOrEqual(SUBJECT_LIMIT);
      });

      it(`${tone} for "${name}" uses only the greeting plus generic text`, () => {
        const draft = EXAMPLE_DRAFTS[tone](name);
        const greeting = greetingFor(name);
        expect(draft.body.startsWith(greeting)).toBe(true);
        const rest = draft.body.slice(greeting.length);
        for (const part of name.split(/\s+/).filter((w) => w.length > 2)) {
          expect(rest.includes(part)).toBe(false);
        }
        expect(/\d/.test(draft.subject + rest)).toBe(false);
        expect(GUILT.test(draft.subject + rest)).toBe(false);
        expect(/https?:\/\/|www\.|@/i.test(draft.subject + rest)).toBe(false);
      });
    }

    it(`${tone} generic text is identical whatever the name`, () => {
      const a = EXAMPLE_DRAFTS[tone]("Priya Raman");
      const b = EXAMPLE_DRAFTS[tone]("Zoë Müller");
      expect(a.subject).toBe(b.subject);
      expect(a.body.replace(greetingFor("Priya Raman"), "")).toBe(
        b.body.replace(greetingFor("Zoë Müller"), ""),
      );
    });
  }
});

describe("outreach style rules (Requirement 8.13)", () => {
  const GENERIC = [
    "just checking in",
    "I wanted to check in",
    "a quick check-in",
    "touching base",
    "circling back",
    "I hope you are doing well",
    "Hope you're well",
    "I hope this email finds you well",
    "I hope Zurich is treating you well this term",
    "I hope your work is going well",
    "I hope everything is going well",
    "I wanted to reach out",
    "I am reaching out",
    "quick question",
    "at your earliest convenience",
    "stay connected",
    "just wanting to keep in touch",
  ];
  const PRESSURE = [
    "Sorry for the radio silence",
    "It has been three months since we spoke",
    "it has been a while",
    "I have not heard back",
    "I know you are very busy",
    "following up on my last email",
  ];
  const ALLOWED = [
    "No pressure at all if the timing is tight.",
    "I would be grateful if you could send it over, if the timing suits you.",
    "Please check inbox folders.",
    "I hope to hear your thoughts.",
  ];
  const caseArb = fc.constantFrom(
    (t: string) => t,
    (t: string) => t.toUpperCase(),
    (t: string) => t.toLowerCase(),
    (t: string) => t.replace(/'/g, "\u2019"),
  );
  const wrap = (phrase: string, before: string, after: string) =>
    `Dear Dr. Lee,\n\n${before} ${phrase}. ${after}\n\nWith thanks.`;

  it("rejects generic phrases placed anywhere in a valid body, any case, curly apostrophes", () => {
    fc.assert(
      fc.property(fc.constantFrom(...GENERIC), caseArb, wordsArb(3), wordsArb(3), (ph, f, a, b) => {
        const body = wrap(f(ph), a, b);
        expect(suggestionCheck({ subject: "A paper", body }, FACTS)).toEqual({
          ok: false,
          reason: "generic_phrase",
        });
      }),
      { numRuns: 150 },
    );
  });

  it("rejects pressure phrases placed anywhere in a valid body, any case", () => {
    fc.assert(
      fc.property(fc.constantFrom(...PRESSURE), caseArb, wordsArb(3), wordsArb(3), (ph, f, a, b) => {
        const body = wrap(f(ph), a, b);
        expect(suggestionCheck({ subject: "A paper", body }, FACTS)).toEqual({
          ok: false,
          reason: "pressure_phrase",
        });
      }),
      { numRuns: 150 },
    );
  });

  it("accepts easy outs and 'check inbox'", () => {
    for (const ph of ALLOWED) {
      const body = `Dear Dr. Lee,\n\nThank you for your paper. ${ph}\n\nWith thanks.`;
      expect(suggestionCheck({ subject: "A paper", body }, FACTS).ok).toBe(true);
    }
  });

  it("rejects generic subjects, ignoring case and trailing punctuation", () => {
    const subjects = [
      "Quick question", "Hello", "hi", "HEY!", "Follow-up", "follow up", "Following up.",
      "Just checking in", "Touching base", "Reconnecting", "Catching up", "  Hello  ",
    ];
    for (const subject of subjects) {
      expect(suggestionCheck({ subject, body: "Dear Dr. Lee,\n\nThank you." }, FACTS)).toEqual({
        ok: false,
        reason: "generic_subject",
      });
    }
  });

  it("accepts 'Checking in' and specific subjects", () => {
    for (const subject of ["Checking in", "Hello from the workshop", "The paper you mentioned"]) {
      expect(suggestionCheck({ subject, body: "Dear Dr. Lee,\n\nThank you." }, FACTS).ok).toBe(true);
    }
  });

  it("patterns have no global flag (no hidden state) and the check is pure", () => {
    for (const p of [...GENERIC_PHRASE_PATTERNS, ...PRESSURE_PHRASE_PATTERNS]) {
      expect(p.global).toBe(false);
      expect(p.ignoreCase).toBe(true);
    }
    const raw = { subject: "A paper", body: "Dear Dr. Lee,\n\nstay connected." };
    const copy = JSON.parse(JSON.stringify(raw));
    const first = suggestionCheck(raw, FACTS);
    expect(suggestionCheck(raw, FACTS)).toEqual(first);
    expect(raw).toEqual(copy);
  });
});

// ---------- Requirement 8.14: attachments, invented promises, misread institution ----------

const BUG_FACTS: CardFacts = {
  name: "Keanu Reeves",
  institution: "UCLA",
  field: "Criminal Justice",
  notes: "Follow up quicker with copy of resume",
};
const BUG_BODY =
  "Thank you for your interest in UCLA and for the conversation we had. As promised, I am sending my resume along with this note, so you can see more of my background. I would welcome any thoughts you have on it, if the timing suits you.";
const NEW_REASONS = ["attachment_claim", "inline_claim", "invented_promise", "misread_institution"];
const wrapBody = (middle: string) => `Dear Keanu,\n\n${middle}\n\nWith thanks.`;
const check = (middle: string, facts: CardFacts) =>
  suggestionCheck({ subject: "Your talk", body: wrapBody(middle) }, facts);

describe("Feature: resurrect, Property 8: attachment, promise and institution checks (Req 8.14)", () => {
  it("rejects the founder's real pasted draft with one of the three new reasons", () => {
    const result = suggestionCheck({ subject: "Your talk", body: BUG_BODY }, BUG_FACTS);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(NEW_REASONS).toContain(result.reason);
  });

  // CHANGED (pass one): attachment_claim now fires only when the card holds no promise, so the
  // bodies below are checked against FACTS (no promise) and then against a promise (accepted).
  it("rejects each kind of claim with its own reason", () => {
    expect(check("I have attached my resume.", FACTS)).toEqual({ ok: false, reason: "attachment_claim" });
    expect(check("My CV is enclosed.", FACTS)).toEqual({ ok: false, reason: "attachment_claim" });
    expect(check("I am sending it along with this email.", FACTS)).toEqual({ ok: false, reason: "attachment_claim" });
    expect(check("As promised, here is a summary.", FACTS)).toEqual({ ok: false, reason: "invented_promise" });
    expect(check("As I promised, I will share notes.", FACTS)).toEqual({ ok: false, reason: "invented_promise" });
    expect(check("I promised a summary.", FACTS)).toEqual({ ok: false, reason: "invented_promise" });
    expect(check("Thank you for your interest in Example University.", FACTS)).toEqual({
      ok: false,
      reason: "misread_institution",
    });
    expect(check("I admire your passion for Example University.", FACTS)).toEqual({
      ok: false,
      reason: "misread_institution",
    });
    expect(check("You were interested in the Example University programme.", FACTS)).toEqual({
      ok: false,
      reason: "misread_institution",
    });
  });

  it("accepts attachment wording when the card holds a promise (the person attaches the file)", () => {
    const withPromise: CardFacts = { ...FACTS, promised: "a copy of my resume" };
    const withDetail: CardFacts = { ...FACTS, promiseDetail: "my resume" };
    for (const middle of [
      "I have attached my resume.",
      "My CV is enclosed.",
      "I am sending it along with this email.",
      "The attachment has my resume.",
    ]) {
      expect(check(middle, FACTS)).toEqual({ ok: false, reason: "attachment_claim" });
      expect(check(middle, withPromise).ok).toBe(true);
      expect(check(middle, withDetail).ok).toBe(true);
      // A blank promise counts as no promise.
      expect(check(middle, { ...FACTS, promised: "  ", promiseDetail: "" })).toEqual({
        ok: false,
        reason: "attachment_claim",
      });
    }
  });

  it("inline_claim: says something is below, pasted in, or in this email, with or without a promise", () => {
    const withPromise: CardFacts = { ...FACTS, promised: "a copy of my resume" };
    for (const middle of [
      "Please find my resume below for your reference.",
      "My resume is pasted below.",
      "See my resume below.",
      "I have put my CV below.",
      "The details are in this email.",
      "My summary is within the body of this message.",
      "It is all in this note.",
      "That is below for your reference.",
    ]) {
      expect(check(middle, FACTS)).toEqual({ ok: false, reason: "inline_claim" });
      expect(check(middle, withPromise)).toEqual({ ok: false, reason: "inline_claim" });
    }
    // Curly apostrophes and capitals do not hide it.
    expect(check("PLEASE FIND MY RESUME BELOW.", FACTS)).toEqual({ ok: false, reason: "inline_claim" });
  });

  it("inline_claim exact behaviour: only the listed patterns, never a bare 'below'", () => {
    // Documented behaviour: "below" alone is accepted. It is rejected only after one of
    // find/see/pasted/copied/included/shared/listed/put within 40 characters and no sentence
    // end, or in "below for your reference", or after "in/within (the body of) this email/message/note".
    const accepted = [
      "The figure below the title was striking.",
      "I enjoyed the talk about the work below the surface.",
      "I would be glad to talk below the poster when we next meet.",
      "I was glad to see your work at the conference.",
      "I thought about the email you sent last spring.",
    ];
    for (const middle of accepted) expect(check(middle, FACTS).ok).toBe(true);
    // The trigger verb must be in the same sentence as "below".
    expect(check("Please see my work. The figure below the title was striking.", FACTS).ok).toBe(true);
  });

  it("invented_promise also catches 'my promise' and 'promised you' when no promise exists", () => {
    const withPromise: CardFacts = { ...FACTS, promised: "a copy of my resume" };
    for (const middle of [
      "I wanted to follow through on my promise.",
      "I promised you a summary.",
      "Here is the summary I promised you.",
    ]) {
      expect(check(middle, FACTS)).toEqual({ ok: false, reason: "invented_promise" });
      expect(check(middle, withPromise).ok).toBe(true);
    }
  });

  it("accepts the allowed wordings", () => {
    const uclaFacts: CardFacts = { name: "Keanu Reeves", institution: "UCLA" };
    expect(check("I am happy to send my resume.", uclaFacts).ok).toBe(true);
    expect(check("Thank you for our conversation at UCLA.", uclaFacts).ok).toBe(true);
    expect(check("I enjoyed hearing about your work at UCLA.", uclaFacts).ok).toBe(true);
    expect(check("I enjoyed the talks you included.", uclaFacts).ok).toBe(true);
    expect(check("I am happy to send it if the timing suits you.", uclaFacts).ok).toBe(true);
  });

  it("accepts 'as promised' when the card holds a promise or a Promise_Detail", () => {
    const body = "As promised, I am sending the dataset.";
    expect(check(body, { ...FACTS, promised: "the dataset" }).ok).toBe(true);
    expect(check(body, { ...FACTS, promiseDetail: "the dataset" }).ok).toBe(true);
    expect(check(body, { ...FACTS, promised: "   ", promiseDetail: "" })).toEqual({
      ok: false,
      reason: "invented_promise",
    });
  });

  it("ignores a one-character institution and never throws on odd institution text", () => {
    expect(check("Thank you for your interest in X.", { name: "A", institution: "X" }).ok).toBe(true);
    for (const institution of ["(", "[a-", "a+b", "\\", "C++ Lab", "St. John's"]) {
      expect(() => check("Thank you.", { name: "A", institution })).not.toThrow();
    }
    expect(check("Thank you for your interest in C++ Lab.", { name: "A", institution: "C++ Lab" })).toEqual({
      ok: false,
      reason: "misread_institution",
    });
  });

  it("the example drafts still pass, with and without a promise on the card", () => {
    for (const tone of ["quick_check_in", "congratulations"] as Tone[]) {
      const d = EXAMPLE_DRAFTS[tone]("Dr. Lena Hartmann");
      expect(suggestionCheck(d, FACTS).ok).toBe(true);
      expect(suggestionCheck(d, { ...FACTS, promised: "a paper" }).ok).toBe(true);
    }
  });

  it("the 'Sending what I promised' example needs a promise on the card, and says so when there is none", () => {
    const d = EXAMPLE_DRAFTS.sending_promise("Dr. Lena Hartmann");
    expect(suggestionCheck(d, { ...FACTS, promised: "a paper" }).ok).toBe(true);
    expect(suggestionCheck(d, { ...FACTS, promiseDetail: "my notes" }).ok).toBe(true);
    // No promise on the card: the same email would be an invented promise, so it is rejected.
    expect(suggestionCheck(d, FACTS)).toEqual({ ok: false, reason: "invented_promise" });
  });

  const PROMISE_WORDS = ["as promised", "As I promised", "I promised", "i had promised", "AS PROMISED", "my promise"];
  const SAFE_SENTENCES = [
    "Thank you for the conversation.",
    "I am happy to send my resume.",
    "I enjoyed the talks you included.",
    "I would love to hear about your work.",
  ];
  const promiseFactArb = fc.constantFrom(undefined, "", "   ", "the dataset", "a draft paper");

  it("invented_promise fires exactly when promise words appear and no promise fact exists", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...SAFE_SENTENCES),
        fc.option(fc.constantFrom(...PROMISE_WORDS), { nil: undefined }),
        promiseFactArb,
        promiseFactArb,
        (sentence, promiseWords, promised, promiseDetail) => {
          const middle = promiseWords ? `${promiseWords}, ${sentence}` : sentence;
          const facts: CardFacts = { name: "Dr. Lena Hartmann", promised, promiseDetail };
          const result = check(middle, facts);
          const hasPromiseFact = [promised, promiseDetail].some((v) => (v ?? "").trim() !== "");
          if (promiseWords && !hasPromiseFact) {
            expect(result).toEqual({ ok: false, reason: "invented_promise" });
          } else {
            expect(result.ok).toBe(true);
          }
        },
      ),
      { numRuns: 150 },
    );
  });

  it("attachment_claim never fires on bodies without the listed words", () => {
    fc.assert(
      fc.property(fc.array(wordArb, { minLength: 1, maxLength: 20 }), (words) => {
        const result = check(`${words.join(" ")}.`, FACTS);
        if (!result.ok) expect(result.reason).not.toBe("attachment_claim");
      }),
      { numRuns: 150 },
    );
  });

  it("attachment_claim never fires when a promise exists, whatever the words", () => {
    const words = ["attached", "attachment", "attachments", "enclosed", "enclosing", "attaching", "Attached"];
    fc.assert(
      fc.property(
        fc.constantFrom(...words),
        wordsArb(3),
        wordsArb(3),
        fc.constantFrom({ promised: "the dataset" }, { promiseDetail: "my paper" }),
        (w, a, b, promise) => {
          const result = check(`${a} ${w} ${b}.`, { ...FACTS, ...promise });
          expect(result.ok).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("attachment_claim fires on each listed word placed anywhere (no promise)", () => {
    const words = ["attached", "attachment", "attachments", "enclosed", "enclosing", "attaching", "Attached"];
    fc.assert(
      fc.property(fc.constantFrom(...words), wordsArb(3), wordsArb(3), (w, a, b) => {
        expect(check(`${a} ${w} ${b}.`, FACTS)).toEqual({ ok: false, reason: "attachment_claim" });
      }),
      { numRuns: 100 },
    );
  });

  it("stays pure and idempotent, and reasons stay in the fixed list", () => {
    const raws = [
      { subject: "Your talk", body: BUG_BODY },
      { subject: "Your talk", body: wrapBody("As promised, I attached it.") },
      { subject: "Your talk", body: wrapBody("I am happy to send my resume.") },
    ];
    fc.assert(
      fc.property(fc.constantFrom(...raws), fc.constantFrom(BUG_FACTS, FACTS, { name: "A" }), (raw, facts) => {
        const copy = JSON.parse(JSON.stringify(raw));
        const first = suggestionCheck(raw, facts);
        expect(suggestionCheck(raw, facts)).toEqual(first);
        expect(raw).toEqual(copy);
        if (first.ok) expect(suggestionCheck(first.draft, facts)).toEqual(first);
        else {
          expect(REASONS).toContain(first.reason);
          expect(JSON.stringify(first)).not.toMatch(/UCLA|resume|Keanu/);
        }
      }),
      { numRuns: 100 },
    );
  });
});

// ---------- Pass one fixture: the founder's two real drafts ----------

describe("the founder's two real drafts (Keanu Reeves card)", () => {
  const KEANU: CardFacts = {
    name: "Keanu Reeves",
    roleType: "target_company",
    institution: "UCLA",
    field: "Criminal Justice",
    whereMet: "Conference",
    notes: "Follow up quicker with copy of resume",
    promised: "a copy of my resume",
  };
  const D1 = {
    subject: "Sending what I promised",
    body: "Dear Keanu Reeves,\n\nThank you for your interest in my work at UCLA, and I wanted to follow through on my promise to send my resume. Please find my resume below for your reference, and let me know if you would like any additional details if the timing suits you.\n\nWith thanks,",
  };
  const D2 = {
    subject: "Quick check-in",
    body: "Dear Keanu Reeves,\n\nThank you for your time and the work you do at UCLA. As promised, I wanted to share my resume with you. If it suits you, I would be grateful for any thoughts you might have when you have a moment.\n\nWith thanks,",
  };

  it("draft one is rejected because it says the resume is below", () => {
    expect(suggestionCheck(D1, KEANU)).toEqual({ ok: false, reason: "inline_claim" });
  });

  it("draft two passes the safety check now that the card holds a promise", () => {
    // suggestionCheck only checks wording rules. Whether D2's meaning is right (for example, it
    // says "share my resume" without saying it is attached, and greets with the full name) is
    // judged by PASS TWO's meaning-based fact check, which is not built yet.
    expect(suggestionCheck(D2, KEANU).ok).toBe(true);
  });
});
