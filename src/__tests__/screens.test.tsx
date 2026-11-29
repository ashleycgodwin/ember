/**
 * Screen-level checks: renders the real components in a browser-like
 * environment and drives them the way a person would (typing, clicking,
 * pressing arrow keys). These back up the hand-test criteria in requirements.md.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { installMemoryStorage } from "./memoryStorage";
import { contactsStore, createContact, loadContacts, todayISO } from "@/lib/contacts";
import { loadThresholds, thresholdsStore } from "@/lib/thresholdStore";
import { DEFAULT_THRESHOLDS } from "@/lib/thresholds";
import type { Contact, ContactInput } from "@/types/contact";
import ContactForm from "@/components/contact/ContactForm";
import CardStack from "@/components/card/CardStack";
import CardFile from "@/components/card/CardFile";
import SettingsForm from "@/components/settings/SettingsForm";
import AshesList from "@/components/ashes/AshesList";
import { getCardState } from "@/lib/aging";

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

// ─── Tiny helpers for driving the screen ─────────────────────────────────────

let container: HTMLDivElement;
let root: Root;

function render(ui: React.ReactElement) {
  act(() => root.render(ui));
}

function type(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
  act(() => void el.dispatchEvent(new Event("input", { bubbles: true })));
}

function choose(el: HTMLSelectElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, value);
  act(() => void el.dispatchEvent(new Event("change", { bubbles: true })));
}

function click(el: Element) {
  act(() => (el as HTMLElement).click());
}

function pressKey(key: string) {
  act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
}

function byText(selector: string, text: string): HTMLElement {
  const found = Array.from(container.querySelectorAll<HTMLElement>(selector)).find(
    (el) => el.textContent?.trim() === text
  );
  if (!found) throw new Error(`No <${selector}> with text "${text}"`);
  return found;
}

const q = <T extends Element>(selector: string) => container.querySelector<T>(selector)!;
const qa = <T extends Element>(selector: string) => Array.from(container.querySelectorAll<T>(selector));

function seed(overrides: Partial<ContactInput> = {}): Contact {
  return createContact({
    name: "Dr. Example",
    roleType: "advisor_pi",
    lastContactDate: todayISO(),
    ...overrides,
  });
}

beforeEach(() => {
  installMemoryStorage();
  contactsStore.invalidate();
  thresholdsStore.invalidate();
  window.sessionStorage.clear();

  // jsdom doesn't implement <dialog> modals or matchMedia, so give it minimal versions
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  window.matchMedia = ((query: string) => ({ matches: false, media: query })) as typeof window.matchMedia;

  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

// ─── Add / edit form ─────────────────────────────────────────────────────────

describe("ContactForm", () => {
  const renderForm = (onSubmit = vi.fn(), initialValues?: Contact) => {
    render(createElement(ContactForm, { onSubmit, onCancel: vi.fn(), initialValues }));
    return onSubmit;
  };

  it("offers exactly the eight role types, in order (REQ-2.1)", () => {
    renderForm();
    const labels = qa<HTMLOptionElement>("select option").map((o) => o.textContent);
    expect(labels).toEqual([
      "Advisor / PI",
      "Committee Member",
      "Mentor",
      "Target Company Contact",
      "Hiring Manager / Recruiter",
      "Collaborator",
      "Letter Writer",
      "Conference Contact",
    ]);
  });

  it("labels the institution field 'Their institution' with a hint (Resurrect pass one)", () => {
    renderForm();
    const label = qa<HTMLLabelElement>("label").find((l) => l.textContent?.trim().startsWith("Their institution"));
    expect(label).toBeDefined();
    expect(qa<HTMLLabelElement>("label").some((l) => l.textContent?.trim() === "Institution")).toBe(false);
    const input = document.getElementById(label!.htmlFor) as HTMLInputElement;
    expect(container.textContent).toContain("Where they work or study.");
    const hintId = input.getAttribute("aria-describedby");
    expect(hintId).toBeTruthy();
    expect(document.getElementById(hintId!.split(" ")[0])?.textContent).toBe("Where they work or study.");
  });
  it("starts with today as the last contact date (REQ-4.2)", () => {
    renderForm();
    expect(qa<HTMLInputElement>('input[type="date"]').at(-1)!.value).toBe(todayISO());
  });

  it("won't save without a name, and says why (REQ-4.1)", () => {
    const onSubmit = renderForm();
    click(byText("button", "Save contact"));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Please enter a name.");
  });

  it("saves with just a name, role and date (REQ-1.1)", () => {
    const onSubmit = renderForm();
    type(q<HTMLInputElement>('input:not([type])'), "  Dr. Ada Example ");
    click(byText("button", "Save contact"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const saved = onSubmit.mock.calls[0][0] as ContactInput;
    expect(saved.name).toBe("Dr. Ada Example");
    expect(saved.roleType).toBe("advisor_pi");
    expect(saved.lastContactDate).toBe(todayISO());
    expect(saved.institution).toBeUndefined();
  });

  it("only shows Mode for hiring managers/recruiters, and requires it (REQ-2.2)", () => {
    const onSubmit = renderForm();
    expect(container.textContent).not.toContain("Actively job searching");

    choose(q<HTMLSelectElement>("select"), "hiring_manager_recruiter");
    expect(container.textContent).toContain("Actively job searching");
    expect(container.textContent).toContain("Maintaining the relationship");

    type(q<HTMLInputElement>('input:not([type])'), "Sam Recruiter");
    click(byText("button", "Save contact"));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Pick a mode");

    click(qa<HTMLInputElement>('input[type="radio"]')[0]);
    click(byText("button", "Save contact"));
    expect((onSubmit.mock.calls[0][0] as ContactInput).recruiterMode).toBe("active");

    choose(q<HTMLSelectElement>("select"), "mentor");
    expect(container.textContent).not.toContain("Actively job searching");
  });

  it("rejects a custom threshold that isn't a whole number of days (REQ-9.4)", () => {
    const onSubmit = renderForm();
    type(q<HTMLInputElement>('input:not([type])'), "Dr. Example");
    type(q<HTMLInputElement>('input[type="number"]'), "2.5");
    click(byText("button", "Save contact"));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(container.textContent).toContain("whole number of days");
  });

  it("opens with every saved value filled in when editing (REQ-5.1)", () => {
    const existing = seed({ institution: "Example University", notes: "Met at a poster session" });
    renderForm(vi.fn(), existing);
    const values = qa<HTMLInputElement | HTMLTextAreaElement>("input, textarea").map((el) => el.value);
    expect(values).toContain("Dr. Example");
    expect(values).toContain("Example University");
    expect(values).toContain("Met at a poster session");
  });
});

// ─── The spinning card stack ─────────────────────────────────────────────────

describe("CardStack", () => {
  const three = () =>
    ["Ada", "Bea", "Cy"].map((name) =>
      seed({ name, roleType: "mentor" })
    );

  const where = () => q<HTMLElement>('[aria-live="polite"]').textContent;

  function renderStack(contacts: Contact[]) {
    render(createElement(CardStack, { contacts, config: DEFAULT_THRESHOLDS }));
  }

  it("flips with the right and left arrow keys, and wraps around (REQ-7.2)", () => {
    vi.useFakeTimers();
    renderStack(three());
    expect(where()).toBe("Ada, card 1 of 3");

    pressKey("ArrowRight");
    act(() => void vi.advanceTimersByTime(400));
    expect(where()).toBe("Bea, card 2 of 3");

    pressKey("ArrowRight");
    act(() => void vi.advanceTimersByTime(400));
    pressKey("ArrowRight");
    act(() => void vi.advanceTimersByTime(400));
    expect(where()).toBe("Ada, card 1 of 3"); // wrapped forward

    pressKey("ArrowLeft");
    act(() => void vi.advanceTimersByTime(400));
    expect(where()).toBe("Cy, card 3 of 3"); // wrapped back
  });

  it("flips with the Next and Previous buttons too", () => {
    vi.useFakeTimers();
    renderStack(three());
    click(q('button[aria-label="Next card"]'));
    act(() => void vi.advanceTimersByTime(400));
    expect(where()).toBe("Bea, card 2 of 3");
    click(q('button[aria-label="Previous card"]'));
    act(() => void vi.advanceTimersByTime(400));
    expect(where()).toBe("Ada, card 1 of 3");
  });

  it("leaves the arrow keys alone while someone is typing in a field", () => {
    vi.useFakeTimers();
    renderStack(three());
    const box = document.createElement("input");
    document.body.appendChild(box);
    box.focus();
    pressKey("ArrowRight");
    act(() => void vi.advanceTimersByTime(400));
    expect(where()).toBe("Ada, card 1 of 3");
    box.remove();
  });

  it("shows the friendly empty state (REQ-7.1)", () => {
    renderStack([]);
    expect(container.textContent).toContain("Your card file is empty.");
    expect(container.textContent).toContain("Add your first contact to get started.");
  });

  it("gives the card an accessible name and opens it with Enter (REQ-7.3)", () => {
    const onCardClick = vi.fn();
    const [first] = three();
    render(createElement(CardStack, { contacts: [first], config: DEFAULT_THRESHOLDS, onCardClick }));
    const card = q<HTMLElement>('[role="button"]');
    expect(card.getAttribute("aria-label")).toContain("Ada");
    expect(card.tabIndex).toBe(0);
    act(() => void card.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(onCardClick).toHaveBeenCalledTimes(1);
  });
});

// ─── The card file page: search + The Ashes separation ───────────────────────

describe("CardFile", () => {
  const where = () => q<HTMLElement>('[aria-live="polite"]').textContent;
  const search = (text: string) => type(q<HTMLInputElement>('input[type="search"]'), text);

  beforeEach(() => {
    seed({ name: "Maria Lopez", field: "Astronomy" });
    seed({ name: "Jonas Weber", field: "Linguistics" });
    seed({ name: "Priya Nair", field: "Materials Science" });
    seed({ name: "Old Friend", field: "Astronomy", lastContactDate: "2020-01-01" }); // long dormant
  });

  it("searches by name, ignoring upper/lower case (REQ-8.1)", () => {
    render(createElement(CardFile));
    search("MARIA");
    expect(where()).toBe("Maria Lopez, card 1 of 1");
  });

  it("searches by field (REQ-8.1)", () => {
    render(createElement(CardFile));
    search("linguist");
    expect(where()).toBe("Jonas Weber, card 1 of 1");
  });

  it("says so when nothing matches, and recovers when cleared (REQ-8.1)", () => {
    render(createElement(CardFile));
    search("zzzz");
    expect(container.textContent).toContain("No contacts match your search.");
    click(q('button[aria-label="Clear search"]'));
    expect(where()).toContain("of 3");
  });

  it("keeps Ash contacts out of the stack and out of search results (REQ-7.4, REQ-8.2)", () => {
    render(createElement(CardFile));
    expect(where()).toContain("of 3");
    expect(container.textContent).toContain("1 connection is resting in");
    search("Old Friend");
    expect(container.textContent).toContain("No contacts match your search.");
  });
});

// ─── Settings ────────────────────────────────────────────────────────────────

describe("SettingsForm", () => {
  const inputs = () => qa<HTMLInputElement>('input[type="number"]');

  it("shows nine editable rows with the default days (REQ-9.2)", () => {
    render(createElement(SettingsForm));
    expect(inputs().map((i) => i.value)).toEqual(
      ["14", "30", "30", "30", "7", "45", "45", "60", "90"]
    );
  });

  it("saves a change to localStorage (REQ-9.2, REQ-1.3)", () => {
    render(createElement(SettingsForm));
    type(inputs()[0], "21");
    click(byText("button", "Save settings"));
    expect(container.textContent).toContain("Settings saved.");
    thresholdsStore.invalidate();
    expect(loadThresholds().advisor_pi).toBe(21);
  });

  it("refuses an invalid number and saves nothing", () => {
    render(createElement(SettingsForm));
    type(inputs()[0], "0");
    click(byText("button", "Save settings"));
    expect(container.textContent).toContain("whole number of days");
    thresholdsStore.invalidate();
    expect(loadThresholds().advisor_pi).toBe(14);
  });

  it("asks before resetting, then restores every default (REQ-9.3)", () => {
    render(createElement(SettingsForm));
    type(inputs()[0], "99");
    click(byText("button", "Save settings"));
    thresholdsStore.invalidate();
    expect(loadThresholds().advisor_pi).toBe(99);

    click(byText("button", "Reset to defaults"));
    expect(q("dialog").hasAttribute("open")).toBe(true); // confirmation is showing
    expect(loadThresholds().advisor_pi).toBe(99); // nothing reset yet

    click(byText("button", "Yes, reset"));
    thresholdsStore.invalidate();
    expect(loadThresholds().advisor_pi).toBe(14);
    expect(inputs()[0].value).toBe("14");
  });

  it("a changed global default moves a card's state (REQ-2.3)", () => {
    const collaborator = seed({ roleType: "collaborator", lastContactDate: "2000-01-01" });
    expect(getCardState(collaborator, loadThresholds())).toBe("ash");
  });
});

// ─── The Ashes ───────────────────────────────────────────────────────────────

describe("AshesList", () => {
  it("lists dormant contacts and rekindles one back to Glowing (REQ-5.2, REQ-7.4)", () => {
    seed({ name: "Fresh Contact" });
    const dormant = seed({ name: "Resting Contact", lastContactDate: "2020-01-01" });

    render(createElement(AshesList));
    expect(container.textContent).toContain("Resting Contact");
    expect(container.textContent).not.toContain("Fresh Contact");

    click(q('button[aria-label="Log interaction with Resting Contact"]'));
    expect(container.textContent).toContain("The Ashes are quiet.");

    const updated = loadContacts().find((c) => c.id === dormant.id)!;
    expect(updated.lastContactDate).toBe(todayISO());
    expect(getCardState(updated, DEFAULT_THRESHOLDS)).toBe("glowing");
  });

  it("shows the quiet message when nothing is dormant", () => {
    render(createElement(AshesList));
    expect(container.textContent).toContain("The Ashes are quiet. No dormant contacts right now.");
  });
});
