import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { resolveTone, HINTS } from "@/lib/resurrectTemplate";
import type { CardFacts, Tone } from "@/types/resurrect";

/**
 * Feature: resurrect, Property 6: Tone hint selection matches the resolution rules
 *
 * Expected values come from the design and Requirements 5.1 and 5.2:
 * - "Sending what I promised" with no saved promise and no promise detail
 *   -> hint no_promise.
 * - "Congratulations" with no occasion -> hint no_occasion.
 * - Anything else -> no hint and the tone is unchanged.
 * When a hint applies, the draft is written as a Quick check-in.
 *
 * **Validates: Requirements 4.6, 4.7, 5.1, 5.2**
 */

const tones = fc.constantFrom<Tone>("quick_check_in", "congratulations", "sending_promise");

// "Absent" means missing or empty. "Present" means real text.
const optionalText = fc.oneof(
  fc.constant(undefined),
  fc.constant(""),
  fc.string({ minLength: 1, maxLength: 60 }).filter((s) => s.trim().length > 0),
);

const facts = fc.record(
  {
    name: fc.constantFrom("Dr. Amara Okafor", "Priya Raman", "Prof. Lena Hartmann"),
    institution: optionalText,
    field: optionalText,
    notes: optionalText,
    promised: optionalText,
    offered: optionalText,
    occasion: optionalText,
    promiseDetail: optionalText,
  },
  { requiredKeys: ["name"] },
) as fc.Arbitrary<CardFacts>;

const absent = (v: string | undefined) => v === undefined || v === "";

describe("Feature: resurrect, Property 6: Tone hint selection matches the resolution rules", () => {
  it("picks the hint and tone exactly as the rules say", () => {
    fc.assert(
      fc.property(tones, facts, (tone, f) => {
        const noPromise =
          tone === "sending_promise" && absent(f.promised) && absent(f.promiseDetail);
        const noOccasion = tone === "congratulations" && absent(f.occasion);

        const result = resolveTone(tone, f);

        if (noPromise) {
          expect(result).toEqual({ effectiveTone: "quick_check_in", hint: "no_promise" });
        } else if (noOccasion) {
          expect(result).toEqual({ effectiveTone: "quick_check_in", hint: "no_occasion" });
        } else {
          expect(result).toEqual({ effectiveTone: tone, hint: null });
        }
      }),
      { numRuns: 300 },
    );
  });

  it("a saved promise or a promise detail alone is enough to keep the tone", () => {
    fc.assert(
      fc.property(
        facts,
        fc.constantFrom("promised", "promiseDetail"),
        fc.string({ minLength: 1, maxLength: 40 }).filter((s) => s.trim().length > 0),
        (f, key, text) => {
          const withPromise = { ...f, promised: undefined, promiseDetail: undefined, [key]: text };
          expect(resolveTone("sending_promise", withPromise)).toEqual({
            effectiveTone: "sending_promise",
            hint: null,
          });
        },
      ),
      { numRuns: 100 },
    );
  });

  it("does not change the facts it is given", () => {
    fc.assert(
      fc.property(tones, facts, (tone, f) => {
        const before = JSON.stringify(f);
        resolveTone(tone, f);
        expect(JSON.stringify(f)).toBe(before);
      }),
      { numRuns: 100 },
    );
  });

  it("has the exact hint wording from Requirements 5.1 and 5.2", () => {
    expect(HINTS.no_promise).toBe(
      "No promise is saved on this card yet. Add one below or edit the card, and this draft will get more specific.",
    );
    expect(HINTS.no_occasion).toBe(
      "Tell Ember what you are celebrating and the draft will mention it.",
    );
  });
});
