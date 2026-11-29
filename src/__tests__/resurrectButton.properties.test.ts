/**
 * Feature: resurrect, Property 1: Resurrect button visibility matches card state
 *
 * The "Resurrect" button must appear on Cooling, Smoldering and Ash cards,
 * and never on Glowing or Warm cards, on the contact page, the card file and
 * The Ashes. The expected answer is worked out here from the plain rule
 * "a card has started to cool once the days since last contact reach its
 * threshold", and cross-checked against getCardState, so it does not lean on
 * the screens' own code.
 *
 * Run counts: the pure state-versus-visibility check runs 200 times. The
 * checks that draw real screens run 40 times each to keep the suite quick.
 *
 * **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.8, 1.9, 1.10, 20.1, 20.2, 21.11**
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import fc from "fast-check";
import { installMemoryStorage } from "./memoryStorage";
import { contactsStore, createContact } from "@/lib/contacts";
import { thresholdsStore, updateThresholds } from "@/lib/thresholdStore";
import { DEFAULT_THRESHOLDS, getActiveThreshold } from "@/lib/thresholds";
import { getCardState } from "@/lib/aging";
import { isResurrectable } from "@/lib/resurrect";
import type { CardState, Contact, ContactInput, RoleType } from "@/types/contact";
import type { ThresholdConfig } from "@/types/settings";
import ContactDetail from "@/components/contact/ContactDetail";
import CardFile from "@/components/card/CardFile";
import AshesList from "@/components/ashes/AshesList";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({}),
  usePathname: () => "/contacts",
}));
vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: (props: { href: string; children?: React.ReactNode }) =>
      React.createElement("a", props, props.children),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// ─── Fixed clock and helpers ─────────────────────────────────────────────────

const TODAY = new Date(2026, 5, 15, 12, 0, 0); // 15 June 2026, local noon

/** The date `days` days before TODAY, as YYYY-MM-DD */
function daysAgo(days: number): string {
  return new Date(Date.UTC(2026, 5, 15 - days)).toISOString().slice(0, 10);
}

const RECRUITER_ROLE: RoleType = "hiring_manager_recruiter";
const ROLES: RoleType[] = [
  "advisor_pi",
  "committee_member",
  "mentor",
  "target_company",
  RECRUITER_ROLE,
  "collaborator",
  "letter_writer",
  "conference_contact",
];

// Academic example names only
const NAMES = [
  "Ada Lindqvist",
  "Bao Nguyen",
  "Carmen Ortiz",
  "Dmitri Volkov",
  "Esi Mensah",
  "Farah Haddad",
  "Greta Holm",
  "Hiro Tanaka",
  "Ines Duarte",
  "Jonas Weber",
];

let container: HTMLDivElement;
let root: Root | null = null;

function mount(ui: React.ReactElement) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root!.render(ui));
}

function unmount() {
  if (root) act(() => root!.unmount());
  root = null;
  container?.remove();
}

/** Fresh storage, thresholds and card-file memory for one run */
function resetWorld() {
  installMemoryStorage();
  window.sessionStorage.clear();
  contactsStore.invalidate();
  thresholdsStore.invalidate();
}

function resurrectButtons(): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll<HTMLButtonElement>("button")).filter(
    (b) => b.textContent?.trim() === "Resurrect"
  );
}

function hasLogInteraction(): boolean {
  return Array.from(container.querySelectorAll("button")).some(
    (b) => b.textContent?.trim() === "Log interaction"
  );
}

/** Whole-days age and threshold, worked out without any screen or aging code */
function expectedResurrectable(days: number, threshold: number): boolean {
  return days >= threshold;
}

function threshold(contact: Contact, config: ThresholdConfig): number {
  // Same rule as the spec: a custom number on the card wins, else the role default
  if (contact.thresholdOverride != null && contact.thresholdOverride > 0) {
    return contact.thresholdOverride;
  }
  if (contact.roleType === "hiring_manager_recruiter") {
    return contact.recruiterMode === "active"
      ? config.hiring_manager_recruiter_active
      : config.hiring_manager_recruiter_maintaining;
  }
  return config[contact.roleType];
}

