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
 * **Validates: Requirements 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.10, 8.11, 8.13, 11.4, 11.5, 21.5, 21.9**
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
        expect(suggestionCheck(draft, { name })).toEqual({ ok: true, draft });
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
