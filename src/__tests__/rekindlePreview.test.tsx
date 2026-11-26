/**
 * Rekindle preview: hidden from screen readers, no spark or flames with
 * reduced motion, one "finished" signal, pauses when the tab is hidden,
 * and the CSS only animates transform and opacity.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import RekindlePreview from "@/components/resurrect/RekindlePreview";
import { DEFAULT_THRESHOLDS } from "@/lib/thresholds";
import type { Contact } from "@/types/contact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const before: Contact = {
  id: "c1",
  name: "Dr. Ada Okafor",
  institution: "Northfield University",
  field: "Physics",
  roleType: "advisor_pi",
  lastContactDate: "2020-01-01",
  createdAt: "2020-01-01T00:00:00.000Z",
  updatedAt: "2020-01-01T00:00:00.000Z",
};
const after: Contact = { ...before, lastContactDate: "2999-01-01" };

let container: HTMLDivElement;
let root: Root;

function stubMotion(reduce: boolean) {
  vi.stubGlobal(
    "matchMedia",
    (q: string) =>
      ({
        matches: reduce && q.includes("reduce"),
        media: q,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

function show(onEnd: () => void = () => {}) {
  act(() =>
    root.render(
      createElement(RekindlePreview, { before, after, config: DEFAULT_THRESHOLDS, onEnd }),
    ),
  );
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  stubMotion(false);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  Object.defineProperty(document, "hidden", { configurable: true, value: false });
});

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`);

describe("RekindlePreview", () => {
  it("hides both card layers from screen readers and shows identical text", () => {
    show();
    const b = q("rekindle-before")!;
    const a = q("rekindle-after")!;
    expect(b.getAttribute("aria-hidden")).toBe("true");
    expect(a.getAttribute("aria-hidden")).toBe("true");
    expect(a.textContent).toContain("Dr. Ada Okafor");
    // Only the decorative state badge and ember glyph may differ.
    const strip = (el: Element) =>
      [...el.querySelectorAll("h2, p")].map((n) => n.textContent).join("|");
    expect(strip(a)).toBe(strip(b));
  });

  it("makes spark and flame layers hidden, unfocusable and click-through", () => {
    show();
    const decor = q("rekindle-decor")!;
    expect(decor.getAttribute("aria-hidden")).toBe("true");
    expect(decor.className).toContain("pointer-events-none");
    expect(q("rekindle-spark")).not.toBeNull();
    expect(container.querySelectorAll('[data-testid="rekindle-flame"]').length).toBe(3);
    expect(decor.querySelectorAll("a, button, input, [tabindex]").length).toBe(0);
  });

  it("renders no spark or flames with reduced motion", () => {
    stubMotion(true);
    show();
    expect(q("rekindle-spark")).toBeNull();
    expect(q("rekindle-decor")).toBeNull();
    expect(container.querySelectorAll('[data-testid="rekindle-flame"]').length).toBe(0);
    expect(q("rekindle-after")).not.toBeNull();
  });

  it("calls onEnd once when the after layer finishes", () => {
    const onEnd = vi.fn();
    show(onEnd);
    const a = q("rekindle-after")!;
    act(() => void a.dispatchEvent(new Event("animationend", { bubbles: true })));
    act(() => void a.dispatchEvent(new Event("animationend", { bubbles: true })));
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("pauses while the tab is hidden and resumes when visible", () => {
    show();
    const root_ = q("rekindle-preview")!;
    expect(root_.classList.contains("rekindle-paused")).toBe(false);
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(root_.classList.contains("rekindle-paused")).toBe(true);
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(root_.classList.contains("rekindle-paused")).toBe(false);
  });
});

describe("rekindle CSS", () => {
  const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

  it("animates only transform and opacity in the ember keyframes", () => {
    const names = ["ember-spark-fall", "ember-flame", "ember-fade-in", "ember-fade-out"];
    for (const name of names) {
      const start = css.indexOf(`@keyframes ${name}`);
      expect(start).toBeGreaterThan(-1);
      // Walk to the matching closing brace of the @keyframes block.
      let depth = 0;
      let end = start;
      for (let i = css.indexOf("{", start); i < css.length; i++) {
        if (css[i] === "{") depth++;
        if (css[i] === "}" && --depth === 0) {
          end = i;
          break;
        }
      }
      const body = css.slice(css.indexOf("{", start) + 1, end);
      const props = [...body.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
      expect(props.length).toBeGreaterThan(0);
      for (const p of props) expect(["transform", "opacity"]).toContain(p);
    }
  });

  it("defines the rekindle classes and a reduced-motion block", () => {
    for (const c of [".rekindle-spark", ".rekindle-flames", ".rekindle-after", ".rekindle-before", ".rekindle-paused"]) {
      expect(css).toContain(c);
    }
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.rekindle-spark/);
  });
});
