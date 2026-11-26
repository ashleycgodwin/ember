// @vitest-environment jsdom
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Modal from "@/components/ui/Modal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function show(props: { onEscape?: () => boolean | void; scrollable?: boolean } = {}) {
  const onClose = vi.fn();
  act(() =>
    root.render(createElement(Modal, { open: true, title: "Hello", onClose, ...props } as never, "body")),
  );
  return { onClose, dialog: container.querySelector("dialog") as HTMLDialogElement };
}

describe("Modal", () => {
  it("still calls onClose on the dialog close event and on a backdrop click", () => {
    const { onClose, dialog } = show();
    act(() => {
      dialog.dispatchEvent(new Event("close"));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => {
      dialog.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("calls onEscape on cancel and leaves the default alone when it returns nothing", () => {
    const onEscape = vi.fn();
    const { dialog } = show({ onEscape });
    const event = new Event("cancel", { cancelable: true });
    act(() => {
      dialog.dispatchEvent(event);
    });
    expect(onEscape).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(false);
  });

  it("prevents the default when onEscape returns true", () => {
    const { dialog } = show({ onEscape: () => true });
    const event = new Event("cancel", { cancelable: true });
    act(() => {
      dialog.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
  });

  it("does nothing special on cancel without onEscape", () => {
    const { dialog } = show();
    const event = new Event("cancel", { cancelable: true });
    act(() => {
      dialog.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
  });

  it("adds the scroll limits only when scrollable", () => {
    expect(show().dialog.style.overflowY).toBe("");
    const { dialog } = show({ scrollable: true });
    expect(dialog.style.maxHeight).toBe("calc(100dvh - 2rem)");
    expect(dialog.style.overflowY).toBe("auto");
  });
});
