/**
 * Checks the Resurrect panel as a person would use it: opening, drafting,
 * editing, copying, closing. The draft request (`requestDraft`) is stubbed, so
 * no network call is ever made.
 *
 * Feature: resurrect, task 9.2
 * **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 3.4, 3.5, 5.1, 5.2, 8.12, 10.3, 10.5, 10.6, 10.8, 11.6, 12.15, 14.4, 21.15, 21.16, 21.17, 21.19**
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { installMemoryStorage } from "./memoryStorage";
import { contactsStore } from "@/lib/contacts";
import { thresholdsStore } from "@/lib/thresholdStore";
import { useResurrectPanel } from "@/hooks/useResurrectPanel";
import { requestDraft } from "@/lib/resurrectClient";
import { logInteraction } from "@/lib/contacts";
import { HINTS } from "@/lib/resurrectTemplate";
import type { Contact } from "@/types/contact";

vi.mock("@/lib/contacts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/contacts")>();
  return { ...actual, logInteraction: vi.fn(() => undefined) };
});

vi.mock("@/lib/resurrectClient", () => ({ requestDraft: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const requestDraftMock = vi.mocked(requestDraft);

const contact: Contact = {
  id: "c1",
  name: "Dr. Ada Example",
  roleType: "advisor_pi",
  institution: "Example University",
  field: "Astronomy",
  lastContactDate: "2020-01-01",
  createdAt: "2020-01-01",
  updatedAt: "2020-01-01",
};

const AI_DRAFT = {
  ok: true as const,
  draft: { subject: "Hello from Ember", body: "Hello Dr. Example, hope the telescope time went well." },
  source: "ai" as const,
};

let container: HTMLDivElement;
let root: Root;
let opener: HTMLButtonElement;
let currentContact: Contact;

function Host() {
  const { openResurrect, resurrectPanel } = useResurrectPanel();
  return createElement(
    "div",
    null,
    createElement("h1", { tabIndex: -1, "data-resurrect-fallback": "" }, "Page"),
    createElement(
      "button",
      { id: "opener", onClick: (e: React.MouseEvent<HTMLElement>) => openResurrect(currentContact, e.currentTarget) },
      "Resurrect",
    ),
    resurrectPanel,
  );
}

function dialog(): HTMLDialogElement {
  const d = container.querySelector("dialog");
  if (!d) throw new Error("Panel is not open");
  return d;
}

function button(text: string): HTMLButtonElement {
  const found = Array.from(dialog().querySelectorAll<HTMLButtonElement>("button")).find(
    (b) => b.textContent?.trim() === text,
  );
  if (!found) throw new Error(`No button "${text}"`);
  return found;
}

function field(label: string): HTMLInputElement | HTMLTextAreaElement {
  const l = Array.from(dialog().querySelectorAll("label")).find((x) =>
    x.textContent?.trim().startsWith(label),
  );
  if (!l) throw new Error(`No field "${label}"`);
  const el =
    (l.htmlFor ? document.getElementById(l.htmlFor) : null) ??
    l.querySelector("input, textarea");
  if (!el) throw new Error(`Label "${label}" has no control`);
  return el as HTMLInputElement | HTMLTextAreaElement;
}

function radio(label: string): HTMLInputElement {
  const l = Array.from(dialog().querySelectorAll("label")).find(
    (x) => x.textContent?.trim() === label,
  );
  const r = l?.querySelector<HTMLInputElement>("input[type=radio]");
  if (!r) throw new Error(`No radio "${label}"`);
  return r;
}

function typeInto(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")!.set!;
  act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function click(el: Element) {
  act(() => (el as HTMLElement).click());
}

async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
}

async function openPanel() {
  opener.focus();
  click(opener);
  await settle();
}

const status = () => dialog().querySelector('[role="status"]')?.textContent ?? "";
const alertText = () => dialog().querySelector('[role="alert"]')?.textContent ?? "";
const message = () => field("Message") as HTMLTextAreaElement;
const subject = () => field("Subject") as HTMLInputElement;

beforeEach(() => {
  installMemoryStorage();
  contactsStore.invalidate();
  thresholdsStore.invalidate();
  currentContact = contact;
  requestDraftMock.mockReset();
  requestDraftMock.mockResolvedValue(AI_DRAFT);
  vi.mocked(logInteraction).mockClear();

  // jsdom has no real modal dialog. These stubs copy what a browser does:
  // focus moves into the dialog on open, and goes back to the opener on close.
  let previouslyFocused: Element | null = null;
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    previouslyFocused = document.activeElement;
    this.setAttribute("open", "");
    this.querySelector<HTMLElement>("button, input, textarea, a[href]")?.focus();
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    (previouslyFocused as HTMLElement | null)?.focus();
    this.dispatchEvent(new Event("close"));
  };
  window.matchMedia = ((query: string) => ({ matches: false, media: query })) as typeof window.matchMedia;

  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(createElement(Host)));
  opener = container.querySelector<HTMLButtonElement>("#opener")!;
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
});

describe("opening and the tone group", () => {
  it("starts on Quick check-in and asks for exactly one draft", async () => {
    await openPanel();
    expect(radio("Quick check-in").checked).toBe(true);
    expect(requestDraftMock).toHaveBeenCalledTimes(1);
    expect(requestDraftMock.mock.calls[0][1]).toBe("quick_check_in");
    expect(message().value).toBe(AI_DRAFT.draft.body);
    expect(subject().value).toBe(AI_DRAFT.draft.subject);
  });

  it("has the legend 'What kind of message?' and three radio buttons", async () => {
    await openPanel();
    expect(dialog().querySelector("legend")?.textContent).toBe("What kind of message?");
    expect(dialog().querySelectorAll("input[type=radio]")).toHaveLength(3);
  });
});

describe("focus and closing (21.17)", () => {
  it("moves focus into the panel when it opens", async () => {
    await openPanel();
    expect(dialog().contains(document.activeElement)).toBe(true);
  });

  it("keeps focus inside the panel while the person works", async () => {
    await openPanel();
    click(radio("Congratulations"));
    await settle();
    expect(dialog().contains(document.activeElement)).toBe(true);
    typeInto(subject(), "Edited subject");
    expect(dialog().contains(document.activeElement) || document.activeElement === document.body).toBe(true);
    expect(document.activeElement).not.toBe(opener);
  });

  // Note: the Close button and "Not yet" remove the panel from the page without
  // calling dialog.close(). jsdom cannot show whether a real browser then puts
  // focus back on the opener, so only the closing is checked here.
  it("closes on the Close button", async () => {
    await openPanel();
    click(button("Close"));
    await settle();
    expect(container.querySelector("dialog")).toBeNull();
  });

  it("closes on Escape and returns focus to the opener", async () => {
    await openPanel();
    const cancel = new Event("cancel", { cancelable: true });
    act(() => {
      dialog().dispatchEvent(cancel);
    });
    expect(cancel.defaultPrevented).toBe(false); // the browser then closes the dialog
    act(() => dialog().close());
    await settle();
    expect(container.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("'Not yet' closes without logging an interaction", async () => {
    await openPanel();
    click(button("Not yet"));
    await settle();
    expect(container.querySelector("dialog")).toBeNull();
    expect(logInteraction).not.toHaveBeenCalled();
  });
});

describe("when the draft cannot be made (21.15)", () => {
  it("shows the template draft, a role=alert message and 'Try the AI draft again'", async () => {
    requestDraftMock.mockResolvedValue({ ok: false, code: "unreachable" });
    await openPanel();
    expect(subject().value.length).toBeGreaterThan(0);
    expect(message().value).toContain("Dear Dr. Example"); // the template greeting
    expect(alertText().length).toBeGreaterThan(0);
    expect(dialog().querySelector('[role="alert"]')).not.toBeNull();
    expect(button("Try the AI draft again")).toBeTruthy();
  });

  it("'Try the AI draft again' asks again and replaces the template with the new draft", async () => {
    requestDraftMock.mockResolvedValueOnce({ ok: false, code: "busy" });
    await openPanel();
    requestDraftMock.mockResolvedValueOnce(AI_DRAFT);
    click(button("Try the AI draft again"));
    await settle();
    expect(requestDraftMock).toHaveBeenCalledTimes(2);
    expect(message().value).toBe(AI_DRAFT.draft.body);
    expect(alertText()).toBe("");
  });
});

describe("copy (14.4, 21.16)", () => {
  it("shows 'Copied. Paste it into your email.' when the clipboard works", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await openPanel();
    click(button("Copy to clipboard"));
    await settle();
    expect(writeText).toHaveBeenCalledWith(`${AI_DRAFT.draft.subject}\n\n${AI_DRAFT.draft.body}`);
    expect(status()).toBe("Copied. Paste it into your email.");
  });

  it("selects the Message text and shows the hand-copy message when the clipboard is blocked", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("blocked"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await openPanel();
    click(button("Copy to clipboard"));
    await settle();
    const box = message();
    expect(document.activeElement).toBe(box);
    expect(box.selectionStart).toBe(0);
    expect(box.selectionEnd).toBe(box.value.length);
    expect(status()).toMatch(/Ctrl\+C/);
  });

  it("does the same when there is no Clipboard API at all", async () => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    await openPanel();
    click(button("Copy to clipboard"));
    await settle();
    const box = message();
    expect(document.activeElement).toBe(box);
    expect(box.selectionEnd).toBe(box.value.length);
    expect(status()).toMatch(/Cmd\+C/);
  });
});

describe("email link, word count and length hint", () => {
  it("has an empty To address and follows edits to the subject and message", async () => {
    await openPanel();
    typeInto(subject(), "Catching up & coffee?");
    typeInto(message(), "Hi Ada,\nLet's talk.");
    const link = Array.from(dialog().querySelectorAll("a")).find(
      (a) => a.textContent?.trim() === "Open in my email app",
    )!;
    const href = link.getAttribute("href")!;
    expect(href.startsWith("mailto:?")).toBe(true);
    const params = new URLSearchParams(href.slice("mailto:?".length));
    expect(params.get("subject")).toBe("Catching up & coffee?");
    expect(params.get("body")).toBe("Hi Ada,\r\nLet's talk.");
  });

  it("shows the word count and the over-length hint above 119 words", async () => {
    await openPanel();
    typeInto(message(), "one two three");
    expect(dialog().textContent).toContain("3 words");
    expect(dialog().textContent).not.toContain("longer than 119 words");
    typeInto(message(), Array.from({ length: 120 }, () => "word").join(" "));
    expect(dialog().textContent).toContain("120 words");
    expect(dialog().textContent).toContain("longer than 119 words");
  });
});

describe("file reminder (Requirement 15.11)", () => {
  const REMINDER = "Sending a file? Attach it in your email app before you send.";
  const copyButton = () => button("Copy to clipboard");
  const emailLink = () =>
    Array.from(dialog().querySelectorAll("a")).find((a) => a.textContent?.trim() === "Open in my email app")!;
  const reminder = () =>
    Array.from(dialog().querySelectorAll("p")).find((p) => p.textContent === REMINDER) ?? null;

  it("is absent for an ordinary draft and nothing points at it", async () => {
    await openPanel();
    expect(reminder()).toBeNull();
    expect(copyButton().hasAttribute("aria-describedby")).toBe(false);
    expect(emailLink().hasAttribute("aria-describedby")).toBe(false);
  });

  it("appears for the 'Sending what I promised' tone and is linked from both controls", async () => {
    currentContact = { ...contact, promised: "a copy of my resume" };
    await openPanel();
    click(radio("Sending what I promised"));
    await settle();
    const note = reminder();
    expect(note).not.toBeNull();
    expect(note!.id).toBeTruthy();
    expect(note!.getAttribute("role")).toBeNull();
    expect(note!.getAttribute("aria-live")).toBeNull();
    expect(copyButton().getAttribute("aria-describedby")).toBe(note!.id);
    expect(emailLink().getAttribute("aria-describedby")).toBe(note!.id);
  });

  it("does not appear for 'Sending what I promised' when there is no promise to send", async () => {
    await openPanel();
    click(radio("Sending what I promised"));
    await settle();
    expect(reminder()).toBeNull();
  });

  it("appears in Quick check-in when the draft says 'attached', and when the person types it", async () => {
    requestDraftMock.mockResolvedValue({
      ok: true as const,
      draft: { subject: "Hello", body: "I have attached my resume." },
      source: "ai" as const,
    });
    await openPanel();
    expect(reminder()).not.toBeNull();
    // Removing the word hides it again; typing it into the subject shows it again.
    typeInto(message(), "I would love to hear from you.");
    expect(reminder()).toBeNull();
    typeInto(subject(), "Resume Attached");
    expect(reminder()).not.toBeNull();
    typeInto(subject(), "Hello");
    typeInto(message(), "It comes along with this email.");
    expect(reminder()).not.toBeNull();
    typeInto(message(), "The unattached part is fine.");
    expect(reminder()).toBeNull();
  });

  it("never changes the card", async () => {
    currentContact = { ...contact, promised: "a copy of my resume" };
    await openPanel();
    click(radio("Sending what I promised"));
    await settle();
    expect(logInteraction).not.toHaveBeenCalled();
  });
});

describe("what is stored and shown (21.19, 8.12)", () => {
  it("never writes the draft to localStorage", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const lsSet = vi.spyOn(window.localStorage, "setItem");
    await openPanel();
    typeInto(message(), "A private draft that must not be saved");
    click(radio("Congratulations"));
    await settle();
    const written = [...setItem.mock.calls, ...lsSet.mock.calls].map((c) => String(c[1]));
    expect(written.some((v) => v.includes("A private draft"))).toBe(false);
    expect(written.some((v) => v.includes(AI_DRAFT.draft.body))).toBe(false);
  });

  it("shows a body containing <b> as literal text, not markup", async () => {
    requestDraftMock.mockResolvedValue({
      ok: true,
      draft: { subject: "Hi", body: "Hello <b>bold</b> friend" },
      source: "ai",
    });
    await openPanel();
    expect(message().value).toBe("Hello <b>bold</b> friend");
    expect(dialog().querySelector("b")).toBeNull();
  });

  it("shows the AI disclosure for an AI draft", async () => {
    await openPanel();
    expect(dialog().textContent).toContain("Drafted with AI from this card");
    expect(dialog().textContent).toContain("Claude API");
  });

  it("shows the example-draft notice in demo mode", async () => {
    requestDraftMock.mockResolvedValue({ ok: true, draft: AI_DRAFT.draft, source: "example" });
    await openPanel();
    expect(dialog().textContent).toContain("This is an example draft, not written from this card.");
    expect(dialog().textContent).not.toContain("Drafted with AI");
  });
});

describe("changing the tone", () => {
  it("asks before replacing edits, and 'Keep my edits' keeps them", async () => {
    await openPanel();
    typeInto(message(), "My own careful words");
    click(radio("Congratulations"));
    await settle();
    expect(dialog().textContent).toContain("Replace your edits with a fresh draft?");
    expect(requestDraftMock).toHaveBeenCalledTimes(1);
    click(button("Keep my edits"));
    await settle();
    expect(message().value).toBe("My own careful words");
    expect(requestDraftMock).toHaveBeenCalledTimes(1);
  });

  it("'Replace' asks for a fresh draft in the new tone", async () => {
    await openPanel();
    typeInto(message(), "My own careful words");
    click(radio("Congratulations"));
    await settle();
    requestDraftMock.mockResolvedValue({ ok: true, draft: { subject: "Congrats", body: "Congratulations!" }, source: "ai" });
    click(button("Replace"));
    await settle();
    expect(requestDraftMock).toHaveBeenCalledTimes(2);
    expect(requestDraftMock.mock.calls[1][1]).toBe("congratulations");
    expect(message().value).toBe("Congratulations!");
  });

  it("changes tone without asking when nothing was edited", async () => {
    await openPanel();
    click(radio("Congratulations"));
    await settle();
    expect(dialog().textContent).not.toContain("Replace your edits");
    expect(requestDraftMock).toHaveBeenCalledTimes(2);
  });

  it("shows the hint when 'Sending what I promised' has no saved promise", async () => {
    await openPanel();
    click(radio("Sending what I promised"));
    await settle();
    expect(dialog().textContent).toContain(HINTS.no_promise);
  });

  it("shows the hint when 'Congratulations' has no occasion", async () => {
    await openPanel();
    click(radio("Congratulations"));
    await settle();
    expect(dialog().textContent).toContain(HINTS.no_occasion);
  });

  it("shows no promise hint when the card has a saved promise", async () => {
    currentContact = { ...contact, promised: "the survey data" };
    await openPanel();
    click(radio("Sending what I promised"));
    await settle();
    expect(dialog().textContent).not.toContain(HINTS.no_promise);
  });

  it("lets a slow old reply never overwrite a newer draft", async () => {
    const pending: Array<(v: Awaited<ReturnType<typeof requestDraft>>) => void> = [];
    requestDraftMock.mockImplementation(
      () => new Promise((resolve) => pending.push(resolve)),
    );
    await openPanel();
    expect(pending).toHaveLength(1);
    click(radio("Congratulations"));
    await settle();
    expect(pending).toHaveLength(2);
    // The newer reply arrives first, then the older one.
    await act(async () => {
      pending[1]({ ok: true, draft: { subject: "New", body: "Newer draft" }, source: "ai" });
    });
    await act(async () => {
      pending[0]({ ok: true, draft: { subject: "Old", body: "Older draft" }, source: "ai" });
    });
    await settle();
    expect(message().value).toBe("Newer draft");
    expect(subject().value).toBe("New");
  });
});
