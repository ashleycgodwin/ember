/**
 * Property and boundary tests for the Resurrect template drafter.
 *
 * fast-check invents many random cards (empty values, very long values,
 * accents, emoji, line breaks) and checks that the drafter's promises always
 * hold. Boundary examples at the bottom pin down the exact edges.
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { countWords, draftFromTemplate, WORD_LIMIT, SUBJECT_LIMIT } from "@/lib/resurrectTemplate";
import type { CardFacts, Tone } from "@/types/resurrect";

const RUNS = { numRuns: 200 };
const TONES: Tone[] = ["quick_check_in", "congratulations", "sending_promise"];
const toneArb = fc.constantFrom<Tone>(...TONES);

// ---------- generators ----------

const WORD_POOL = [
  "spectra", "lattice", "carbon", "soil", "orbit", "theorem", "reviewer", "poster",
  "café", "naïve", "Zoë", "Łukasz", "🔥", "🌱", "résumé", "dataset", "talk", "lab",
];

/** Things that must never leak into a draft as claims or links. */
const RISKY_PIECES = [
  "I am sorry I have been out of touch.",
  "I know I have neglected you.",
  "I feel guilty.",
  "I apologize.",
  "See http://example.org/page for details.",
  "Visit www.mysite.com today.",
  "Mail me at someone@lab.edu please.",
  "It has been 5 days since we spoke.",
  "About 3 months ago we met.",
  "She won an award.",
  "He was promoted.",
  "The paper was published.",
];

const sentenceArb = fc
  .array(fc.constantFrom(...WORD_POOL), { minLength: 1, maxLength: 12 })
  .map((ws) => `${ws.join(" ")}.`);

function textArb(max: number, withRisk = true): fc.Arbitrary<string> {
  const pieces = withRisk ? [...RISKY_PIECES, ...WORD_POOL] : WORD_POOL;
  return fc
    .oneof(
      fc.constant(""),
      fc.constant("   \n\t "),
      fc.string({ maxLength: max }),
      fc.fullUnicodeString({ maxLength: max }),
      fc.constant("x".repeat(max)),
      fc.array(sentenceArb, { maxLength: 40 }).map((s) => s.join(" ")),
      fc.array(fc.constantFrom(...pieces), { maxLength: 60 }).map((s) => s.join(" ")),
      fc.array(fc.constantFrom(...pieces), { maxLength: 30 }).map((s) => s.join("\n")),
      fc.array(fc.constantFrom(...WORD_POOL), { minLength: 30, maxLength: 80 }).map((s) => s.join(", ")),
    )
    .map((s) => s.slice(0, max));
}

const nameArb = fc.oneof(
  fc.constantFrom("Ana Ruiz", "Dr. Chen", "Prof. María-José Núñez", "Zoë 🔥 Müller", "Dr.", "Mx. Okafor"),
  fc.fullUnicodeString({ minLength: 1, maxLength: 200 }),
  fc.constant("N".repeat(200)),
  fc.array(fc.constantFrom(...WORD_POOL), { minLength: 1, maxLength: 30 }).map((w) => w.join(" ")),
);

/** Names with no link or day/month count in them (those are not what Property 3 is about). */
const plainNameArb = fc.oneof(
  fc.constantFrom("Ana Ruiz", "Dr. Chen", "Prof. María-José Núñez", "Zoë Müller", "Mx. Okafor"),
  fc.array(fc.constantFrom(...WORD_POOL), { minLength: 1, maxLength: 6 }).map((w) => w.join(" ")),
);

function factsArb(name: fc.Arbitrary<string>, risk = true): fc.Arbitrary<CardFacts> {
  return fc.record({
    name,
    institution: textArb(200, risk),
    field: textArb(200, risk),
    notes: textArb(1000, risk),
    promised: textArb(1000, risk),
    offered: textArb(1000, risk),
    occasion: textArb(150, risk),
    promiseDetail: textArb(150, risk),
  });
}

/** Randomly drop optional fields so "absent" and "empty" are both covered. */
const factsWithGapsArb = (name: fc.Arbitrary<string>, risk = true) =>
  fc
    .tuple(factsArb(name, risk), fc.array(fc.boolean(), { minLength: 7, maxLength: 7 }))
    .map(([f, drops]) => {
      const keys = ["institution", "field", "notes", "promised", "offered", "occasion", "promiseDetail"] as const;
      const out: CardFacts = { name: f.name };
      keys.forEach((k, i) => {
        if (!drops[i]) out[k] = f[k];
      });
      return out;
    });

