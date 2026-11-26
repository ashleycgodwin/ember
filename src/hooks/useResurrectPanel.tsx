"use client";

import { useCallback, useRef, useState, type ReactElement } from "react";
import ResurrectPanel from "@/components/resurrect/ResurrectPanel";
import type { Contact } from "@/types/contact";

interface UseResurrectPanel {
  /** Opens the panel for a card. Does nothing while a panel is already open. */
  openResurrect: (contact: Contact, openerElement: HTMLElement | null) => void;
  /** Render this once at the top level of the screen, outside any list row. */
  resurrectPanel: ReactElement | null;
}

/**
 * Owns the Resurrect panel for a screen. The panel works from a snapshot of the
 * card taken when it opens, so it stays on screen even after the card changes
 * (for example, an Ash card leaving The Ashes after "I sent it").
 */
export function useResurrectPanel(): UseResurrectPanel {
  const [snapshot, setSnapshot] = useState<Contact | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const reasonRef = useRef<"sent" | "cancelled">("cancelled");
  // Tracks "open" synchronously so two quick presses cannot open two panels.
  const snapshotOpenRef = useRef(false);

  const openResurrect = useCallback(
    (contact: Contact, openerElement: HTMLElement | null) => {
      // A panel is already open: keep it as it is.
      if (snapshotOpenRef.current) return;
      snapshotOpenRef.current = true;
      openerRef.current = openerElement;
      reasonRef.current = "cancelled";
      setSnapshot({ ...contact });
    },
    [],
  );

  const handleFinished = useCallback((reason: "sent" | "cancelled") => {
    reasonRef.current = reason;
  }, []);

  const handleClose = useCallback(() => {
    const reason = reasonRef.current;
    const opener = openerRef.current;
    openerRef.current = null;
    snapshotOpenRef.current = false;
    setSnapshot(null);

    // After the panel is gone, put focus back where the person was. After a send
    // we always move it. After any other close we move it only if focus was lost
    // (or is already on the opener), so we never pull it from somewhere the
    // person chose on purpose.
    requestAnimationFrame(() => {
      if (reason !== "sent") {
        const active = document.activeElement;
        const focusLost =
          !active || active === document.body || !document.contains(active);
        if (!focusLost && active !== opener) return;
      }
      const target =
        opener && opener.isConnected
          ? opener
          : document.querySelector<HTMLElement>("[data-resurrect-fallback]");
      target?.focus();
    });
  }, []);

  const resurrectPanel = snapshot ? (
    <ResurrectPanel contact={snapshot} onClose={handleClose} onFinished={handleFinished} />
  ) : null;

  return { openResurrect, resurrectPanel };
}

export default useResurrectPanel;
