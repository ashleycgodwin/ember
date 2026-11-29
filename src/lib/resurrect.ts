import type { CardState, Contact } from "@/types/contact";
import type { CardFacts } from "@/types/resurrect";

/**
 * Client-safe helpers for Resurrect. Pure: no clock, storage or network, and
 * nothing here changes its input. Do NOT import "server-only" here.
 */

/** Longest mailto link we hand to an email app (Requirement 15.7). */
export const MAILTO_MAX_LENGTH = 1800;

/** Longest "where we met" we send for drafting. */
export const WHERE_MET_MAX_LENGTH = 200;

/** Longest saved fact we send for drafting (notes, promised, offered). */
export const FACT_MAX_LENGTH = 1000;

/**
 * Which card states offer Resurrect. Written as an exhaustive switch so a new
 * state added later fails type-checking until it is decided here.
 */
export function isResurrectable(state: CardState): boolean {
  switch (state) {
    case "cooling":
    case "smoldering":
    case "ash":
      return true;
    case "glowing":
    case "warm":
      return false;
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
}

/** Cut to `max` UTF-16 units, dropping a trailing lone high surrogate so an emoji is never split. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

function clipOptional(text: string | undefined): string | undefined {
  return text === undefined ? undefined : clip(text, FACT_MAX_LENGTH);
}

/** Build the facts sent for drafting from a saved card plus the one-off extras. */
export function factsFromContact(
  contact: Contact,
  extras: Pick<CardFacts, "occasion" | "promiseDetail"> = {},
): CardFacts {
  return {
    name: contact.name,
    institution: contact.institution,
    field: contact.field,
    whereMet:
      contact.whereMet === undefined ? undefined : clip(contact.whereMet, WHERE_MET_MAX_LENGTH),
    roleType: contact.roleType,
    recruiterMode:
      contact.roleType === "hiring_manager_recruiter" ? contact.recruiterMode : undefined,
    notes: clipOptional(contact.notes),
    promised: clipOptional(contact.promised),
    offered: clipOptional(contact.offered),
    occasion: extras.occasion,
    promiseDetail: extras.promiseDetail,
  };
}

/** Replace each lone surrogate with U+FFFD, so encoding cannot throw. Uses the built-in when present. */
function wellFormed(text: string): string {
  const native = (text as string & { toWellFormed?: () => string }).toWellFormed;
  if (typeof native === "function") return native.call(text);
  return text.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    "\uFFFD",
  );
}

/** Every line break (\r\n, \n or \r) becomes \r\n exactly once. */
function crlf(text: string): string {
  return text.replace(/\r\n|\r|\n/g, "\r\n");
}

/** A mailto link with an empty To address; the person adds the recipient in their email app. */
export function buildMailto(subject: string, body: string): string {
  const s = encodeURIComponent(crlf(wellFormed(subject)));
  const b = encodeURIComponent(crlf(wellFormed(body)));
  return "mailto:?subject=" + s + "&body=" + b;
}

export function isMailtoTooLong(url: string): boolean {
  return url.length > MAILTO_MAX_LENGTH;
}

export function buildCopyText(subject: string, body: string): string {
  return subject + "\n\n" + body;
}