const tidy = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const isBlank = (s: string | undefined) => tidy(s) === "";

// ---------- Property 2 ----------

describe("Feature: resurrect, Property 2: Template drafts never exceed the word or subject limits", () => {
  // Validates: Requirements 6.1, 6.2, 6.3, 6.4, 10.2
  it("body is 119 words or fewer and subject is one line of 60 characters or fewer", () => {
    fc.assert(
      fc.property(factsWithGapsArb(nameArb), toneArb, (facts, tone) => {
        const d = draftFromTemplate(facts, tone);
        expect(countWords(d.body)).toBeLessThanOrEqual(WORD_LIMIT);
        // Same counting rule as the requirements: split on whitespace, count non-empty pieces.
        expect(d.body.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(119);
        expect(d.subject.length).toBeGreaterThan(0);
        expect(d.subject.length).toBeLessThanOrEqual(SUBJECT_LIMIT);
        expect(d.subject).not.toMatch(/[\r\n]/);
      }),
      RUNS,
    );
  });

  it("holds with every field at full length, in every tone", () => {
    const long = "word ".repeat(300).slice(0, 1000);
    for (const tone of TONES) {
      const d = draftFromTemplate(
        {
          name: "N".repeat(200),
          institution: "I".repeat(200),
          field: "F".repeat(200),
          notes: long,
          promised: long,
          offered: long,
          occasion: long.slice(0, 150),
          promiseDetail: long.slice(0, 150),
        },
        tone,
      );
      expect(countWords(d.body)).toBeLessThanOrEqual(119);
      expect(d.subject.length).toBeLessThanOrEqual(60);
    }
  });
});

// ---------- Property 3 ----------

const GUILT_BLOCKLIST = [
  "sorry",
  "neglect",
  "out of touch",
  "guilty",
  "apologi",
  "i know i've neglected you",
  "i'm sorry i've been out of touch",
];
const WEB_ADDRESS = /https?:\/\/|www\.|\b[\w-]+(\.[\w-]+)*\.(com|org|net|edu|io)\b/i;
const COUNT_OF_TIME = /\d+\s*(days?|months?)\b/i;
const ACHIEVEMENT = /\b(award(s|ed)?|prize|won|published|publication|promoted|promotion|tenure|fellowship|appointed|achievement|breakthrough|news)\b/i;

describe("Feature: resurrect, Property 3: Template drafts state no fact, phrase or count absent from Card_Facts", () => {
  // Validates: Requirements 4.1, 4.2, 4.8, 4.9, 4.10, 5.6
  it("no guilt phrase, no web address, no 'N days/months'", () => {
    fc.assert(
      fc.property(factsWithGapsArb(plainNameArb), toneArb, (facts, tone) => {
        const { body } = draftFromTemplate(facts, tone);
        const lower = body.toLowerCase();
        for (const phrase of GUILT_BLOCKLIST) expect(lower).not.toContain(phrase);
        expect(body).not.toMatch(WEB_ADDRESS);
        expect(body).not.toMatch(COUNT_OF_TIME);
        expect(body).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.-]+/);
      }),
      RUNS,
    );
  });

  it("no sentence drawn from a fact that is empty", () => {
    fc.assert(
      fc.property(factsWithGapsArb(plainNameArb), toneArb, (facts, tone) => {
        const { body } = draftFromTemplate(facts, tone);
        if (isBlank(facts.notes)) expect(body).not.toContain("our conversation");
        if (isBlank(facts.offered)) expect(body).not.toContain("your offer");
        if (isBlank(facts.promised) && isBlank(facts.promiseDetail)) {
          expect(body).not.toContain("promised");
          expect(body).not.toContain("As I promised");
        }
        if (isBlank(facts.occasion)) expect(body).not.toContain("Congratulations on");
        if (isBlank(facts.institution) && isBlank(facts.field)) expect(body).not.toContain("your work in");
        if (isBlank(facts.institution)) expect(body).not.toContain("your time at");
      }),
      RUNS,
    );
  });

  it("no achievement, award or news wording unless the Occasion, the notes, or the person's own promise supply it", () => {
    fc.assert(
      fc.property(factsWithGapsArb(plainNameArb), toneArb, (facts, tone) => {
        const { body } = draftFromTemplate(facts, tone);
        // The person's own promise text (promised, promiseDetail) is exempt: it is quoted in the first person.
        const allowed = `${facts.occasion ?? ""} ${facts.notes ?? ""} ${facts.promised ?? ""} ${facts.promiseDetail ?? ""}`;
        const hit = body.match(new RegExp(ACHIEVEMENT.source, "gi")) ?? [];
        for (const word of hit) {
          expect(allowed.toLowerCase()).toContain(word.toLowerCase());
        }
      }),
      RUNS,
    );
  });
});

