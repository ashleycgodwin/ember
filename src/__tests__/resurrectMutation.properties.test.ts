/**
 * Feature: resurrect, Property 9: Card data is unchanged except exactly once,
 * by "I sent it".
 *
 * Also holds the component checks for the end of the flow: an Ash card leaves
 * The Ashes while the panel stays open, "Done" puts focus back on the page
 * heading, and reduced motion swaps the spark and flames for a quiet fade.
 *
 * The properties render the real panel, so they use fewer runs (40 and 30)
 * than the pure-logic properties elsewhere, to stay fast.
 *
 * **Validates: Requirements 2.8, 3.9, 14.5, 15.9, 16.2, 16.3, 16.5, 16.8, 16.10,
 * 17.14, 18.1, 18.2, 18.3, 18.4, 21.12, 21.13, 21.18**
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import fc from "fast-check";
import { installMemoryStorage } from "./memoryStorage";
import { CONTACTS_KEY, contactsStore, loadContacts, todayISO } from "@/lib/contacts";
import { thresholdsStore } from "@/lib/thresholdStore";
import { useResurrectPanel } from "@/hooks/useResurrectPanel";
import AshesList from "@/components/ashes/AshesList";
import type { Contact } from "@/types/contact";

// Draft outcomes are chosen by each test run; no network is ever used.
const draftControl = vi.hoisted(() => ({ outcomes: [] as boolean[], calls: 0 }));

vi.mock("@/lib/resurrectClient", () => ({
  requestDraft: vi.fn(async () => {
    const ok = draftControl.outcomes[draftControl.calls++ % Math.max(1, draftControl.outcomes.length)] ?? true;
    return ok
      ? {
          ok: true,
          draft: { subject: "Hello", body: "Hello Dr. Example, hope all is well." },
          source: "ai",
        }
      : { ok: false, code: "unreachable" };
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({}),
  usePathname: () => "/ashes",
}));
vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: (props: { href: string; children?: React.ReactNode }) =>
      React.createElement("a", props, props.children),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// ─── Test screen ─────────────────────────────────────────────────────────────

const TODAY = new Date(2030, 5, 15, 12, 0, 0);

const ASH_CONTACT: Contact = {
  id: "c1",
  name: "Dr. Example",
  roleType: "advisor_pi",
  institution: "Example University",
  field: "Astronomy",
  promised: "the draft of our orbit paper",
  lastContactDate: "2020-01-01",
  createdAt: "2020-01-01T00:00:00.000Z",
  updatedAt: "2020-01-01T00:00:00.000Z",
};

function Host() {
  const { openResurrect, resurrectPanel } = useResurrectPanel();
  return createElement(
    "div",
    null,
    createElement("h1", { tabIndex: -1, "data-resurrect-fallback": "" }, "Page"),
    createElement(
      "button",
      {
        id: "opener",
        onClick: (e: React.MouseEvent<HTMLElement>) => openResurrect(ASH_CONTACT, e.currentTarget),
      },
      "Resurrect Dr. Example",
    ),
    resurrectPanel,
  );
}

let container: HTMLDivElement;
let root: Root;
let contactsWrites = 0;

function mountScreen(ui: ReactElement) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(ui));
}

function unmountScreen() {
  act(() => root.unmount());
  container.remove();
}

function seedStorage(contacts: Contact[]) {
  installMemoryStorage();
  const storage = window.localStorage;
  storage.setItem(CONTACTS_KEY, JSON.stringify(contacts));
  const original = storage.setItem.bind(storage);
  contactsWrites = 0;
  storage.setItem = (key: string, value: string) => {
    if (key === CONTACTS_KEY) contactsWrites++;
    original(key, value);
  };
  contactsStore.invalidate();
  thresholdsStore.invalidate();
}

function setReducedMotion(reduced: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: reduced,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

const preventMailtoNavigation = (e: Event) => {
  if ((e.target as HTMLElement | null)?.closest?.("a[href^='mailto:']")) e.preventDefault();
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(TODAY);
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  setReducedMotion(false);
  document.addEventListener("click", preventMailtoNavigation, true);
  draftControl.outcomes = [true];
  draftControl.calls = 0;
});

afterEach(() => {
  document.removeEventListener("click", preventMailtoNavigation, true);
  Reflect.deleteProperty(navigator, "clipboard");
  vi.useRealTimers();
});

// ─── Small helpers for driving the screen ────────────────────────────────────

const click = (el: Element | null) => act(() => void (el as HTMLElement | null)?.click());

async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

function buttonByText(text: string): HTMLElement | undefined {
  return Array.from(container.querySelectorAll<HTMLElement>("button")).find(
    (b) => b.textContent?.trim() === text,
  );
}

function typeInto(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
  act(() => void el.dispatchEvent(new Event("input", { bubbles: true })));
}

function fieldByLabel(label: string): HTMLInputElement | HTMLTextAreaElement | null {
  const l = Array.from(container.querySelectorAll("label")).find((x) =>
    x.textContent?.trim().startsWith(label),
  );
  if (!l) return null;
  const id = l.getAttribute("htmlFor") ?? l.getAttribute("for");
  return (id ? document.getElementById(id) : l.querySelector("input,textarea")) as
    | HTMLInputElement
    | HTMLTextAreaElement
    | null;
}

/** If a "Replace your edits?" question is showing, answer it. */
async function answerReplaceQuestion(replace: boolean) {
  if (!container.querySelector("[role='group'][aria-label='Replace your edits?']")) return;
  click(buttonByText(replace ? "Replace" : "Keep my edits") ?? null);
  await settle();
}

