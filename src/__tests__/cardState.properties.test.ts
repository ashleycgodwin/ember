/**
 * Property-based tests for getCardState.
 *
 * Instead of checking a handful of hand-picked examples, fast-check invents
 * hundreds of random cards, thresholds and dates for each property and tries
 * to find one that breaks the rule. If it does, it shrinks the failure down to
 * the smallest example so it is easy to read.
 *
 * These rules hold no matter where the band edges are, so they stay valid
 * if the card-decay spec changes the exact percentages.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as fc from "fast-check";
import { getCardState } from "@/lib/aging";
import {
  contactsStore,
  createContact,
  loadContacts,
  logInteraction,
  todayISO,
} from "@/lib/contacts";
import { DEFAULT_THRESHOLDS } from "@/lib/thresholds";
import {
  ROLE_TYPES,
  RECRUITER_MODES,
  type CardState,
  type Contact,
  type RoleType,
} from "@/types/contact";
import type { ThresholdConfig } from "@/types/settings";
import { installMemoryStorage } from "./memoryStorage";

const NUM_RUNS = 500;

/** Warmest to coolest. A bigger number means a cooler card. */
const COOLNESS: Record<CardState, number> = {
  glowing: 0,
  warm: 1,
  cooling: 2,
  smoldering: 3,
  ash: 4,
};
const ALL_STATES = Object.keys(COOLNESS) as CardState[];
const coolness = (state: CardState) => COOLNESS[state];

// ─── Random inputs ───────────────────────────────────────────────────────────

/** A threshold in days, within what Settings allows (1 to 3650) */
const thresholdDays = fc.integer({ min: 1, max: 3650 });

/** A calendar date as YYYY-MM-DD, counted from a fixed starting day */
const dayNumber = fc.integer({ min: 0, max: 4000 });
const isoDay = (n: number) =>
  new Date(Date.UTC(2015, 0, 1 + n)).toISOString().slice(0, 10);
/** "Today" is built from local calendar parts, the same way the app reads it */
const dayAsToday = (n: number) => new Date(2015, 0, 1 + n, 12, 0, 0);

/** A date as YYYY-MM-DD using the local calendar, like the app's todayISO() */
const localISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const roleTypeArb: fc.Arbitrary<RoleType> = fc.constantFrom(...ROLE_TYPES);
const recruiterModeArb = fc.constantFrom(...RECRUITER_MODES);

const configArb: fc.Arbitrary<ThresholdConfig> = fc.record({
  advisor_pi: thresholdDays,
  committee_member: thresholdDays,
  mentor: thresholdDays,
  target_company: thresholdDays,
  hiring_manager_recruiter_active: thresholdDays,
  hiring_manager_recruiter_maintaining: thresholdDays,
  collaborator: thresholdDays,
  letter_writer: thresholdDays,
  conference_contact: thresholdDays,
});