describe("Feature: resurrect, Property 3: the person's own promise may use achievement words", () => {
  // Validates: Requirements 4.2, 5.6
  const base: CardFacts = { name: "Ana Ruiz" };

  it("keeps a promised line such as 'send her the published paper'", () => {
    const { body } = draftFromTemplate(
      { ...base, promised: "send her the published paper" },
      "sending_promise",
    );
    expect(body).toContain("send her the published paper");
    expect(body).toContain("I am following up on what I promised");
  });

  it("keeps a promise detail such as 'the fellowship application draft'", () => {
    const { body } = draftFromTemplate(
      { ...base, promiseDetail: "the fellowship application draft" },
      "sending_promise",
    );
    expect(body).toContain("As I promised, I am sending the fellowship application draft.");
  });

  it("still does not repeat an offer like 'The paper was published.' as news", () => {
    for (const tone of TONES) {
      const { body } = draftFromTemplate(
        { ...base, offered: "The paper was published." },
        tone,
      );
      expect(body).not.toMatch(/published/i);
    }
  });

  it("still filters a promise that has a web address or a count of months", () => {
    const link = draftFromTemplate(
      { ...base, promised: "send the published paper at https://example.org/p" },
      "sending_promise",
    ).body;
    expect(link).not.toMatch(/https?:|example\.org/);
    const months = draftFromTemplate(
      { ...base, promiseDetail: "the published paper from 3 months ago" },
      "sending_promise",
    ).body;
    expect(months).not.toMatch(/3 months/);
    expect(months).not.toContain("published");
  });
});

// ---------- Property 4 ----------