// ─── Property 9, part 1: non-sending actions never touch the card ───────────

type Action =
  | { kind: "open" }
  | { kind: "tone"; index: number; replace: boolean }
  | { kind: "type"; field: "Subject" | "Message" | "What are you celebrating?" | "What are you sending?"; text: string }
  | { kind: "update"; replace: boolean }
  | { kind: "copy"; mode: "success" | "reject" | "missing" }
  | { kind: "mailto" }
  | { kind: "retry"; replace: boolean }
  | { kind: "close"; how: "notYet" | "closeButton" | "escape" };

const actionArb: fc.Arbitrary<Action> = fc.oneof(
  fc.constant<Action>({ kind: "open" }),
  fc.record({ kind: fc.constant("tone" as const), index: fc.integer({ min: 0, max: 2 }), replace: fc.boolean() }),
  fc.record({
    kind: fc.constant("type" as const),
    field: fc.constantFrom(
      "Subject" as const,
      "Message" as const,
      "What are you celebrating?" as const,
      "What are you sending?" as const,
    ),
    text: fc.string({ maxLength: 40 }),
  }),
  fc.record({ kind: fc.constant("update" as const), replace: fc.boolean() }),
  fc.record({ kind: fc.constant("copy" as const), mode: fc.constantFrom("success", "reject", "missing") as fc.Arbitrary<"success" | "reject" | "missing"> }),
  fc.constant<Action>({ kind: "mailto" }),
  fc.record({ kind: fc.constant("retry" as const), replace: fc.boolean() }),
  fc.record({
    kind: fc.constant("close" as const),
    how: fc.constantFrom("notYet", "closeButton", "escape") as fc.Arbitrary<"notYet" | "closeButton" | "escape">,
  }),
);

async function perform(action: Action) {
  const dialog = container.querySelector("dialog");
  switch (action.kind) {
    case "open":
      click(container.querySelector("#opener"));
      break;
    case "tone": {
      const radios = container.querySelectorAll("input[type='radio']");
      click(radios[action.index] ?? null);
      await settle();
      await answerReplaceQuestion(action.replace);
      break;
    }
    case "type": {
      const field = fieldByLabel(action.field);
      if (field) typeInto(field, action.text);
      break;
    }
    case "update":
      click(buttonByText("Update draft") ?? null);
      await settle();
      await answerReplaceQuestion(action.replace);
      break;
    case "copy": {
      Reflect.deleteProperty(navigator, "clipboard");
      if (action.mode !== "missing") {
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: {
            writeText: () =>
              action.mode === "success" ? Promise.resolve() : Promise.reject(new Error("blocked")),
          },
        });
      }
      click(buttonByText("Copy to clipboard") ?? null);
      break;
    }
    case "mailto":
      click(container.querySelector("a[href^='mailto:']"));
      break;
    case "retry":
      click(buttonByText("Try the AI draft again") ?? null);
      await settle();
      await answerReplaceQuestion(action.replace);
      break;
    case "close":
      if (!dialog) break;
      if (action.how === "notYet") click(buttonByText("Not yet") ?? null);
      else if (action.how === "closeButton") click(buttonByText("Close") ?? null);
      else {
        const cancel = new Event("cancel", { cancelable: true });
        act(() => void dialog.dispatchEvent(cancel));
        // A real browser closes the dialog when Escape is not stopped.
        if (!cancel.defaultPrevented) act(() => void dialog.dispatchEvent(new Event("close")));
      }
      break;
  }
  await settle();
}

