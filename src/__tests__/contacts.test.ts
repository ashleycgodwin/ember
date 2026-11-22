import { describe, it, expect, beforeEach } from "vitest";
import {
  CONTACTS_KEY,
  contactsStore,
  createContact,
  deleteContact,
  loadContacts,
  logInteraction,
  todayISO,
  updateContact,
} from "@/lib/contacts";
import {
  THRESHOLDS_KEY,
  loadThresholds,
  resetThresholds,
  thresholdsStore,
  updateThresholds,
} from "@/lib/thresholdStore";
import { getCardState } from "@/lib/aging";
import { DEFAULT_THRESHOLDS } from "@/lib/thresholds";
import type { ContactInput } from "@/types/contact";
import { installMemoryStorage } from "./memoryStorage";

const base: ContactInput = {
  name: "Dr. Test Person",
  roleType: "advisor_pi",
  lastContactDate: "2020-01-01", // very long ago, so it starts as Ash
};

beforeEach(() => {
  installMemoryStorage();
  window.localStorage.clear();
  contactsStore.invalidate();
  thresholdsStore.invalidate();
});

describe("contacts in localStorage (REQ-1.1, REQ-1.2)", () => {
  it("saves a contact and still has it after a 'refresh'", () => {
    const made = createContact({ ...base, institution: "Example University" });
    expect(made.id).toBeTruthy();

    contactsStore.invalidate(); // forget memory, re-read from localStorage
    const loaded = loadContacts();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].name).toBe("Dr. Test Person");
    expect(loaded[0].institution).toBe("Example University");
  });

  it("edits a contact and keeps the id and created date", () => {
    const made = createContact(base);
    const updated = updateContact(made.id, { institution: "New Place" });
    expect(updated?.institution).toBe("New Place");
    expect(updated?.id).toBe(made.id);
    expect(updated?.createdAt).toBe(made.createdAt);

    contactsStore.invalidate();
    expect(loadContacts()[0].institution).toBe("New Place");
  });

  it("clearing a field removes it", () => {
    const made = createContact({ ...base, thresholdOverride: 10 });
    updateContact(made.id, { thresholdOverride: undefined });
    contactsStore.invalidate();
    expect(loadContacts()[0].thresholdOverride).toBeUndefined();
  });

  it("deletes a contact for good", () => {
    const a = createContact(base);
    createContact({ ...base, name: "Someone Else" });
    deleteContact(a.id);
    contactsStore.invalidate();
    expect(loadContacts().map((c) => c.name)).toEqual(["Someone Else"]);
  });

  it("returns undefined when updating a contact that does not exist", () => {
    expect(updateContact("nope", { name: "x" })).toBeUndefined();
  });
});

describe("Property 1: card state is never stored (REQ-3.2)", () => {
  it("no saved contact has a cardState field", () => {
    createContact(base);
    createContact({ ...base, name: "Second" });
    const raw = JSON.parse(window.localStorage.getItem(CONTACTS_KEY) ?? "[]");
    for (const entry of raw) {
      expect(entry).not.toHaveProperty("cardState");
    }
  });

  it("strips a cardState that sneaks in from old data", () => {
    window.localStorage.setItem(
      CONTACTS_KEY,
      JSON.stringify([
        { ...base, id: "x", cardState: "glowing", createdAt: "a", updatedAt: "b" },
      ])
    );
    expect(loadContacts()[0]).not.toHaveProperty("cardState");
  });
});

describe("Property 5: logging an interaction rekindles the card (REQ-5.2)", () => {
  it("an Ash card becomes Glowing", () => {
    const made = createContact(base);
    expect(getCardState(made, DEFAULT_THRESHOLDS)).toBe("ash");

    const rekindled = logInteraction(made.id);
    expect(rekindled?.lastContactDate).toBe(todayISO());
    expect(getCardState(rekindled!, DEFAULT_THRESHOLDS)).toBe("glowing");
  });
});

describe("damaged data does not crash the app", () => {
  it("unreadable JSON gives an empty list", () => {
    window.localStorage.setItem(CONTACTS_KEY, "{not json");
    expect(loadContacts()).toEqual([]);
  });

  it("drops broken entries but keeps good ones", () => {
    window.localStorage.setItem(
      CONTACTS_KEY,
      JSON.stringify([
        { ...base, id: "good", createdAt: "a", updatedAt: "b" },
        { id: "no-name", roleType: "mentor", lastContactDate: "2026-01-01" },
        { ...base, id: "bad-role", roleType: "wizard" },
      ])
    );
    expect(loadContacts().map((c) => c.id)).toEqual(["good"]);
  });

  it("drops a recruiter card that has no mode (REQ-2.2)", () => {
    window.localStorage.setItem(
      CONTACTS_KEY,
      JSON.stringify([
        { ...base, id: "r", roleType: "hiring_manager_recruiter" },
        { ...base, id: "r2", roleType: "hiring_manager_recruiter", recruiterMode: "active" },
      ])
    );
    expect(loadContacts().map((c) => c.id)).toEqual(["r2"]);
  });
});

describe("thresholds in localStorage (REQ-1.3, REQ-9.2, REQ-9.3)", () => {
  it("starts with the defaults", () => {
    expect(loadThresholds()).toEqual(DEFAULT_THRESHOLDS);
  });

  it("keeps a changed value after a 'refresh', separate from contacts", () => {
    updateThresholds({ advisor_pi: 21 });
    thresholdsStore.invalidate();
    expect(loadThresholds().advisor_pi).toBe(21);
    expect(window.localStorage.getItem(THRESHOLDS_KEY)).not.toBeNull();
    expect(window.localStorage.getItem(CONTACTS_KEY)).toBeNull();
  });

  it("reset puts every default back", () => {
    updateThresholds({ advisor_pi: 99, letter_writer: 5 });
    resetThresholds();
    thresholdsStore.invalidate();
    expect(loadThresholds()).toEqual(DEFAULT_THRESHOLDS);
  });

  it("ignores saved values that are not valid day counts", () => {
    window.localStorage.setItem(
      THRESHOLDS_KEY,
      JSON.stringify({ advisor_pi: -3, mentor: "soon", collaborator: 50 })
    );
    const config = loadThresholds();
    expect(config.advisor_pi).toBe(DEFAULT_THRESHOLDS.advisor_pi);
    expect(config.mentor).toBe(DEFAULT_THRESHOLDS.mentor);
    expect(config.collaborator).toBe(50);
  });
});