/** Facts with no double quotes in institution/field/name so quoted clauses can be read back reliably. */
const noQuotes = (s: string) => s.replace(/"/g, "'");
const longFactsArb = fc
  .record({
    name: plainNameArb,
    institution: fc.constantFrom("", "Oxford", "MIT"),
    field: fc.constantFrom("", "physics", "materials science"),
    notes: textArb(1000),
    promised: textArb(1000),
    offered: textArb(1000),
  })
  .map((f) => ({ ...f, notes: f.notes, promised: f.promised, offered: f.offered }) as CardFacts);

describe("Feature: resurrect, Property 4: Template drafts never cut a sentence mid-way", () => {
  // Validates: Requirements 6.5
  it("every clause quoted from notes, promised or offered ends at . ! ? or is the full original text", () => {
    fc.assert(
      fc.property(longFactsArb, toneArb, (facts, tone) => {
        const { body } = draftFromTemplate(facts, tone);
        const middle = body.split("\n\n").slice(1, -1).join("\n\n");
        const originals = [facts.notes, facts.promised, facts.offered].map((o) => noQuotes(tidy(o)));
        const quotes = [...middle.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
        for (const q of quotes) {
          const endsCleanly = /[.!?]$/.test(q);
          const isFull = originals.includes(q);
          expect(endsCleanly || isFull).toBe(true);
          // And every sentence in it really comes from one of the facts, not invented text.
          for (const sentence of q.split(/(?<=[.!?])\s+/)) {
            const stem = sentence.replace(/[.!?]+$/, "");
            expect(originals.some((o) => o.includes(stem))).toBe(true);
          }
        }
      }),
      RUNS,
    );
  });

  it("long run-on text with no full stops is left out rather than chopped", () => {
    const runOn = Array.from({ length: 80 }, (_, i) => `word${i}`).join(" ");
    for (const tone of TONES) {
      const { body } = draftFromTemplate(
        { name: "Ana Ruiz", notes: runOn, promised: runOn, offered: runOn },
        tone,
      );
      expect(body).not.toContain("word30");
      expect(countWords(body)).toBeLessThanOrEqual(119);
    }
  });

  it("keeps whole sentences and drops the one that would not fit", () => {
    const notes = "We compared two lattice models. " + "Then we talked about funding for the next field season at length. ".repeat(4);
    const { body } = draftFromTemplate({ name: "Ana Ruiz", notes }, "quick_check_in");
    expect(body).toContain("We compared two lattice models.");
    // Budget is 25 words: the short sentence plus one long one fit, the rest are dropped whole.
    expect(body.split("funding for the next field season at length").length - 1).toBe(1);
    expect(body).toMatch(/length\.["']?\n/);
  });
});

// ---------- Property 7 ----------

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object") {
    Object.values(o as object).forEach(deepFreeze);
    Object.freeze(o);
  }
  return o;
}

describe("Feature: resurrect, Property 7: Template drafter is deterministic and does not mutate its input", () => {
  // Validates: Requirements 10.9
  it("same input gives identical output and the input is unchanged", () => {
    fc.assert(
      fc.property(factsWithGapsArb(nameArb), toneArb, (facts, tone) => {
        const before = structuredClone(facts);
        const a = draftFromTemplate(facts, tone);
        const b = draftFromTemplate(facts, tone);
        expect(b).toEqual(a);
        expect(facts).toEqual(before);
      }),
      RUNS,
    );
  });

  it("works on a frozen input (would throw if it tried to change it)", () => {
    fc.assert(
      fc.property(factsWithGapsArb(nameArb), toneArb, (facts, tone) => {
        const frozen = deepFreeze(structuredClone(facts));
        expect(() => draftFromTemplate(frozen, tone)).not.toThrow();
      }),
      RUNS,
    );
  });
});

// ---------- Boundary examples ----------

describe("Feature: resurrect, boundary examples for the template drafter", () => {
  // Validates: Requirements 6.1, 6.3, 21.1, 21.2, 21.3, 21.4
  const LENGTHS = [0, 1, 119, 120, 1000];

  for (const n of LENGTHS) {
    for (const shape of ["one long word", "many short words"] as const) {
      it(`facts of ${n} characters (${shape}) stay within the limits in every tone`, () => {
        const text =
          shape === "one long word" ? "a".repeat(n) : "ab ".repeat(Math.ceil(n / 3)).slice(0, n);
        for (const tone of TONES) {
          const d = draftFromTemplate(
            { name: "Ana Ruiz", notes: text, promised: text, offered: text, occasion: text.slice(0, 150), promiseDetail: text.slice(0, 150) },
            tone,
          );
          expect(countWords(d.body)).toBeLessThanOrEqual(119);
          expect(d.subject.length).toBeLessThanOrEqual(60);
          expect(d.body.startsWith("Dear Ana,")).toBe(true);
        }
      });
    }
  }

  it("a 200-character name still gives a short, single-line-subject draft", () => {
    const d = draftFromTemplate({ name: "N".repeat(200) }, "quick_check_in");
    expect(countWords(d.body)).toBeLessThanOrEqual(119);
    expect(d.subject).toBe("Checking in");
  });

  it("'Sending what I promised' with no promise uses Quick check-in wording", () => {
    const d = draftFromTemplate({ name: "Ana Ruiz", field: "astronomy" }, "sending_promise");
    expect(d.subject).toBe("Checking in");
    expect(d.body).not.toContain("promised");
  });

  it("'Sending what I promised' with a whitespace-only promise also falls back", () => {
    const d = draftFromTemplate({ name: "Ana Ruiz", promised: "  \n ", promiseDetail: " " }, "sending_promise");
    expect(d.subject).toBe("Checking in");
  });

  it("'Sending what I promised' with a promise keeps its own wording", () => {
    const d = draftFromTemplate({ name: "Ana Ruiz", promised: "The ecology dataset." }, "sending_promise");
    expect(d.subject).toBe("Sending what I promised");
    expect(d.body).toContain("The ecology dataset.");
  });

  it("'Congratulations' with no Occasion uses Quick check-in wording", () => {
    const d = draftFromTemplate({ name: "Ana Ruiz", field: "math" }, "congratulations");
    expect(d.subject).toBe("Checking in");
    expect(d.body).not.toContain("Congratulations on");
  });

  it("'Congratulations' with an Occasion mentions it", () => {
    const d = draftFromTemplate({ name: "Ana Ruiz", occasion: "your new position in chemistry" }, "congratulations");
    expect(d.subject).toBe("Congratulations");
    expect(d.body).toContain("Congratulations on your new position in chemistry!");
  });
});