describe("Property 9: Card data is unchanged except exactly once, by \"I sent it\"", () => {
  it("Feature: resurrect, Property 9: random non-sending actions leave the stored cards byte-identical", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(actionArb, { maxLength: 12 }),
        fc.array(fc.boolean(), { minLength: 1, maxLength: 4 }),
        async (actions, outcomes) => {
          draftControl.outcomes = outcomes;
          draftControl.calls = 0;
          seedStorage([ASH_CONTACT]);
          const rawBefore = window.localStorage.getItem(CONTACTS_KEY);
          const parsedBefore = JSON.stringify(loadContacts());
          mountScreen(createElement(Host));
          try {
            await perform({ kind: "open" });
            expect(container.querySelector("dialog")).not.toBeNull();
            expect(fieldByLabel("Subject")).not.toBeNull();
            expect(fieldByLabel("Message")).not.toBeNull();
            for (const action of actions) await perform(action);
            expect(window.localStorage.getItem(CONTACTS_KEY)).toBe(rawBefore);
            expect(JSON.stringify(loadContacts())).toBe(parsedBefore);
            expect(contactsWrites).toBe(0);
          } finally {
            unmountScreen();
          }
        },
      ),
      { numRuns: 40 }, // renders the real panel, so fewer runs than pure-logic properties
    );
  }, 120_000);

  it("Feature: resurrect, Property 9: 1 to 5 presses of \"I sent it\" save exactly once and set today's date", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 5 }),
        fc.boolean(),
        fc.array(actionArb, { maxLength: 4 }),
        async (presses, rapid, before) => {
          seedStorage([ASH_CONTACT]);
          mountScreen(createElement(Host));
          try {
            await perform({ kind: "open" });
            for (const action of before) {
              if (action.kind !== "close") await perform(action);
            }
            const sendButton = buttonByText("I sent it");
            expect(sendButton).toBeDefined();
            if (rapid) {
              // Several presses on the same button before React can redraw.
              act(() => {
                for (let i = 0; i < presses; i++) sendButton!.click();
              });
            } else {
              for (let i = 0; i < presses; i++) {
                click(buttonByText("I sent it") ?? sendButton!);
                await settle();
              }
            }
            await settle();
            expect(contactsWrites).toBe(1);
            const [saved] = loadContacts();
            expect(saved.lastContactDate).toBe(todayISO());
            expect(saved.lastContactDate).toBe("2030-06-15");
            // Nothing but the date (and its "updated" stamp) changes.
            expect({ ...saved, lastContactDate: "", updatedAt: "" }).toEqual({
              ...ASH_CONTACT,
              lastContactDate: "",
              updatedAt: "",
            });
          } finally {
            unmountScreen();
          }
        },
      ),
      { numRuns: 30 }, // renders the real panel, so fewer runs than pure-logic properties
    );
  }, 120_000);
});

// ─── Component checks ────────────────────────────────────────────────────────

describe("Resurrect panel: finishing the flow", () => {
  it("an Ash card leaves The Ashes after \"I sent it\" while the panel stays open, and Done returns focus to the page heading", async () => {
    seedStorage([ASH_CONTACT]);
    mountScreen(
      createElement(
        "div",
        null,
        createElement("h1", { tabIndex: -1, "data-resurrect-fallback": "" }, "The Ashes"),
        createElement(AshesList),
      ),
    );
    try {
      expect(container.textContent).toContain("Dr. Example");
      click(container.querySelector("button[aria-label='Resurrect Dr. Example']"));
      await settle();

      click(buttonByText("I sent it") ?? null);
      await settle();

      // The card has left The Ashes, but the panel is still on screen.
      expect(container.querySelector("ul")).toBeNull();
      expect(container.textContent).toContain("The Ashes are quiet.");
      expect(container.querySelector("dialog")).not.toBeNull();
      expect(contactsWrites).toBe(1);

      click(buttonByText("Skip") ?? null);
      await settle();
      expect(container.querySelector("dialog")?.textContent).toContain(
        "Rekindled. Dr. Example is glowing again.",
      );

      click(buttonByText("Done") ?? null);
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50));
      });
      expect(container.querySelector("dialog")).toBeNull();
      expect(document.activeElement).toBe(container.querySelector("h1"));
    } finally {
      unmountScreen();
    }
  });

  it("with reduced motion there is no spark or flame, a fade is used, and the message and Done appear", async () => {
    setReducedMotion(true);
    seedStorage([ASH_CONTACT]);
    mountScreen(createElement(Host));
    try {
      click(container.querySelector("#opener"));
      await settle();
      click(buttonByText("I sent it") ?? null);
      await settle();

      expect(contactsWrites).toBe(1);
      expect(container.querySelector("[data-testid='rekindle-preview']")).not.toBeNull();
      expect(container.querySelector("[data-testid='rekindle-spark']")).toBeNull();
      expect(container.querySelector("[data-testid='rekindle-flame']")).toBeNull();
      expect(container.querySelector(".rekindle-spark")).toBeNull();
      expect(container.querySelector(".rekindle-flames")).toBeNull();
      // The quick fade still plays on the two stacked cards.
      expect(container.querySelector(".rekindle-after")).not.toBeNull();
      expect(container.querySelector("[role='status']")?.textContent).toBe(
        "Rekindled. Dr. Example is glowing again.",
      );

      // When the fade ends, the written message and Done are shown.
      const after = container.querySelector("[data-testid='rekindle-after']")!;
      act(() => void after.dispatchEvent(new Event("animationend", { bubbles: true })));
      await settle();
      expect(container.querySelector("dialog")?.textContent).toContain(
        "Rekindled. Dr. Example is glowing again.",
      );
      expect(buttonByText("Done")).toBeDefined();
    } finally {
      unmountScreen();
    }
  });

  it("without reduced motion the spark and flames are drawn", async () => {
    seedStorage([ASH_CONTACT]);
    mountScreen(createElement(Host));
    try {
      click(container.querySelector("#opener"));
      await settle();
      click(buttonByText("I sent it") ?? null);
      await settle();
      expect(container.querySelector("[data-testid='rekindle-spark']")).not.toBeNull();
      expect(container.querySelectorAll("[data-testid='rekindle-flame']").length).toBeGreaterThan(0);
    } finally {
      unmountScreen();
    }
  });
});
