import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { buildCopyText, buildMailto } from "@/lib/resurrect";

/**
 * Feature: resurrect, Property 10: Mailto and clipboard text round-trip the exact subject and body
 *
 * **Validates: Requirements 14.2, 15.2, 15.4, 19.10**
 */

// Text that mixes tricky pieces with arbitrary UTF-16 units (so lone surrogates occur).
const piece = fc.oneof(
  fc.constantFrom(
    "é", "ü", "ñ", "Ångström", "日本語", "😀", "🔥", "👩‍🔬",
    "&", "?", "%", "%0D%0A", "=", "#", "+", " ", '"', "'", "\n", "\r\n", "\r",
    "subject=", "&body=", "\uD83D", "\uDE00",
  ),
  fc.integer({ min: 0, max: 0xffff }).map((n) => String.fromCharCode(n)),
  fc.string({ maxLength: 8 }),
);
const text = fc.array(piece, { maxLength: 40 }).map((parts) => parts.join(""));

/** What the helper documents: lone surrogates become U+FFFD, every line break becomes CRLF. */
function normalise(s: string): string {
  const wellFormed = s.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    "\uFFFD",
  );
  return wellFormed.replace(/\r\n|\r|\n/g, "\r\n");
}

/** Read the link the way an email app does. */
function decode(url: string): { to: string; subject: string; body: string } {
  expect(url.startsWith("mailto:")).toBe(true);
  const rest = url.slice("mailto:".length);
  const q = rest.indexOf("?");
  const to = rest.slice(0, q);
  const params = new Map<string, string>();
  for (const pair of rest.slice(q + 1).split("&")) {
    const eq = pair.indexOf("=");
    params.set(pair.slice(0, eq), decodeURIComponent(pair.slice(eq + 1)));
  }
  return { to, subject: params.get("subject") ?? "", body: params.get("body") ?? "" };
}

describe("Feature: resurrect, Property 10: Mailto and clipboard text round-trip the exact subject and body", () => {
  it("decoding the mailto link returns the subject and body (after documented normalisation), with an empty To", () => {
    fc.assert(
      fc.property(text, text, (subject, body) => {
        const d = decode(buildMailto(subject, body));
        expect(d.to).toBe("");
        expect(d.subject).toBe(normalise(subject));
        expect(d.body).toBe(normalise(body));
      }),
      { numRuns: 200 },
    );
  });

  it("the copy text is always subject + blank line + body", () => {
    fc.assert(
      fc.property(text, text, (subject, body) => {
        expect(buildCopyText(subject, body)).toBe(subject + "\n\n" + body);
      }),
      { numRuns: 200 },
    );
  });
});