function makeCard(
  roleType: RoleType,
  lastContactDate: string,
  thresholdOverride?: number
): Contact {
  return {
    id: "card-1",
    name: "Test Person",
    roleType,
    recruiterMode: roleType === "hiring_manager_recruiter" ? "active" : undefined,
    lastContactDate,
    thresholdOverride,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

// ─── Property 1 ──────────────────────────────────────────────────────────────

describe("Property 1: a card never gets warmer as days pass without contact", () => {
  it("with a custom threshold on the card", () => {
    fc.assert(
      fc.property(
        roleTypeArb,
        thresholdDays,
        dayNumber,
        fc.nat({ max: 8000 }),
        fc.nat({ max: 8000 }),
        (role, T, last, a, b) => {
          const [earlier, later] = a <= b ? [a, b] : [b, a];
          const card = makeCard(role, isoDay(last), T);
          const before = getCardState(card, DEFAULT_THRESHOLDS, dayAsToday(last + earlier));
          const after = getCardState(card, DEFAULT_THRESHOLDS, dayAsToday(last + later));
          return coolness(after) >= coolness(before);
        }
      ),
      { numRuns: NUM_RUNS }
    );
  });

  it("with the role's default threshold from Settings", () => {
    fc.assert(
      fc.property(
        configArb,
        roleTypeArb,
        recruiterModeArb,
        dayNumber,
        fc.nat({ max: 8000 }),
        fc.nat({ max: 8000 }),
        (config, role, mode, last, a, b) => {
          const [earlier, later] = a <= b ? [a, b] : [b, a];
          const card = { ...makeCard(role, isoDay(last)), recruiterMode: mode };
          const before = getCardState(card, config, dayAsToday(last + earlier));
          const after = getCardState(card, config, dayAsToday(last + later));
          return coolness(after) >= coolness(before);
        }
      ),
      { numRuns: NUM_RUNS }
    );
  });

  it("walking forward one day at a time only ever cools, never warms", () => {
    fc.assert(
      fc.property(roleTypeArb, thresholdDays, dayNumber, (role, T, last) => {
        const card = makeCard(role, isoDay(last), T);
        let previous = coolness(getCardState(card, DEFAULT_THRESHOLDS, dayAsToday(last)));
        const walkLength = Math.min(T * 4 + 5, 400);
        for (let day = 1; day <= walkLength; day++) {
          const now = coolness(getCardState(card, DEFAULT_THRESHOLDS, dayAsToday(last + day)));
          if (now < previous) return false;
          previous = now;
        }
        return true;
      }),
      { numRuns: 200 }
    );
  });
});

// ─── Property 2 ──────────────────────────────────────────────────────────────

describe("Property 2: logging a contact always returns the card to Glowing", () => {
  beforeEach(() => {
    installMemoryStorage();
    contactsStore.invalidate();
    // Freeze the clock so a test running across midnight can't change the answer
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 7, 12, 0, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("whatever state the card was in, logging makes it Glowing", () => {
    fc.assert(
      fc.property(
        roleTypeArb,
        fc.option(thresholdDays, { nil: undefined }),
        fc.integer({ min: 0, max: 20000 }), // from today back to ~55 years ago
        (role, override, daysAgo) => {
          window.localStorage.clear();
          contactsStore.invalidate();

          const lastContact = new Date(2026, 10, 7 - daysAgo);
          const saved = createContact({
            name: "Test Person",
            roleType: role,
            recruiterMode: role === "hiring_manager_recruiter" ? "maintaining" : undefined,
            lastContactDate: localISO(lastContact),
            thresholdOverride: override,
          });

          const rekindled = logInteraction(saved.id);
          if (!rekindled) return false;

          const stored = loadContacts().find((c) => c.id === saved.id);
          return (
            rekindled.lastContactDate === todayISO() &&
            stored?.lastContactDate === todayISO() &&
            getCardState(rekindled, DEFAULT_THRESHOLDS, new Date()) === "glowing"
          );
        }
      ),
      { numRuns: NUM_RUNS }
    );
  });

  it("a card last contacted today is Glowing for every possible threshold", () => {
    fc.assert(
      fc.property(roleTypeArb, thresholdDays, dayNumber, (role, T, today) => {
        const card = makeCard(role, isoDay(today), T);
        return getCardState(card, DEFAULT_THRESHOLDS, dayAsToday(today)) === "glowing";
      }),
      { numRuns: NUM_RUNS }
    );
  });
});

// ─── Property 3 ──────────────────────────────────────────────────────────────

describe("Property 3: every card is in exactly one state", () => {
  /** Dates that are normal, in the future, or complete nonsense */
  const anyDateText = fc.oneof(
    dayNumber.map(isoDay),
    fc.constant("2099-12-31"),
    fc.constant(""),
    fc.constant("not a date"),
    fc.string({ maxLength: 12 })
  );

  it("always answers with one, and only one, of the five states", () => {
    fc.assert(
      fc.property(
        configArb,
        roleTypeArb,
        recruiterModeArb,
        fc.option(fc.integer({ min: -50, max: 5000 }), { nil: undefined }),
        anyDateText,
        dayNumber,
        (config, role, mode, override, last, today) => {
          const card = { ...makeCard(role, last, override), recruiterMode: mode };
          const state = getCardState(card, config, dayAsToday(today));
          return (
            typeof state === "string" &&
            ALL_STATES.filter((candidate) => candidate === state).length === 1
          );
        }
      ),
      { numRuns: NUM_RUNS }
    );
  });

  it("gives the same answer every time and never changes the card it was given", () => {
    fc.assert(
      fc.property(
        configArb,
        roleTypeArb,
        thresholdDays,
        dayNumber,
        dayNumber,
        (config, role, T, last, today) => {
          const card = makeCard(role, isoDay(last), T);
          const snapshot = JSON.stringify(card);
          const configSnapshot = JSON.stringify(config);
          const first = getCardState(card, config, dayAsToday(today));
          const second = getCardState(card, config, dayAsToday(today));
          return (
            first === second &&
            JSON.stringify(card) === snapshot &&
            JSON.stringify(config) === configSnapshot
          );
        }
      ),
      { numRuns: NUM_RUNS }
    );
  });

  it("every one of the five states can actually be reached", () => {
    const seen = new Set<CardState>();
    for (let days = 0; days <= 100; days++) {
      seen.add(getCardState(makeCard("advisor_pi", isoDay(0), 14), DEFAULT_THRESHOLDS, dayAsToday(days)));
    }
    expect([...seen].sort()).toEqual([...ALL_STATES].sort());
  });
});

// ─── Property 4 ──────────────────────────────────────────────────────────────

describe("Property 4: a shorter threshold never makes a card warmer than a longer one", () => {
  it("custom thresholds on the same card and the same dates", () => {
    fc.assert(
      fc.property(
        roleTypeArb,
        thresholdDays,
        thresholdDays,
        dayNumber,
        fc.nat({ max: 8000 }),
        (role, x, y, last, elapsed) => {
          const [shorter, longer] = x <= y ? [x, y] : [y, x];
          const today = dayAsToday(last + elapsed);
          const withShort = getCardState(makeCard(role, isoDay(last), shorter), DEFAULT_THRESHOLDS, today);
          const withLong = getCardState(makeCard(role, isoDay(last), longer), DEFAULT_THRESHOLDS, today);
          return coolness(withShort) >= coolness(withLong);
        }
      ),
      { numRuns: NUM_RUNS }
    );
  });

  it("changing the role's default in Settings behaves the same way", () => {
    fc.assert(
      fc.property(
        configArb,
        roleTypeArb,
        thresholdDays,
        thresholdDays,
        dayNumber,
        fc.nat({ max: 8000 }),
        (config, role, x, y, last, elapsed) => {
          const [shorter, longer] = x <= y ? [x, y] : [y, x];
          const key: keyof ThresholdConfig =
            role === "hiring_manager_recruiter" ? "hiring_manager_recruiter_active" : role;
          const card = makeCard(role, isoDay(last));
          const today = dayAsToday(last + elapsed);
          const withShort = getCardState(card, { ...config, [key]: shorter }, today);
          const withLong = getCardState(card, { ...config, [key]: longer }, today);
          return coolness(withShort) >= coolness(withLong);
        }
      ),
      { numRuns: NUM_RUNS }
    );
  });
});
