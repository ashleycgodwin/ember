"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Called when Escape is pressed. Return true to stop the dialog closing. */
  onEscape?: () => boolean | void;
  /** Keeps tall content inside the screen by letting the dialog scroll. */
  scrollable?: boolean;
}

/**
 * A confirmation dialog built on the browser's native <dialog>.
 * showModal() gives us the hard parts for free: focus moves into the dialog,
 * Tab stays inside it, Escape closes it, and the page behind is inert.
 */
export default function Modal({
  open,
  title,
  onClose,
  children,
  onEscape,
  scrollable,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-modal="true"
      aria-labelledby={titleId}
      style={scrollable ? { maxHeight: "calc(100dvh - 2rem)", overflowY: "auto" } : undefined}
      onCancel={(event) => {
        if (onEscape?.() === true) event.preventDefault();
      }}
      onClose={onClose}
      onClick={(event) => {
        // A click on the dark backdrop lands on the <dialog> element itself
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <div className="flex flex-col gap-4 p-6">
        <h2 id={titleId} className="font-typewriter text-xl">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}