function seedContact(overrides: Partial<ContactInput> & { name: string }): Contact {
  return createContact({
    roleType: "mentor",
    lastContactDate: daysAgo(0),
    ...overrides,
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(TODAY);
  resetWorld();
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  window.matchMedia = ((query: string) => ({ matches: false, media: query })) as typeof window.matchMedia;
});

afterEach(() => {
  unmount();
  vi.useRealTimers();
});

// ─── Generators ──────────────────────────────────────────────────────────────

const configArb: fc.Arbitrary<ThresholdConfig> = fc.record({
  advisor_pi: fc.integer({ min: 1, max: 120 }),
  committee_member: fc.integer({ min: 1, max: 120 }),
  mentor: fc.integer({ min: 1, max: 120 }),
  target_company: fc.integer({ min: 1, max: 120 }),
  hiring_manager_recruiter_active: fc.integer({ min: 1, max: 120 }),
  hiring_manager_recruiter_maintaining: fc.integer({ min: 1, max: 120 }),
  collaborator: fc.integer({ min: 1, max: 120 }),
  letter_writer: fc.integer({ min: 1, max: 120 }),
  conference_contact: fc.integer({ min: 1, max: 120 }),
});

/** Either any age, or an age right on or beside a state boundary (T/2, T, 2T, 3T) */
const agePickArb = fc.oneof(
  fc.record({ kind: fc.constant("free" as const), days: fc.integer({ min: 0, max: 600 }) }),
  fc.record({
    kind: fc.constant("edge" as const),
    multiple: fc.constantFrom(0.5, 1, 2, 3),
    delta: fc.integer({ min: -1, max: 1 }),
  })
);

const scenarioArb = fc.record({
  name: fc.constantFrom(...NAMES),
  roleType: fc.constantFrom(...ROLES),
  recruiterMode: fc.constantFrom("active" as const, "maintaining" as const),
  config: configArb,
  override: fc.option(fc.integer({ min: 1, max: 120 }), { nil: undefined }),
  agePick: agePickArb,
});

type Scenario = typeof scenarioArb extends fc.Arbitrary<infer T> ? T : never;

/** Builds the contact for a scenario and returns it with its age in days */
function buildScenario(s: Scenario): { contact: Contact; days: number } {
  updateThresholds(s.config);
  const probe: Contact = {
    id: "probe",
    name: s.name,
    roleType: s.roleType,
    recruiterMode: s.roleType === RECRUITER_ROLE ? s.recruiterMode : undefined,
    thresholdOverride: s.override,
    lastContactDate: daysAgo(0),
    createdAt: "",
    updatedAt: "",
  };
  const t = threshold(probe, { ...DEFAULT_THRESHOLDS, ...s.config });
  const days =
    s.agePick.kind === "free"
      ? s.agePick.days
      : Math.max(0, Math.ceil(t * s.agePick.multiple) + s.agePick.delta);
  const contact = seedContact({
    name: s.name,
    roleType: s.roleType,
    recruiterMode: probe.recruiterMode,
    thresholdOverride: s.override,
    lastContactDate: daysAgo(days),
  });
  return { contact, days };
}

// Property tests below. Each run starts from empty storage and unmounts afterwards.

describe("Feature: resurrect, Property 1: Resurrect button visibility matches card state", () => {
  it("isResurrectable agrees with the days-versus-threshold rule (200 runs)", () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        resetWorld();
        const { contact, days } = buildScenario(s);
        const config = { ...DEFAULT_THRESHOLDS, ...s.config };
        const state: CardState = getCardState(contact, config, TODAY);
        const t = threshold(contact, config);
        expect(getActiveThreshold(contact, config)).toBe(t);
        const shouldShow = expectedResurrectable(days, t);
        expect(isResurrectable(state)).toBe(shouldShow);
        expect(["cooling", "smoldering", "ash"].includes(state)).toBe(shouldShow);
      }),
      { numRuns: 200 }
    );
  });

  it("contact page: button only for Cooling, Smoldering and Ash, named after the contact (40 runs)", () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        resetWorld();
        const { contact, days } = buildScenario(s);
        const config = { ...DEFAULT_THRESHOLDS, ...s.config };
        const shouldShow = expectedResurrectable(days, threshold(contact, config));
        expect(isResurrectable(getCardState(contact, config, TODAY))).toBe(shouldShow);

        mount(createElement(ContactDetail, { contact }));
        try {
          const buttons = resurrectButtons();
          expect(buttons.length).toBe(shouldShow ? 1 : 0);
          if (shouldShow) {
            expect(buttons[0].getAttribute("aria-label")).toBe("Resurrect " + contact.name);
          }
          expect(hasLogInteraction()).toBe(true);
        } finally {
          unmount();
        }
      }),
      { numRuns: 40 }
    );
  });

  it("card file: button on the front card only when it is Cooling or Smoldering; Ash cards are not in the stack (40 runs)", () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        resetWorld();
        const { contact, days } = buildScenario(s);
        const config = { ...DEFAULT_THRESHOLDS, ...s.config };
        const state = getCardState(contact, config, TODAY);
        const inStack = state !== "ash";
        const shouldShow = inStack && expectedResurrectable(days, threshold(contact, config));

        mount(createElement(CardFile));
        try {
          const buttons = resurrectButtons();
          expect(buttons.length).toBe(shouldShow ? 1 : 0);
          if (shouldShow) {
            expect(buttons[0].getAttribute("aria-label")).toBe("Resurrect " + contact.name);
          }
        } finally {
          unmount();
        }
      }),
      { numRuns: 40 }
    );
  });

  it("The Ashes: a button on every Ash row and none for other cards (30 runs)", () => {
    fc.assert(
      fc.property(
        configArb,
        fc.array(
          fc.record({
            role: fc.constantFrom(...ROLES.filter((r) => r !== RECRUITER_ROLE)),
            override: fc.option(fc.integer({ min: 1, max: 120 }), { nil: undefined }),
            days: fc.integer({ min: 0, max: 600 }),
          }),
          { minLength: 1, maxLength: 6 }
        ),
        (config, rows) => {
          resetWorld();
          updateThresholds(config);
          const full = { ...DEFAULT_THRESHOLDS, ...config };
          const made = rows.map((r, i) => ({
            contact: seedContact({
              name: NAMES[i],
              roleType: r.role,
              thresholdOverride: r.override,
              lastContactDate: daysAgo(r.days),
            }),
            days: r.days,
          }));
          const isAsh = (c: Contact, days: number) => days >= 3 * threshold(c, full);

          mount(createElement(AshesList));
          try {
            const labels = resurrectButtons().map((b) => b.getAttribute("aria-label"));
            const expected = made
              .filter((m) => isAsh(m.contact, m.days))
              .map((m) => "Resurrect " + m.contact.name);
            expect(labels.sort()).toEqual(expected.sort());
            // Rows that are not Ash must not appear at all
            for (const m of made) {
              if (!isAsh(m.contact, m.days)) {
                expect(container.textContent).not.toContain(m.contact.name);
              }
            }
          } finally {
            unmount();
          }
        }
      ),
      { numRuns: 30 }
    );
  });
});

