import { describe, it, expect } from "vitest";
import {
  buildCopyText,
  buildMailto,
  factsFromContact,
  isMailtoTooLong,
  isResurrectable,
} from "@/lib/resurrect";
import type { Contact } from "@/types/contact";

function makeContact(overrides: Partial<Contact> = {}): Contact {
  return {
    id: "c1",
    name: "Dr. Ada Okafor",
    institution: "Northfield University",
    field: "Materials science",
    roleType: "collaborator",
    lastContactDate: "2024-01-01",
    createdAt: "2024-01-01",
    updatedAt: "2024-01-01",
    ...overrides,
  };
}

describe("isResurrectable", () => {
  it.each([
    ["glowing", false],
    ["warm", false],
    ["cooling", true],
    ["smoldering", true],
    ["ash", true],
  ] as const)("%s -> %s", (state, expected) => {
    expect(isResurrectable(state)).toBe(expected);
  });
});

describe("buildMailto", () => {
  it("leaves the To address empty", () => {
    const url = buildMailto("Hello", "Hi there");
    expect(url.startsWith("mailto:?")).toBe(true);
  });

  it("uses CRLF for line breaks", () => {
    expect(buildMailto("S", "a\nb")).toContain("body=a%0D%0Ab");
  });
});

describe("isMailtoTooLong", () => {
  it("is false at 1800 and true at 1801", () => {
    expect(isMailtoTooLong("x".repeat(1800))).toBe(false);
    expect(isMailtoTooLong("x".repeat(1801))).toBe(true);
  });
});

describe("factsFromContact", () => {
  it("clips long notes at 1000 characters", () => {
    const facts = factsFromContact(makeContact({ notes: "a".repeat(1500) }));
    expect(facts.notes).toHaveLength(1000);
  });

  it("does not split an emoji at the cut", () => {
    // 999 letters then an emoji: the emoji straddles the 1000 limit.
    const notes = "a".repeat(999) + "🔥" + "tail";
    const facts = factsFromContact(makeContact({ notes, promised: notes, offered: notes }));
    for (const v of [facts.notes, facts.promised, facts.offered]) {
      expect(v).toBe("a".repeat(999));
    }
  });

  it("keeps an emoji that fits entirely", () => {
    const notes = "a".repeat(998) + "🔥" + "tail";
    expect(factsFromContact(makeContact({ notes })).notes).toBe("a".repeat(998) + "🔥");
  });

  it("copies where we met and the role type, and clips where we met at 200 characters", () => {
    const facts = factsFromContact(makeContact({ roleType: "target_company", whereMet: "Conference" }));
    expect(facts.whereMet).toBe("Conference");
    expect(facts.roleType).toBe("target_company");
    expect(facts.recruiterMode).toBeUndefined();
    expect(factsFromContact(makeContact({ whereMet: "w".repeat(300) })).whereMet).toHaveLength(200);
    // An emoji straddling the 200 limit is dropped whole, never split.
    expect(factsFromContact(makeContact({ whereMet: "a".repeat(199) + "🔥x" })).whereMet).toBe("a".repeat(199));
    expect(factsFromContact(makeContact({})).whereMet).toBeUndefined();
  });
  it("copies the recruiter mode only for a recruiter", () => {
    const recruiter = makeContact({ roleType: "hiring_manager_recruiter", recruiterMode: "active" });
    expect(factsFromContact(recruiter).recruiterMode).toBe("active");
    const other = makeContact({ roleType: "mentor", recruiterMode: "active" });
    expect(factsFromContact(other).recruiterMode).toBeUndefined();
  });
  it("does not change the contact", () => {
    const contact = makeContact({ notes: "n".repeat(1200), promised: "p", offered: "o" });
    const before = JSON.stringify(contact);
    factsFromContact(contact, { occasion: "New post" });
    expect(JSON.stringify(contact)).toBe(before);
  });

  it("carries the one-off extras through", () => {
    const facts = factsFromContact(makeContact(), {
      occasion: "Awarded a fellowship",
      promiseDetail: "the beamline data",
    });
    expect(facts.occasion).toBe("Awarded a fellowship");
    expect(facts.promiseDetail).toBe("the beamline data");
    expect(facts.name).toBe("Dr. Ada Okafor");
  });
});

describe("buildCopyText", () => {
  it("is subject, a blank line, then body", () => {
    expect(buildCopyText("Subject", "Body line")).toBe("Subject\n\nBody line");
  });
});
