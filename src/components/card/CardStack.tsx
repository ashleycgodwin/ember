"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import type { Contact } from "@/types/contact";
import type { ThresholdConfig } from "@/types/settings";
import ContactCard from "@/components/card/ContactCard";
import { playFlipClick } from "@/lib/sound";

/** How long each half of a flip lasts. The CSS reads this through --flip-ms. */
const FLIP_MS = 150;

type Direction = "forward" | "back";
/** idle → old card turns away ("out") → new card turns toward you ("in") → idle */
type Phase = "idle" | "out" | "in";

interface CardStackProps {
  contacts: Contact[];
  config: ThresholdConfig;
  /** Start on this card if it is in the list (used when coming back from a detail page) */
  initialContactId?: string;
  /** Called when the front card is clicked or activated with Enter */
  onCardClick?: (contact: Contact) => void;
  /** Called whenever a flip lands on a new card */
  onActiveChange?: (contact: Contact) => void;
}

const NAV_BUTTON =
  "flex h-11 w-11 items-center justify-center rounded-full border border-[rgba(245,240,232,0.5)] " +
  "bg-[rgba(245,240,232,0.06)] text-2xl leading-none text-[#f5f0e8] transition-transform " +
  "hover:scale-110 hover:bg-[rgba(245,240,232,0.12)] active:scale-95 " +
  "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100";

export default function CardStack({
  contacts,
  config,
  initialContactId,
  onCardClick,
  onActiveChange,
}: CardStackProps) {
  const count = contacts.length;

  const [shown, setShown] = useState(() => {
    const found = initialContactId
      ? contacts.findIndex((c) => c.id === initialContactId)
      : -1;
    return found >= 0 ? found : 0;
  });
  const [phase, setPhase] = useState<Phase>("idle");
  const [direction, setDirection] = useState<Direction>("forward");

  const containerRef = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);

  // If the list got shorter, never point past the end
  const index = Math.min(shown, Math.max(count - 1, 0));

  // Stop any half-finished flip if the stack goes away
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((id) => window.clearTimeout(id));
  }, []);

  const flip = useCallback(
    (dir: Direction) => {
      if (phase !== "idle" || count <= 1) return;

      const next = (index + (dir === "forward" ? 1 : count - 1)) % count;
      const reduceMotion =
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;

      setDirection(dir);
      playFlipClick();

      if (reduceMotion) {
        setShown(next);
        onActiveChange?.(contacts[next]);
        return;
      }

      setPhase("out");
      timers.current.push(
        window.setTimeout(() => {
          setShown(next);
          setPhase("in");
          onActiveChange?.(contacts[next]);
        }, FLIP_MS),
        window.setTimeout(() => setPhase("idle"), FLIP_MS * 2)
      );
    },
    [phase, count, index, contacts, onActiveChange]
  );

  // Left and right arrow keys flip the cards. They work when focus is on the
  // card file or on a blank part of the page, but never while someone is
  // typing in the search box or another field.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

      const active = document.activeElement;
      const insideStack = containerRef.current?.contains(active) ?? false;
      const onBlankPage = active === null || active === document.body;
      if (!insideStack && !onBlankPage) return;

      if (event.key === "ArrowRight") {
        event.preventDefault();
        flip("forward");
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        flip("back");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [flip]);

  // ── Empty state ────────────────────────────────────────────────────
  if (count === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-16">
        <div
          className="text-5xl opacity-60"
          aria-hidden="true"
          style={{ filter: "drop-shadow(0 0 8px #f59e0b)" }}
        >
          🔥
        </div>
        <p className="font-typewriter text-muted max-w-xs text-center text-lg">
          Your card file is empty.
          <br />
          Add your first contact to get started.
        </p>
      </div>
    );
  }

  const visible = contacts[index];
  const animationClass =
    phase === "out"
      ? `card-flip-out-${direction}`
      : phase === "in"
        ? `card-flip-in-${direction}`
        : "";

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label="Contact card file"
      className="flex flex-col items-center gap-6 select-none"
    >
      {/* Screen readers hear which card is showing; sighted users see the counter below */}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {visible.name}, card {index + 1} of {count}
      </p>
      <p
        className="font-typewriter text-muted text-sm uppercase tracking-widest"
        aria-hidden="true"
      >
        {index + 1} / {count}
      </p>

      {/* Phones: card on top, buttons underneath. Wider screens: buttons either side. */}
      <div className="grid grid-cols-2 items-center gap-x-6 gap-y-5 sm:grid-cols-[auto_auto_auto]">
        <button
          type="button"
          aria-label="Previous card"
          onClick={() => flip("back")}
          disabled={count <= 1}
          className={`${NAV_BUTTON} order-2 justify-self-end sm:order-1 sm:justify-self-auto`}
        >
          <span aria-hidden="true">‹</span>
        </button>

        {/* The Rolodex: stacked cards threaded on a spindle */}
        <div
          className="relative order-1 col-span-2 h-[290px] w-[min(420px,calc(100vw-2rem))] sm:order-2 sm:col-span-1"
          style={{ "--flip-ms": `${FLIP_MS}ms` } as CSSProperties}
        >
          {count > 2 && (
            <div
              aria-hidden="true"
              className="card-paper card-stack-shadow-2 absolute inset-x-0 top-0 h-[260px] rounded-sm"
              style={{ zIndex: 0 }}
            />
          )}
          {count > 1 && (
            <div
              aria-hidden="true"
              className="card-paper card-stack-shadow-1 absolute inset-x-0 top-0 h-[260px] rounded-sm"
              style={{ zIndex: 1 }}
            />
          )}

          {/* Spindle rod, through the hole punch */}
          <div
            aria-hidden="true"
            className="spindle-rod absolute"
            style={{ top: 17, left: -8, right: -8, height: 8, zIndex: 10 }}
          />

          {/* The front card, turning on the spindle */}
          <div
            className={`absolute inset-x-0 top-0 ${animationClass}`}
            style={{ zIndex: 5, willChange: "transform, opacity" }}
          >
            <ContactCard
              contact={visible}
              config={config}
              onClick={onCardClick ? () => onCardClick(visible) : undefined}
            />
          </div>
        </div>

        <button
          type="button"
          aria-label="Next card"
          onClick={() => flip("forward")}
          disabled={count <= 1}
          className={`${NAV_BUTTON} order-3 justify-self-start sm:justify-self-auto`}
        >
          <span aria-hidden="true">›</span>
        </button>
      </div>

      <p className="text-faint hidden text-xs tracking-wide sm:block">
        Use the ← and → arrow keys to flip through your cards
      </p>
    </div>
  );
}