// ─── Examples ────────────────────────────────────────────────────────────────

describe("Resurrect button examples", () => {
  // Default thresholds: a mentor goes cool after 30 days.
  const cases: Array<[number, CardState, boolean]> = [
    [0, "glowing", false],
    [14, "glowing", false],
    [15, "warm", false],
    [29, "warm", false],
    [30, "cooling", true],
    [59, "cooling", true],
    [60, "smoldering", true],
    [89, "smoldering", true],
    [90, "ash", true],
  ];

  it.each(cases)(
    "default thresholds: a mentor %i days quiet is %s, button shown: %s",
    (days, state, shown) => {
      const contact = seedContact({ name: "Greta Holm", lastContactDate: daysAgo(days) });
      expect(getCardState(contact, DEFAULT_THRESHOLDS, TODAY)).toBe(state);
      mount(createElement(ContactDetail, { contact }));
      expect(resurrectButtons().length).toBe(shown ? 1 : 0);
    }
  );

  it("custom global threshold: raising the mentor default to 60 hides the button at 30 days", () => {
    updateThresholds({ mentor: 60 });
    const contact = seedContact({ name: "Greta Holm", lastContactDate: daysAgo(30) });
    mount(createElement(ContactDetail, { contact }));
    expect(resurrectButtons().length).toBe(0);
  });

  it("custom card threshold: a 10-day override shows the button at 10 days on a 90-day role", () => {
    const contact = seedContact({
      name: "Esi Mensah",
      roleType: "conference_contact",
      thresholdOverride: 10,
      lastContactDate: daysAgo(10),
    });
    mount(createElement(ContactDetail, { contact }));
    const [button] = resurrectButtons();
    expect(button.getAttribute("aria-label")).toBe("Resurrect Esi Mensah");
  });

  it("Log interaction stays beside Resurrect on a resurrectable card", () => {
    const contact = seedContact({ name: "Hiro Tanaka", lastContactDate: daysAgo(100) });
    mount(createElement(ContactDetail, { contact }));
    expect(resurrectButtons().length).toBe(1);
    expect(hasLogInteraction()).toBe(true);
  });

  it("card file: an Ash card is not in the stack, so the next card's button shows its own name", () => {
    seedContact({ name: "Ada Lindqvist", lastContactDate: daysAgo(400) }); // ash, hidden
    seedContact({ name: "Bao Nguyen", lastContactDate: daysAgo(35) }); // cooling
    mount(createElement(CardFile));
    const buttons = resurrectButtons();
    expect(buttons.length).toBe(1);
    expect(buttons[0].getAttribute("aria-label")).toBe("Resurrect Bao Nguyen");
  });

  it("card file: no button when the front card is Glowing", () => {
    seedContact({ name: "Carmen Ortiz", lastContactDate: daysAgo(2) });
    mount(createElement(CardFile));
    expect(resurrectButtons().length).toBe(0);
  });

  it("The Ashes: Resurrect sits beside Log interaction on each row", () => {
    seedContact({ name: "Dmitri Volkov", lastContactDate: daysAgo(500) });
    mount(createElement(AshesList));
    expect(resurrectButtons()[0].getAttribute("aria-label")).toBe("Resurrect Dmitri Volkov");
    expect(container.querySelector('button[aria-label="Log interaction with Dmitri Volkov"]')).not.toBeNull();
  });
});
