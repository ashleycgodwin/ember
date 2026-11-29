/**
 * Sample cards for first-time visitors: who gets them, what state each one is in,
 * how they are labelled, and that "Clear samples" removes only the samples.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import fc from "fast-check";
import { installMemoryStorage } from "./memoryStorage";
import { CONTACTS_KEY, contactsStore, createContact, loadContacts, saveContacts, todayISO } from "@/lib/contacts";
import { thresholdsStore } from "@/lib/thresholdStore";
import { DEFAULT_THRESHOLDS } from "@/lib/thresholds";
import { daysSinceContact, getCardState } from "@/lib/aging";
import {
  SAMPLE_CARDS,
  buildSampleContacts,
  clearSamples,
  daysAgoISO,
  seedSamplesIfFirstVisit,
} from "@/lib/samples";
import SampleSeeder from "@/components/samples/SampleSeeder";
import SampleNotice from "@/components/samples/SampleNotice";
import ContactCard from "@/components/card/ContactCard";
import AshesList from "@/components/ashes/AshesList";

vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: (props: { href: string; children?: React.ReactNode }) =>
      React.createElement("a", props, props.children),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Words the guardrails steering file rules out of demo data
const BANNED = /\b(KOL|key opinion leader|HCP|pharma|medical|clinical|patient|MSL|medical affairs|medicine|biotech|hospital|public health|expert network)\b/i;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  installMemoryStorage();
  contactsStore.invalidate();
  thresholdsStore.invalidate();
  window.matchMedia = ((query: string) => ({ matches: false, media: query })) as typeof window.matchMedia;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("sample data", () => {
  const TODAY = new Date(2026, 10, 29);

  it("runs from Glowing to Ash, one card per state, with the default thresholds", () => {
    const states = buildSampleContacts(TODAY).map((c) => getCardState(c, DEFAULT_THRESHOLDS, TODAY));
    expect(states.sort()).toEqual(["ash", "cooling", "glowing", "smoldering", "warm"]);
  });

  it("marks every card as a sample with a unique id", () => {
    const cards = buildSampleContacts(TODAY);
    expect(cards.every((c) => c.sample === true)).toBe(true);
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
  });

  it("keeps to the guardrails: no banned words in any sample text", () => {
    for (const { card } of SAMPLE_CARDS) {
      expect(Object.values(card).join(" ")).not.toMatch(BANNED);
    }
  });

  it("property: daysAgoISO(n) is always exactly n days before today", () => {
    fc.assert(
      fc.property(
        fc.date({ min: new Date(2000, 0, 1), max: new Date(2100, 0, 1), noInvalidDate: true }),
        fc.integer({ min: 0, max: 1000 }),
        (today, n) => daysSinceContact(daysAgoISO(n, today), today) === n
      )
    );
  });
});

describe("seeding for first-time visitors only", () => {
  it("adds the samples when this browser has never saved contacts", () => {
    expect(seedSamplesIfFirstVisit()).toBe(true);
    expect(loadContacts()).toHaveLength(SAMPLE_CARDS.length);
  });

  it("leaves an existing card file alone", () => {
    createContact({ name: "Dr. Own Contact", roleType: "mentor", lastContactDate: todayISO() });
    expect(seedSamplesIfFirstVisit()).toBe(false);
    expect(loadContacts().map((c) => c.name)).toEqual(["Dr. Own Contact"]);
  });

  it("does not bring the samples back after someone emptied their card file", () => {
    saveContacts([]);
    expect(seedSamplesIfFirstVisit()).toBe(false);
    expect(loadContacts()).toEqual([]);
  });

  it("adds nothing when storage is blocked", () => {
    const getItem = vi.spyOn(window.localStorage, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(seedSamplesIfFirstVisit()).toBe(false);
    getItem.mockRestore();
  });

  it("the page-level seeder fills an empty card file once", () => {
    act(() => root.render(createElement(SampleSeeder)));
    expect(window.localStorage.getItem(CONTACTS_KEY)).not.toBeNull();
    expect(loadContacts()).toHaveLength(SAMPLE_CARDS.length);
  });
});

describe("clearing samples", () => {
  it("removes only the samples and keeps the person's own cards", () => {
    seedSamplesIfFirstVisit();
    createContact({ name: "Dr. Own Contact", roleType: "mentor", lastContactDate: todayISO() });
    clearSamples();
    expect(loadContacts().map((c) => c.name)).toEqual(["Dr. Own Contact"]);
    expect(seedSamplesIfFirstVisit()).toBe(false);
  });

  it("the Clear samples button empties the samples in one click and confirms it", () => {
    seedSamplesIfFirstVisit();
    act(() => root.render(createElement(SampleNotice)));
    expect(container.textContent).toContain("5 cards are samples");
    const button = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Clear samples"
    )!;
    act(() => button.click());
    expect(loadContacts()).toEqual([]);
    expect(container.querySelector('[role="status"]')?.textContent).toContain("Sample cards cleared.");
  });

  it("shows no notice when there are no samples", () => {
    act(() => root.render(createElement(SampleNotice)));
    expect(container.textContent).toBe("");
  });
});

describe("Sample label", () => {
  it("shows on a sample card and is read out by screen readers", () => {
    const [card] = buildSampleContacts();
    act(() =>
      root.render(createElement(ContactCard, { contact: card, config: DEFAULT_THRESHOLDS, onClick: () => {} }))
    );
    expect(container.textContent).toContain("Sample");
    expect(container.querySelector('[role="button"]')?.getAttribute("aria-label")).toMatch(/^Sample card\. /);
  });

  it("does not show on the person's own cards", () => {
    const own = createContact({ name: "Dr. Own Contact", roleType: "mentor", lastContactDate: todayISO() });
    act(() => root.render(createElement(ContactCard, { contact: own, config: DEFAULT_THRESHOLDS })));
    expect(container.textContent).not.toContain("Sample");
  });

  it("The Ashes lists the Ash sample with its label and both buttons", () => {
    seedSamplesIfFirstVisit();
    act(() => root.render(createElement(AshesList)));
    expect(container.textContent).toContain("Matt Johnson");
    expect(container.querySelector('button[aria-label="Resurrect Matt Johnson"]')).not.toBeNull();
    expect(container.querySelector('button[aria-label="Log interaction with Matt Johnson"]')).not.toBeNull();
  });
});
