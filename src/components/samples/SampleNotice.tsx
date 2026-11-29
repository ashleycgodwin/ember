"use client";

import { useRef, useState } from "react";
import { useContacts } from "@/hooks/useContacts";
import { clearSamples } from "@/lib/samples";
import Button from "@/components/ui/Button";

/**
 * Tells the person the sample cards are examples and offers one click to remove them.
 * Shows nothing once there are no sample cards, apart from a short confirmation.
 */
export default function SampleNotice() {
  const { contacts } = useContacts();
  const [cleared, setCleared] = useState(false);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const sampleCount = contacts.filter((c) => c.sample).length;

  if (sampleCount === 0) {
    return cleared ? (
      <p ref={statusRef} role="status" tabIndex={-1} className="text-center text-sm text-amber-200">
        Sample cards cleared. Your card file is ready for your own contacts.
      </p>
    ) : null;
  }

  return (
    <div className="ember-panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-muted text-sm">
        These {sampleCount === 1 ? "card is a sample" : `${sampleCount} cards are samples`}, so
        you can see how a card cools from Glowing to Ash. Add your own whenever you like.
      </p>
      <Button
        variant="secondary"
        className="shrink-0"
        onClick={() => {
          clearSamples();
          setCleared(true);
          // The button disappears, so move focus to the confirmation
          requestAnimationFrame(() => statusRef.current?.focus());
        }}
      >
        Clear samples
      </Button>
    </div>
  );
}
