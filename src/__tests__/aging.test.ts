import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { getCardState, daysSinceContact } from "@/lib/aging";
import { DEFAULT_THRESHOLDS } from "@/lib/thresholds";
import type { Contact } from "@/types/contact";

// A fixed "today" so tests never depend on the real clock
const TODAY = new Date(2026, 10, 7); // 7 Nov 2026

function isoDaysAgo(days: number): string {
  return new Date(Date.UTC(2026, 10, 7) - days * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

function contact(overrides: Partial<Contact> = {}): Contact {
  return {
    id: "c1",
    name: "Test Person",
    roleType: "advisor_pi", // 14 days by default
    lastContactDate: isoDaysAgo(0),
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("daysSinceContact", () => {
  it("counts whole calendar days", () => {
    expect(daysSinceContact(isoDaysAgo(0), TODAY)).toBe(0);
    expect(daysSinceContact(isoDaysAgo(1), TODAY)).toBe(1);
    expect(daysSinceContact(isoDaysAgo(45), TODAY)).toBe(45);
  });

  it("treats a future date as 0 days", () => {
    expect(daysSinceContact("2027-01-01", TODAY)).toBe(0);
  });

  it("treats an unreadable date as 0 days", () => {
    expect(daysSinceContact("not a date", TODAY)).toBe(0);
  });
});

describe("getCardState: acceptance criteria from REQ-3.1", () => {
  const at = (days: number, overrides: Partial<Contact> = {}) =>
    getCardState(
      contact({ lastContactDate: isoDaysAgo(days), ...overrides }),
      DEFAULT_THRESHOLDS,
      TODAY
    );

  it("threshold 14: 6 days → glowing", () => expect(at(6)).toBe("glowing"));
  it("threshold 14: 10 days → warm", () => expect(at(10)).toBe("warm"));
  it("threshold 14: 20 days → cooling", () => expect(at(20)).toBe("cooling"));
  it("threshold 14: 35 days → smoldering", () => expect(at(35)).toBe("smoldering"));
  it("threshold 14: 50 days → ash", () => expect(at(50)).toBe("ash"));

  it("threshold 30: 20 days → warm", () => {
    expect(at(20, { roleType: "mentor" })).toBe("warm");
  });

  it("lands exactly on the band edges", () => {
    expect(at(6)).toBe("glowing"); // just under T/2 (7)
    expect(at(7)).toBe("warm"); // T/2
    expect(at(14)).toBe("cooling"); // T
    expect(at(28)).toBe("smoldering"); // 2T
    expect(at(42)).toBe("ash"); // 3T
  });
});

describe("getCardState: Property 3, every day lands in exactly the right band", () => {
  it("matches the band boundaries for any threshold and any number of days", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 365 }),
        fc.integer({ min: 0, max: 2000 }),
        (T, days) => {
          const state = getCardState(
            contact({ thresholdOverride: T, lastContactDate: isoDaysAgo(days) }),
            DEFAULT_THRESHOLDS,
            TODAY
          );
          const expected =
            days < T * 0.5
              ? "glowing"
              : days < T
                ? "warm"
                : days < T * 2
                  ? "cooling"
                  : days < T * 3
                    ? "smoldering"
                    : "ash";
          return state === expected;
        }
      )
    );
  });
});
