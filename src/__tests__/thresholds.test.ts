import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import {
  DEFAULT_THRESHOLDS,
  THRESHOLD_FIELDS,
  getActiveThreshold,
  getRoleThreshold,
  isValidThresholdDays,
} from "@/lib/thresholds";
import { ROLE_TYPES, type Contact, type RoleType } from "@/types/contact";
import type { ThresholdConfig } from "@/types/settings";

function contact(overrides: Partial<Contact> = {}): Contact {
  return {
    id: "c1",
    name: "Test Person",
    roleType: "advisor_pi",
    lastContactDate: "2026-11-07",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("default thresholds (REQ-2.1 / REQ-2.2)", () => {
  const expected: Array<[RoleType, "active" | "maintaining" | undefined, number]> = [
    ["advisor_pi", undefined, 14],
    ["committee_member", undefined, 30],
    ["mentor", undefined, 30],
    ["target_company", undefined, 30],
    ["hiring_manager_recruiter", "active", 7],
    ["hiring_manager_recruiter", "maintaining", 45],
    ["collaborator", undefined, 45],
    ["letter_writer", undefined, 60],
    ["conference_contact", undefined, 90],
  ];

  it.each(expected)("%s (%s) defaults to %i days", (role, mode, days) => {
    expect(getRoleThreshold(role, mode, DEFAULT_THRESHOLDS)).toBe(days);
  });

  it("Settings lists exactly 9 rows, one per config key", () => {
    expect(THRESHOLD_FIELDS).toHaveLength(9);
    expect(THRESHOLD_FIELDS.map((f) => f.key).sort()).toEqual(
      Object.keys(DEFAULT_THRESHOLDS).sort()
    );
  });

  it("the role dropdown has the eight role types in the agreed order", () => {
    expect(ROLE_TYPES).toEqual([
      "advisor_pi",
      "committee_member",
      "mentor",
      "target_company",
      "hiring_manager_recruiter",
      "collaborator",
      "letter_writer",
      "conference_contact",
    ]);
  });
});

describe("Property 2: active threshold priority (REQ-2.3, REQ-9.4)", () => {
  const configArb = fc.record({
    advisor_pi: fc.integer({ min: 1, max: 365 }),
    committee_member: fc.integer({ min: 1, max: 365 }),
    mentor: fc.integer({ min: 1, max: 365 }),
    target_company: fc.integer({ min: 1, max: 365 }),
    hiring_manager_recruiter_active: fc.integer({ min: 1, max: 365 }),
    hiring_manager_recruiter_maintaining: fc.integer({ min: 1, max: 365 }),
    collaborator: fc.integer({ min: 1, max: 365 }),
    letter_writer: fc.integer({ min: 1, max: 365 }),
    conference_contact: fc.integer({ min: 1, max: 365 }),
  }) as fc.Arbitrary<ThresholdConfig>;

  it("a card override always wins", () => {
    fc.assert(
      fc.property(
        configArb,
        fc.constantFrom(...ROLE_TYPES),
        fc.integer({ min: 1, max: 365 }),
        (config, roleType, override) => {
          const c = contact({
            roleType,
            recruiterMode:
              roleType === "hiring_manager_recruiter" ? "active" : undefined,
            thresholdOverride: override,
          });
          return getActiveThreshold(c, config) === override;
        }
      )
    );
  });

  it("with no override, the global setting is used", () => {
    fc.assert(
      fc.property(configArb, fc.constantFrom(...ROLE_TYPES), (config, roleType) => {
        const recruiterMode =
          roleType === "hiring_manager_recruiter" ? "maintaining" : undefined;
        const c = contact({ roleType, recruiterMode });
        return (
          getActiveThreshold(c, config) ===
          getRoleThreshold(roleType, recruiterMode, config)
        );
      })
    );
  });

  it("changing the global default changes cards that have no override", () => {
    const changed = { ...DEFAULT_THRESHOLDS, collaborator: 20 };
    expect(getActiveThreshold(contact({ roleType: "collaborator" }), changed)).toBe(20);
    expect(
      getActiveThreshold(
        contact({ roleType: "collaborator", thresholdOverride: 10 }),
        changed
      )
    ).toBe(10);
  });
});

describe("isValidThresholdDays", () => {
  it("accepts whole numbers from 1 to 3650", () => {
    expect(isValidThresholdDays(1)).toBe(true);
    expect(isValidThresholdDays(3650)).toBe(true);
  });
  it("rejects zero, negatives, decimals and huge numbers", () => {
    expect(isValidThresholdDays(0)).toBe(false);
    expect(isValidThresholdDays(-5)).toBe(false);
    expect(isValidThresholdDays(2.5)).toBe(false);
    expect(isValidThresholdDays(3651)).toBe(false);
    expect(isValidThresholdDays(Number.NaN)).toBe(false);
  });
});
