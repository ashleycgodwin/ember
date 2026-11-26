// @vitest-environment jsdom
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useReducedMotion } from "@/hooks/useReducedMotion";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe() {
  return createElement("span", null, String(useReducedMotion()));
}

function fakeMatchMedia(initial: boolean) {
  const listeners = new Set<() => void>();
  const list = {
    matches: initial,
    media: "",
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  window.matchMedia = (() => list) as unknown as typeof window.matchMedia;
  return {
    listeners,
    set(value: boolean) {
      list.matches = value;
      listeners.forEach((fn) => fn());
    },
  };
}

let container: HTMLDivElement;
let root: Root;
const original = window.matchMedia;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.matchMedia = original;
});

const text = () => container.textContent;

describe("useReducedMotion", () => {
  it("is false by default", () => {
    fakeMatchMedia(false);
    act(() => root.render(createElement(Probe)));
    expect(text()).toBe("false");
  });

  it("is true when the preference matches", () => {
    fakeMatchMedia(true);
    act(() => root.render(createElement(Probe)));
    expect(text()).toBe("true");
  });

  it("reacts to a change event and unsubscribes on unmount", () => {
    const media = fakeMatchMedia(false);
    act(() => root.render(createElement(Probe)));
    act(() => media.set(true));
    expect(text()).toBe("true");
    act(() => root.unmount());
    expect(media.listeners.size).toBe(0);
    root = createRoot(container);
  });

  it("is false when matchMedia is missing", () => {
    (window as { matchMedia?: unknown }).matchMedia = undefined;
    act(() => root.render(createElement(Probe)));
    expect(text()).toBe("false");
  });
});
