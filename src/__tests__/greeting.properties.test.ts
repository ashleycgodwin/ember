import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { greetingFor } from "@/lib/resurrectTemplate";

/**
 * Feature: resurrect, Property 5: Greeting follows the title rule
 *
 * Expected values come from the requirements (4.6, 4.7), not the implementation:
 * - If the first word of the name is one of Dr., Prof., Professor, Mr., Ms.,
 *   Mx., Mrs. (any letter case), the greeting is "Dear <that title as typed>
 *   <last word of the name>,".
 * - Otherwise it is "Dear <first word of the name>,".
 *
 * **Validates: Requirements 4.6, 4.7**
 */

const TITLE_LIST = ["Dr.", "Prof.", "Professor", "Mr.", "Ms.", "Mx.", "Mrs."];

// Same list, ignoring case and the full stop, used only to keep non-title
// first words from accidentally being titles.
const TITLE_STEMS = new Set(["dr", "prof", "professor", "mr", "ms", "mx", "mrs"]);

const NAME_CHARS = "abcdefghijklmnopqrstuvwxyzÁÉÍÓÚÅÖÜáéíóúñçøåöüßŁłŠšŽž'-ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const plainWord = fc
  .array(fc.constantFrom(...NAME_CHARS.split("")), { minLength: 1, maxLength: 12 })
  .map((chars) => chars.join(""));

const nonTitleWord = plainWord.filter(
  (w) => !TITLE_STEMS.has(w.toLowerCase().replace(/\.+$/, "")),
);

/** A title in a random letter case, such as "dR." or "PROFESSOR". */
const titleAsTyped = fc
  .tuple(
    fc.constantFrom(...TITLE_LIST),
    fc.array(fc.boolean(), { minLength: 12, maxLength: 12 }),
  )
  .map(([title, flips]) =>
    title
      .split("")
      .map((c, i) => (flips[i] ? c.toUpperCase() : c.toLowerCase()))
      .join(""),
  );

const separator = fc.constantFrom(" ", "  ", "\t", " \n ");

function join(words: string[], seps: string[]): string {
  return words.map((w, i) => (i === 0 ? w : seps[i % seps.length] + w)).join("");
}

describe("Feature: resurrect, Property 5: Greeting follows the title rule", () => {
  it("uses the title and the last word when the name starts with a title", () => {
    fc.assert(
      fc.property(
        titleAsTyped,
        fc.array(plainWord, { minLength: 1, maxLength: 4 }),
        fc.array(separator, { minLength: 1, maxLength: 4 }),
        (title, rest, seps) => {
          const name = join([title, ...rest], seps);
          expect(greetingFor(name)).toBe(`Dear ${title} ${rest[rest.length - 1]},`);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("uses the first word when the name does not start with a title", () => {
    fc.assert(
      fc.property(
        nonTitleWord,
        fc.array(plainWord, { minLength: 0, maxLength: 4 }),
        fc.array(separator, { minLength: 1, maxLength: 4 }),
        (first, rest, seps) => {
          const name = join([first, ...rest], seps);
          expect(greetingFor(name)).toBe(`Dear ${first},`);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("does not treat a title that is not the first word as a title", () => {
    fc.assert(
      fc.property(nonTitleWord, titleAsTyped, plainWord, (first, title, last) => {
        expect(greetingFor(`${first} ${title} ${last}`)).toBe(`Dear ${first},`);
      }),
      { numRuns: 100 },
    );
  });

  it("matches the examples from the requirements", () => {
    expect(greetingFor("Dr. Amara Okafor")).toBe("Dear Dr. Okafor,");
    expect(greetingFor("prof. Lena Hartmann")).toBe("Dear prof. Hartmann,");
    expect(greetingFor("Priya Raman")).toBe("Dear Priya,");
  });
});
