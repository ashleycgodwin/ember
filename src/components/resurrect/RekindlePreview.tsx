"use client";

import { useEffect, useRef, useState } from "react";
import type { AnimationEvent } from "react";
import ContactCard from "@/components/card/ContactCard";
import useReducedMotion from "@/hooks/useReducedMotion";
import type { Contact } from "@/types/contact";
import type { ThresholdConfig } from "@/types/settings";

interface RekindlePreviewProps {
  /** The card as it was before "I sent it" (Cooling, Smoldering or Ash look) */
  before: Contact;
  /** The same card after saving, so it shows the Glowing look */
  after: Contact;
  config: ThresholdConfig;
  /** Called once when the "after" layer finishes its fade */
  onEnd: () => void;
}

const FLAME_STYLE = {
  background: "linear-gradient(to top, #f59e0b, #fef3c7)",
  borderRadius: "50% 50% 40% 40% / 70% 70% 30% 30%",
  transformOrigin: "50% 100%",
  filter: "drop-shadow(0 0 6px #f59e0b)",
} as const;

const FLAMES = [
  { left: "-14px", top: "30%", width: 14, height: 26 },
  { left: "calc(100% + 0px)", top: "55%", width: 14, height: 26 },
  { left: "20%", top: "-22px", width: 16, height: 28 },
];

/**
 * Two stacked cards with identical text, one fading out and one fading in,
 * plus decorative spark and flames. All of it is hidden from screen readers.
 */
export default function RekindlePreview({
  before,
  after,
  config,
  onEnd,
}: RekindlePreviewProps) {
  const reduced = useReducedMotion();
  const [hidden, setHidden] = useState(false);
  const endedRef = useRef(false);

  useEffect(() => {
    const sync = () => setHidden(document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  function handleAnimationEnd(e: AnimationEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget || endedRef.current) return;
    endedRef.current = true;
    onEnd();
  }

  return (
    <div
      data-testid="rekindle-preview"
      className={`relative w-full max-w-[420px] mx-auto ${hidden ? "rekindle-paused" : ""}`}
    >
      <div aria-hidden="true" data-testid="rekindle-before" className="rekindle-before">
        <ContactCard
          contact={before}
          config={config}
          isActive={false}
          displayDate={before.lastContactDate}
        />
      </div>

      <div
        aria-hidden="true"
        data-testid="rekindle-after"
        className="rekindle-after absolute inset-0"
        onAnimationEnd={handleAnimationEnd}
      >
        <ContactCard
          contact={after}
          config={config}
          isActive={false}
          displayDate={before.lastContactDate}
        />
      </div>

      {!reduced && (
        <div
          aria-hidden="true"
          data-testid="rekindle-decor"
          className="absolute inset-0 pointer-events-none"
        >
          <span
            data-testid="rekindle-spark"
            className="rekindle-spark absolute left-1/2 top-0 block w-2.5 h-2.5 rounded-full pointer-events-none"
            style={{ background: "#fef3c7", boxShadow: "0 0 10px 3px #f59e0b" }}
          />
          {FLAMES.map((f, i) => (
            <span
              key={i}
              data-testid="rekindle-flame"
              className="rekindle-flames absolute block pointer-events-none"
              style={{
                ...FLAME_STYLE,
                left: f.left,
                top: f.top,
                width: f.width,
                height: f.height,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
