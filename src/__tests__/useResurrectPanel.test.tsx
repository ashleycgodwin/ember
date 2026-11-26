/**
 * Checks the hook that opens the Resurrect panel: it keeps a snapshot of the
 * card, and after "I sent it" it puts keyboard focus back on the page.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { installMemoryStorage } from "./memoryStorage";
import { contactsStore } from "@/lib/contacts";
import { thresholdsStore } from "@/lib/thresholdStore";
import { useResurrectPanel } from "@/hooks/useResurrectPanel";
import type { Contact } from "@/types/contact";

vi.mock("@/lib/contacts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/contacts")>();
  return {
    ...actual,
    logInteraction: vi.fn((id: string) => ({
      id,
      name: "Dr. Example",
      roleType: "advisor_pi",
      lastContactDate: "2030-01-01",
      createdAt: "2030-01-01",
      updatedAt: "2030-01-01",
    })),
  };
});

vi.mock("@/lib/resurrectClient", () => ({
  requestDraft: vi.fn(async () => ({
    ok: true,
    draft: { subject: "Hello", body: "Hello Dr. Example, hope all is well." },
    source: "ai",
  })),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const contact: Contact = {
  id: "c1",
  name: "Dr. Example",
  roleType: "advisor_pi",
  lastContactDate: "2020-01-01",
  createdAt: "2020-01-01",
  updatedAt: "2020-01-01",
};

let container: HTMLDivElement;
let root: Root;

/** A small screen: a live list, one opener per card, and a heading to fall back to. */
function Host() {
  const [list, setList] = useState<Contact[]>([contact]);
  const { openResurrect, resurrectPanel } = useResurrectPanel();
  return createElement(
    "div",
    null,
    createElement("h1", { tabIndex: -1, "data-resurrect-fallback": "", id: "fallback" }, "Page"),
    createElement("button", { id: "drop", onClick: () => setList([]) }, "Drop"),
    ...list.map((c) =>
      createElement(
        "button",
        { key: c.id, id: "opener", onClick: (e: React.MouseEvent<HTMLElement>) => openResurrect(c, e.currentTarget) },
        `Resurrect ${c.name}`,
      ),
    ),
    resurrectPanel,
  );
}

function click(el: Element | null) {
  act(() => (el as HTMLElement).click());
}

function byText(text: string): HTMLElement {
  const found = Array.from(container.querySelectorAll<HTMLElement>("button")).find(
    (b) => b.textContent?.trim() === text,
  );
  if (!found) throw new Error(`No button "${text}"`);
  return found;
}

async function nextFrames() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
}

beforeEach(() => {
  installMemoryStorage();
  contactsStore.invalidate();
  thresholdsStore.invalidate();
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
  act(() => root.render(createElement(Host)));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
});

async function openPanel() {
  click(container.querySelector("#opener"));
  await nextFrames();
}

async function sendAndFinish() {
  click(byText("I sent it"));
  click(byText("Skip"));
  click(byText("Done"));
  await nextFrames();
}

describe("useResurrectPanel", () => {
  it("shows no panel until opened, then shows it with the card's name", async () => {
    expect(container.querySelector("dialog")).toBeNull();
    await openPanel();
    expect(container.querySelector("dialog h2")?.textContent).toBe("Rekindle Dr. Example");
  });

  it("keeps the panel on screen when the live list drops the card", async () => {
    await openPanel();
    click(container.querySelector("#drop"));
    expect(container.querySelector("#opener")).toBeNull();
    expect(container.querySelector("dialog h2")?.textContent).toBe("Rekindle Dr. Example");
  });

  it("ignores a second open while the panel is already open", async () => {
    await openPanel();
    const first = container.querySelector("dialog");
    click(container.querySelector("#opener"));
    await nextFrames();
    expect(container.querySelectorAll("dialog")).toHaveLength(1);
    expect(container.querySelector("dialog")).toBe(first);
  });

  it("after 'I sent it' and 'Done', returns focus to the opener when it is still there", async () => {
    await openPanel();
    await sendAndFinish();
    expect(container.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(container.querySelector("#opener"));
  });

  it("after 'I sent it' and 'Done', returns focus to the fallback when the opener is gone", async () => {
    await openPanel();
    click(container.querySelector("#drop"));
    await sendAndFinish();
    expect(container.querySelector("#opener")).toBeNull();
    expect(document.activeElement).toBe(container.querySelector("[data-resurrect-fallback]"));
  });

  it("returns focus to the opener after 'Not yet' when focus was lost", async () => {
    await openPanel();
    (document.activeElement as HTMLElement | null)?.blur();
    click(byText("Not yet"));
    await nextFrames();
    expect(container.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(container.querySelector("#opener"));
  });

  it("returns focus to the opener after the Close button when focus was lost", async () => {
    await openPanel();
    (document.activeElement as HTMLElement | null)?.blur();
    click(byText("Close"));
    await nextFrames();
    expect(container.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(container.querySelector("#opener"));
  });

  it("returns focus to the opener after Escape when focus was lost", async () => {
    await openPanel();
    (document.activeElement as HTMLElement | null)?.blur();
    act(() => {
      const dialog = container.querySelector("dialog")!;
      dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
      dialog.removeAttribute("open");
      dialog.dispatchEvent(new Event("close"));
    });
    await nextFrames();
    expect(container.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(container.querySelector("#opener"));
  });

  it("returns focus to the fallback heading after a cancelled close when the opener is gone", async () => {
    await openPanel();
    click(container.querySelector("#drop"));
    (document.activeElement as HTMLElement | null)?.blur();
    click(byText("Not yet"));
    await nextFrames();
    expect(container.querySelector("#opener")).toBeNull();
    expect(document.activeElement).toBe(container.querySelector("[data-resurrect-fallback]"));
  });

  it("does not steal focus from another element after a cancelled close", async () => {
    await openPanel();
    const drop = container.querySelector<HTMLElement>("#drop")!;
    click(byText("Not yet"));
    drop.focus(); // the person moved here on purpose before the next frame
    await nextFrames();
    expect(document.activeElement).toBe(drop);
  });

  it("can be opened again after it closes", async () => {
    await openPanel();
    click(byText("Not yet"));
    await nextFrames();
    await openPanel();
    expect(container.querySelector("dialog h2")?.textContent).toBe("Rekindle Dr. Example");
  });
});
