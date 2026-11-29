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

  it("no achievement, award or news wording unless the Occasion or the person's own promise supplies it", () => {
    fc.assert(
      fc.property(factsWithGapsArb(plainNameArb), toneArb, (facts, tone) => {
        const { body } = draftFromTemplate(facts, tone);
        // The person's own promise text (promised, promiseDetail) is exempt: it is used in the first person.
        // Notes and offered text are never repeated, so they can never supply these words.
        const allowed = `${facts.occasion ?? ""} ${facts.promised ?? ""} ${facts.promiseDetail ?? ""}`;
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

  it("keeps a promised phrase such as 'the published paper'", () => {
    const { body } = draftFromTemplate(
      { ...base, promised: "the published paper" },
      "sending_promise",
    );
    expect(body).toContain("As promised, I am sending the published paper.");
  });

  it("keeps a promise detail such as 'the fellowship application draft'", () => {
    const { body } = draftFromTemplate(
      { ...base, promiseDetail: "the fellowship application draft" },
      "sending_promise",
    );
    expect(body).toContain("As promised, I am sending the fellowship application draft.");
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

/** Neutral made-up words: they never occur in the fixed wording or in the other generated fields. */
const markerArb = fc.stringMatching(/^qx[a-z]{4,8}$/);
const markerSentenceArb = fc
  .array(markerArb, { minLength: 2, maxLength: 12 })
  .map((ws) => `${ws.join(" ")}.`);
const markerTextArb = fc
  .array(markerSentenceArb, { minLength: 1, maxLength: 5 })
  .map((ss) => ss.join(" "));

const stem = (sentence: string) => sentence.replace(/[.!?]+$/, "");
const sentencesOf = (text: string) => text.split(/(?<=[.!?])\s+/).filter(Boolean);

describe("Feature: resurrect, Property 4: Template drafts never repeat notes or offered text, and never cut a sentence mid-way", () => {
  // Validates: Requirements 4.3, 4.4, 6.5
  it("random notes and offered sentences NEVER appear in the draft, in any tone", () => {
    fc.assert(
      fc.property(markerTextArb, markerTextArb, toneArb, (notes, offered, tone) => {
        const { body } = draftFromTemplate(
          { name: "Dr. Amara Okafor", institution: "Example University", field: "physics", notes, offered, promised: "the dataset", occasion: "the grant award" },
          tone,
        );
        for (const sentence of [...sentencesOf(notes), ...sentencesOf(offered)]) {
          expect(body).not.toContain(stem(sentence));
        }
        expect(body).not.toMatch(/qx[a-z]{4,8}/);
      }),
      RUNS,
    );
  });

  it("notes are never acknowledged at all; offered only in Quick check-in", () => {
    fc.assert(
      fc.property(markerTextArb, markerTextArb, toneArb, (notes, offered, tone) => {
        const { body } = draftFromTemplate({ name: "Ana Ruiz", notes, offered, promiseDetail: "my notes", occasion: "the talk" }, tone);
        expect(body).not.toContain("conversation");
        const quick = draftFromTemplate({ name: "Ana Ruiz", notes, offered }, "quick_check_in").body;
        expect(quick).toContain("Thank you again for your offer.");
        if (tone !== "quick_check_in") expect(body).not.toContain("your offer");
      }),
      RUNS,
    );
  });

  // Words for the promised-phrase rule. Each token is neutral, a third-person pronoun, or a form of "promise".
  const PRONOUNS = ["he", "She", "him", "her", "hers", "HIS", "they", "them", "their", "theirs", "himself", "herself", "themselves"];
  const PROMISE_FORMS = ["promise", "promised", "Promises"];
  const tokenArb = fc.oneof(
    { weight: 8, arbitrary: markerArb },
    { weight: 1, arbitrary: fc.constantFrom(...PRONOUNS) },
    { weight: 1, arbitrary: fc.constantFrom(...PROMISE_FORMS) },
  );
  const promisedArb = fc
    .tuple(
      fc.array(tokenArb, { minLength: 1, maxLength: 24 }),
      fc.constantFrom("", ".", "!", "?"),
      fc.option(markerSentenceArb, { nil: undefined }),
    )
    .map(([tokens, end, rawSecond]) => {
      // A second sentence only exists when the first one ends with . ! or ?
      const second = end ? rawSecond : undefined;
      return {
        first: tokens.join(" "),
        tokens,
        text: `${tokens.join(" ")}${end}${second ? ` ${second}` : ""}`,
        second,
      };
    });

  it("promised appears only when it passes the safe-phrase rule, otherwise the generic sentence appears", () => {
    fc.assert(
      fc.property(promisedArb, (p) => {
        const safe =
          p.tokens.length <= 20 &&
          !p.tokens.some((t) => PRONOUNS.includes(t) || PROMISE_FORMS.includes(t));
        const { body } = draftFromTemplate({ name: "Ana Ruiz", promised: p.text }, "sending_promise");
        if (safe) {
          expect(body).toContain(`As promised, I am sending my ${p.first}.`);
        } else {
          expect(body).toContain("I am following up on what I promised.");
          expect(body).not.toContain("As promised");
          for (const t of p.tokens) if (t.startsWith("qx")) expect(body).not.toContain(t);
        }
        // Only the first sentence is ever used.
        if (p.second) expect(body).not.toContain(stem(p.second));
        // No doubled end punctuation after the phrase.
        expect(body).not.toMatch(/[.!?]{2}/);
      }),
      RUNS,
    );
  });

  it("promiseDetail always appears and wins over promised", () => {
    fc.assert(
      fc.property(
        fc.array(fc.oneof(markerArb, fc.constantFrom(...PRONOUNS), fc.constantFrom(...PROMISE_FORMS)), { minLength: 1, maxLength: 20 }),
        fc.option(markerTextArb, { nil: undefined }),
        (tokens, promised) => {
          const detail = tokens.join(" ");
          const { body } = draftFromTemplate({ name: "Ana Ruiz", promised, promiseDetail: `${detail}.` }, "sending_promise");
          expect(body).toContain(`As promised, I am sending my ${detail}.`);
          if (promised) expect(body).not.toContain(stem(sentencesOf(promised)[0]));
        },
      ),
      RUNS,
    );
  });

  it("no quotation mark is added around any card text", () => {
    fc.assert(
      fc.property(factsWithGapsArb(nameArb), toneArb, (facts, tone) => {
        const { body } = draftFromTemplate(facts, tone);
        // Only the name, institution and field can bring a quotation mark in; notes, offered,
        // promised, occasion and promiseDetail never do.
        const allowed = `${facts.name}${facts.institution ?? ""}${facts.field ?? ""}`.split('"').length - 1;
        expect(body.split('"').length - 1).toBeLessThanOrEqual(allowed);
      }),
      RUNS,
    );
  });

  it("an occasion or promise detail that contains a quotation mark is still never wrapped in quotes", () => {
    const d = draftFromTemplate({ name: "Ana Ruiz", promiseDetail: 'the "final" draft' }, "sending_promise");
    expect(d.body).toContain("As promised, I am sending the 'final' draft.");
    expect(d.body).not.toContain('"');
  });

  it("long run-on promised text with no full stops falls back to the generic sentence", () => {
    const runOn = Array.from({ length: 80 }, (_, i) => `word${i}`).join(" ");
    for (const tone of TONES) {
      const { body } = draftFromTemplate({ name: "Ana Ruiz", notes: runOn, promised: runOn, offered: runOn }, tone);
      expect(body).not.toContain("word30");
      expect(body).not.toContain("word0");
      expect(countWords(body)).toBeLessThanOrEqual(119);
    }
  });

  it("a promised phrase of exactly 20 words is used, 21 words is not", () => {
    const w = (n: number) => Array.from({ length: n }, (_, i) => `item${i}`).join(" ");
    const ok = draftFromTemplate({ name: "Ana Ruiz", promised: `${w(20)}.` }, "sending_promise").body;
    expect(ok).toContain(`As promised, I am sending my ${w(20)}.`);
    const long = draftFromTemplate({ name: "Ana Ruiz", promised: `${w(21)}.` }, "sending_promise").body;
    expect(long).toContain("I am following up on what I promised.");
    expect(long).not.toContain("item0");
  });
});

// ---------- Examples for the rewritten drafter ----------

describe("Feature: resurrect, template drafter does not repeat private card text", () => {
  // Validates: Requirements 4.3, 4.4, 4.5, 5.3, 5.4, 5.5
  const base: CardFacts = { name: "Dr. Amara Okafor" };

  it("third-person notes never appear, and 'her work' is never said to her", () => {
    for (const tone of TONES) {
      const { body } = draftFromTemplate(
        { ...base, notes: "We talked about her work on 19th-century archives.", occasion: "the grant award", promiseDetail: "my notes" },
        tone,
      );
      expect(body).not.toContain("her work");
      expect(body).not.toContain("19th-century");
      expect(body).not.toContain("We talked about");
      expect(body).not.toContain("conversation");
    }
  });

  it("offered text never appears; Quick check-in thanks for the offer without quotes", () => {
    const facts = { ...base, offered: "She offered to introduce me to a colleague." };
    const quick = draftFromTemplate(facts, "quick_check_in").body;
    expect(quick).not.toContain("introduce");
    expect(quick).not.toContain("She offered");
    expect(quick).toContain("Thank you again for your offer.");
    expect(quick).not.toContain('"');
  });

  it("promised 'the dataset' gives 'As promised, I am sending the dataset.'", () => {
    const { body } = draftFromTemplate({ ...base, promised: "the dataset" }, "sending_promise");
    expect(body).toContain("As promised, I am sending the dataset.");
  });

  it("a bare noun gets 'my': promised 'resume' gives 'As promised, I am sending my resume.'", () => {
    const { body } = draftFromTemplate({ ...base, promised: "resume" }, "sending_promise");
    expect(body).toContain("As promised, I am sending my resume.");
    expect(body).not.toContain("what I promised:");
  });

  it("a leading verb the person typed is dropped: 'send the paper' gives 'sending the paper'", () => {
    const { body } = draftFromTemplate({ ...base, promised: "send the paper" }, "sending_promise");
    expect(body).toContain("As promised, I am sending the paper.");
  });

  it("the founder's Keanu card gives a natural draft with no invented conversation line", () => {
    const { body } = draftFromTemplate(
      { name: "Keanu Reeves", roleType: "target_company", institution: "UCLA", field: "Criminal Justice", whereMet: "Conference", notes: "Follow up quicker with copy of resume", promised: "resume" },
      "sending_promise",
    );
    expect(body).toBe("Dear Keanu,\n\nAs promised, I am sending my resume. I would be glad to hear your thoughts.\n\nWishing you all the best.");
  });

  it("a trailing full stop on promised is not doubled", () => {
    const { body } = draftFromTemplate({ ...base, promised: "the dataset." }, "sending_promise");
    expect(body).toContain("As promised, I am sending the dataset.");
    expect(body).not.toContain("..");
  });

  it("promised 'I promised to send her my notes.' gives the generic sentence", () => {
    const { body } = draftFromTemplate({ ...base, promised: "I promised to send her my notes." }, "sending_promise");
    expect(body).toContain("I am following up on what I promised.");
    expect(body).not.toContain("send her");
    expect(body).not.toContain("my notes");
  });

  it("promised that names the contact in the third person is not repeated", () => {
    const { body } = draftFromTemplate({ ...base, promised: "send them the survey data" }, "sending_promise");
    expect(body).not.toContain("survey data");
  });

  it("promiseDetail 'my archive notes' gives 'As promised, I am sending my archive notes.' and beats promised", () => {
    const { body } = draftFromTemplate(
      { ...base, promised: "the dataset", promiseDetail: "my archive notes" },
      "sending_promise",
    );
    expect(body).toContain("As promised, I am sending my archive notes.");
    expect(body).not.toContain("the dataset");
  });

  it("occasion 'the grant award' still gives 'Congratulations on the grant award!'", () => {
    const { body } = draftFromTemplate({ ...base, occasion: "the grant award" }, "congratulations");
    expect(body).toContain("Congratulations on the grant award!");
  });

  it("the full card gives three clean drafts with no quotation marks", () => {
    const full: CardFacts = {
      ...base,
      institution: "Example University",
      field: "history of science",
      notes: "We talked about her work on 19th-century archives and the postdoc she mentioned.",
      promised: "I promised to send her my archive finding notes.",
      offered: "She offered to introduce me to a colleague.",
      occasion: "the grant award",
    };
    for (const tone of TONES) {
      const { body } = draftFromTemplate(full, tone);
      expect(body).not.toContain('"');
      expect(body).not.toMatch(/\b(her|she)\b/i);
    }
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
