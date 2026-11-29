/** The "saved only in this browser" note shows on the Card File and Settings pages. */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { installMemoryStorage } from "./memoryStorage";
import { contactsStore, createContact, saveContacts, todayISO } from "@/lib/contacts";
import { thresholdsStore } from "@/lib/thresholdStore";
import CardFile from "@/components/card/CardFile";
import SettingsPage from "@/app/settings/page";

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

const NOTE = "Your cards are saved privately in this browser. They won't appear on another device or browser.";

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

const text = () => container.textContent?.replace(/\s+/g, " ") ?? "";

describe("storage note", () => {
  it("shows under the search bar when the card file has cards", () => {
    createContact({ name: "Dr. Example", roleType: "mentor", lastContactDate: todayISO() });
    act(() => root.render(createElement(CardFile)));
    expect(text()).toContain(NOTE);
  });

  it("still shows when the card file is empty", () => {
    saveContacts([]);
    act(() => root.render(createElement(CardFile)));
    expect(text()).toContain("Your card file is empty.");
    expect(text()).toContain(NOTE);
  });

  it("shows on the Settings page", () => {
    act(() => root.render(createElement(SettingsPage)));
    expect(text()).toContain(NOTE);
  });
});
