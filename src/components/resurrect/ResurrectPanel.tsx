"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Modal from "@/components/ui/Modal";
import Button, { buttonClasses } from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import RekindlePreview from "@/components/resurrect/RekindlePreview";
import { useThresholds } from "@/hooks/useThresholds";
import Textarea from "@/components/ui/Textarea";
import { logInteraction, todayISO } from "@/lib/contacts";
import {
  buildCopyText,
  buildMailto,
  factsFromContact,
  isMailtoTooLong,
} from "@/lib/resurrect";
import { requestDraft } from "@/lib/resurrectClient";
import {
  HINTS,
  WORD_LIMIT,
  countWords,
  draftFromTemplate,
  resolveTone,
} from "@/lib/resurrectTemplate";
import type { Contact } from "@/types/contact";
import type { DraftSource, Tone } from "@/types/resurrect";

interface ResurrectPanelProps {
  /** A snapshot of the card taken when the panel was opened. */
  contact: Contact;
  onClose: () => void;
  /**
   * Optional. Called once, just before `onClose`, with why the panel is closing:
   * "sent" if the person pressed "I sent it" during this opening (including after
   * "Done"), otherwise "cancelled". The `useResurrectPanel` hook (task 8.1) uses it
   * to return focus to the page after a send (Requirement 17.14).
   */
  onFinished?: (reason: "sent" | "cancelled") => void;
}

type Phase = "drafting" | "rekindling" | "done";

type Confirm = null | { kind: "tone"; tone: Tone } | { kind: "update" } | { kind: "retry" };

const TONES: { value: Tone; label: string }[] = [
  { value: "quick_check_in", label: "Quick check-in" },
  { value: "congratulations", label: "Congratulations" },
  { value: "sending_promise", label: "Sending what I promised" },
];

const INPUT_LIMIT = 150;

const SPARKING = "Sparking up a draft…";
const READY = "Your draft is ready to read.";
const FRIENDLY_ERROR =
  "The AI helper is resting right now, so here is a simple draft to start from. You can edit it or try the AI draft again.";
const RESTING_NOTE =
  "That card is no longer in your file, so there is nothing to rekindle. You can close this and carry on.";
const COPIED = "Copied. Paste it into your email.";
const HAND_COPY =
  "Your browser kept the clipboard to itself. The message is selected, so press Ctrl+C (or Cmd+C on a Mac) to copy it.";
const EMAIL_HINT = "Add your contact's email address in your email app.";
const LONG_HINT =
  "This message is a bit long to open directly. Please use Copy to clipboard.";
const ATTACH_REMINDER = "Sending a file? Attach it in your email app before you send.";
/** Whole words that mean the text talks about an attached file (case-insensitive). */
const ATTACHMENT_WORDS =
  /\b(?:attached|attachments?|enclosed|enclosing|attaching|included)\b|\balong with this (?:email|note|message|letter)\b/i;
const OVER_LENGTH_HINT =
  "A shorter note is easier to answer. This one is longer than 119 words.";

function clean(text: string): string | undefined {
  const t = text.trim();
  return t.length > 0 ? t : undefined;
}

export default function ResurrectPanel({ contact, onClose, onFinished }: ResurrectPanelProps) {
  const uid = useId();
  const messageId = `${uid}-message`;
  const updateButtonId = `${uid}-update`;
  const confirmButtonId = `${uid}-confirm-replace`;

  const doneButtonId = `${uid}-done`;
  const attachReminderId = `${uid}-attach-reminder`;
  const { config } = useThresholds();

  const [phase, setPhase] = useState<Phase>("drafting");
  /** The saved card after "I sent it". Undefined if the card was deleted meanwhile. */
  const [after, setAfter] = useState<Contact | undefined>(undefined);
  const [cardGone, setCardGone] = useState(false);
  const [tone, setTone] = useState<Tone>("quick_check_in");
  const [occasion, setOccasion] = useState("");
  const [promiseDetail, setPromiseDetail] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [source, setSource] = useState<DraftSource | null>(null);
  const [dirty, setDirty] = useState(false);
  const [failed, setFailed] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [confirm, setConfirm] = useState<Confirm>(null);
  /** The choices the current draft was made from. Hints follow this, not half-typed text. */
  const [applied, setApplied] = useState<{ tone: Tone; occasion?: string; promiseDetail?: string }>({
    tone: "quick_check_in",
  });

  const sentRef = useRef(false);
  const closedRef = useRef(false);
  const requestCounter = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const toneGroupRef = useRef<HTMLFieldSetElement>(null);
  const confirmOriginRef = useRef<HTMLElement | null>(null);

  const hasSavedPromise = Boolean(clean(contact.promised ?? ""));
  const showOccasionBox = tone === "congratulations";
  const showPromiseBox = tone === "sending_promise" && !hasSavedPromise;

  /** Ask for a draft. Falls back to the template on any failure. */
  const runDraft = useCallback(
    async (nextTone: Tone, nextOccasion: string, nextDetail: string) => {
      const extras = {
        occasion: nextTone === "congratulations" ? clean(nextOccasion) : undefined,
        promiseDetail:
          nextTone === "sending_promise" && !clean(contact.promised ?? "")
            ? clean(nextDetail)
            : undefined,
      };
      const facts = factsFromContact(contact, extras);

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const id = ++requestCounter.current;

      setApplied({ tone: nextTone, ...extras });
      setStatusMsg(SPARKING);

      const result = await requestDraft(facts, nextTone, controller.signal);
      // A slow old reply must never overwrite a newer draft.
      if (id !== requestCounter.current) return;

      // Move focus to Message only if it was on the tone group or "Update draft".
      const active = document.activeElement;
      const focusWasOnDraftControls =
        (active !== null && toneGroupRef.current?.contains(active) === true) ||
        (active !== null && active.id === updateButtonId);

      if (result.ok) {
        setSubject(result.draft.subject);
        setBody(result.draft.body);
        setSource(result.source);
        setFailed(false);
      } else {
        const fallback = draftFromTemplate(facts, nextTone);
        setSubject(fallback.subject);
        setBody(fallback.body);
        setSource("template");
        setFailed(true);
      }
      setDirty(false);
      setStatusMsg(READY);

      if (focusWasOnDraftControls) {
        requestAnimationFrame(() => document.getElementById(messageId)?.focus());
      }
    },
    [contact, messageId, updateButtonId],
  );

  // Opening starts a Quick check-in draft. It never changes the card.
  useEffect(() => {
    let cancelled = false;
    // Deferred one tick so the first draft starts after the panel has rendered.
    void Promise.resolve().then(() => {
      if (!cancelled) void runDraft("quick_check_in", "", "");
    });
    return () => {
      cancelled = true;
      // Closing (or a strict-mode remount) makes any reply still on its way irrelevant.
      requestCounter.current += 1;
      abortRef.current?.abort();
    };
  }, [runDraft]);

  // Each opening can send once: reset the guards whenever the panel opens.
  useEffect(() => {
    sentRef.current = false;
    closedRef.current = false;
  }, []);

  // When the animation controls disappear, keep keyboard focus inside the panel.
  useEffect(() => {
    if (phase === "done") document.getElementById(doneButtonId)?.focus();
  }, [phase, doneButtonId]);

  // Move focus onto the first answer button when a question appears.
  useEffect(() => {
    if (confirm) document.getElementById(confirmButtonId)?.focus();
  }, [confirm, confirmButtonId]);

  function askBeforeReplacing(next: Confirm) {
    confirmOriginRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setConfirm(next);
  }

  function returnFocusToOrigin() {
    const origin = confirmOriginRef.current;
    confirmOriginRef.current = null;
    if (origin && origin.isConnected) origin.focus();
  }

  function handleToneChange(next: Tone) {
    if (next === tone) return;
    if (dirty) {
      askBeforeReplacing({ kind: "tone", tone: next });
      return;
    }
    setTone(next);
    void runDraft(next, occasion, promiseDetail);
  }

  function handleUpdate() {
    if (dirty) {
      askBeforeReplacing({ kind: "update" });
      return;
    }
    void runDraft(tone, occasion, promiseDetail);
  }

  function handleRetry() {
    if (dirty) {
      askBeforeReplacing({ kind: "retry" });
      return;
    }
    void runDraft(tone, occasion, promiseDetail);
  }

  function handleReplace() {
    if (!confirm) return;
    const next = confirm.kind === "tone" ? confirm.tone : tone;
    setConfirm(null);
    returnFocusToOrigin();
    if (confirm.kind === "tone") setTone(next);
    void runDraft(next, occasion, promiseDetail);
  }

  function handleKeep() {
    setConfirm(null);
    returnFocusToOrigin();
  }

  const { hint: toneHint, effectiveTone } = resolveTone(applied.tone, {
    name: contact.name,
    promised: contact.promised,
    occasion: applied.occasion,
    promiseDetail: applied.promiseDetail,
  });

  // Show the file reminder when the text (including the person's edits) talks about an attached
  // file, or when the draft is the "Sending what I promised" tone. It never changes the card.
  const showAttachReminder =
    effectiveTone === "sending_promise" ||
    ATTACHMENT_WORDS.test(subject) ||
    ATTACHMENT_WORDS.test(body);
  const reminderDescribedBy = showAttachReminder ? attachReminderId : undefined;

  // Rebuilt from the current field values on every render.
  const mailto = buildMailto(subject, body);
  const mailtoTooLong = isMailtoTooLong(mailto);

  async function handleCopy() {
    const text = buildCopyText(subject, body);
    try {
      if (!navigator.clipboard) throw new Error("no clipboard");
      await navigator.clipboard.writeText(text);
      setStatusMsg(COPIED);
    } catch {
      const box = document.getElementById(messageId);
      if (box instanceof HTMLTextAreaElement) {
        box.focus();
        box.select();
      }
      setStatusMsg(HAND_COPY);
    }
  }

  /** Close once, telling the host whether the card was rekindled. */
  function finish() {
    if (closedRef.current) return;
    closedRef.current = true;
    onFinished?.(sentRef.current ? "sent" : "cancelled");
    onClose();
  }

  function handleSent() {
    if (sentRef.current) return; // a double press does nothing (Requirement 16.8)
    sentRef.current = true;
    // Any draft still on its way no longer matters, and must not overwrite the announcement.
    requestCounter.current += 1;
    abortRef.current?.abort();
    // Save first. The date is read only here, never while rendering (Requirements 16.6, 16.9).
    const updated = logInteraction(contact.id);
    if (!updated) {
      // The card was deleted while the panel was open: no animation, a friendly note.
      setCardGone(true);
      setStatusMsg(RESTING_NOTE);
      setPhase("done");
      return;
    }
    setAfter(updated.lastContactDate ? updated : { ...contact, lastContactDate: todayISO() });
    setStatusMsg(rekindledMessage);
    setPhase("rekindling");
  }

  function skipToEnd() {
    setPhase((p) => (p === "rekindling" ? "done" : p));
  }

  function handleEscape(): boolean | void {
    if (phase === "rekindling") {
      skipToEnd();
      return true; // keep the panel open on the end state
    }
  }

  const rekindledMessage = `Rekindled. ${contact.name} is glowing again.`;

  const words = countWords(body);
  const tooLong = words > WORD_LIMIT;
  const details = [contact.institution, contact.field].filter(
    (v): v is string => typeof v === "string" && v.trim().length > 0,
  );

  const confirmQuestion =
    confirm?.kind === "tone" || confirm?.kind === "update"
      ? "Replace your edits with a fresh draft?"
      : "Replace your edits with the new draft?";

  return (
    <Modal
      open
      title={`Rekindle ${contact.name}`}
      onClose={finish}
      onEscape={handleEscape}
      scrollable
    >
      {phase === "drafting" && (
        <div className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <p className="text-sm text-[#f5f0e8]">A good moment to say hello.</p>
              <p className="text-sm text-muted">
                {[contact.name, ...details].join(" · ")}
              </p>
            </div>
            <Button variant="secondary" onClick={finish}>
              Close
            </Button>
          </div>

          <fieldset
            ref={toneGroupRef}
            role="radiogroup"
            className="flex flex-col gap-2 border-0 p-0"
          >
            <legend className="mb-1 text-sm font-medium text-[#f5f0e8]">
              What kind of message?
            </legend>
            {TONES.map((t) => (
              <label
                key={t.value}
                className="flex items-center gap-2 text-sm text-[#f5f0e8]"
              >
                <input
                  type="radio"
                  name={`${uid}-tone`}
                  value={t.value}
                  checked={tone === t.value}
                  onChange={() => handleToneChange(t.value)}
                  className="h-4 w-4 accent-amber-400"
                />
                {t.label}
              </label>
            ))}
          </fieldset>

          {showOccasionBox && (
            <Input
              label="What are you celebrating?"
              hint="for example, the grant award"
              maxLength={INPUT_LIMIT}
              value={occasion}
              onChange={(e) => setOccasion(e.target.value)}
            />
          )}
          {showPromiseBox && (
            <Input
              label="What are you sending?"
              hint="You can also add the promise by editing the card."
              maxLength={INPUT_LIMIT}
              value={promiseDetail}
              onChange={(e) => setPromiseDetail(e.target.value)}
            />
          )}
          {(showOccasionBox || showPromiseBox) && (
            <div>
              <Button id={updateButtonId} variant="secondary" onClick={handleUpdate}>
                Update draft
              </Button>
            </div>
          )}
          {toneHint && <p className="text-sm text-muted">{HINTS[toneHint]}</p>}

          {confirm && (
            <div
              role="group"
              aria-label="Replace your edits?"
              className="flex flex-col gap-2 rounded-sm border border-[rgba(245,240,232,0.35)] p-3"
            >
              <p className="text-sm text-[#f5f0e8]">{confirmQuestion}</p>
              <div className="flex flex-wrap gap-2">
                <Button id={confirmButtonId} onClick={handleReplace}>
                  Replace
                </Button>
                <Button variant="secondary" onClick={handleKeep}>
                  Keep my edits
                </Button>
              </div>
            </div>
          )}

          <Input
            label="Subject"
            value={subject}
            onChange={(e) => {
              setSubject(e.target.value);
              setDirty(true);
            }}
          />
          <div className="flex flex-col gap-1">
            <Textarea
              id={messageId}
              label="Message"
              rows={9}
              value={body}
              hint={tooLong ? OVER_LENGTH_HINT : undefined}
              onChange={(e) => {
                setBody(e.target.value);
                setDirty(true);
              }}
            />
            {/* A plain element, not a live region: typing announces nothing. */}
            <p className="text-xs text-muted">
              {words} {words === 1 ? "word" : "words"}
            </p>
          </div>

          {source === "ai" && (
            <div className="flex flex-col gap-1 text-xs text-muted">
              <p>Drafted with AI from this card&apos;s notes. Please read it before you send.</p>
              <p>
                To draft this, Ember sends this card&apos;s text to the Claude API. Nothing is
                sent by email.
              </p>
            </div>
          )}
          {source === "example" && (
            <p className="text-xs text-muted">
              This is an example draft, not written from this card.
            </p>
          )}

          {failed && (
            <div>
              <Button variant="secondary" onClick={handleRetry}>
                Try the AI draft again
              </Button>
            </div>
          )}

          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="secondary"
                onClick={handleCopy}
                aria-describedby={reminderDescribedBy}
              >
                Copy to clipboard
              </Button>
              {/* A real link: keyboard operable and needs no JavaScript to follow. */}
              <a
                href={mailto}
                className={buttonClasses("secondary")}
                aria-describedby={reminderDescribedBy}
              >
                Open in my email app
              </a>
            </div>
            {showAttachReminder && (
              <p id={attachReminderId} className="text-xs text-muted">
                {ATTACH_REMINDER}
              </p>
            )}
            <p className="text-xs text-muted">{EMAIL_HINT}</p>
            {mailtoTooLong && <p className="text-xs text-muted">{LONG_HINT}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={handleSent}>I sent it</Button>
            <Button variant="secondary" onClick={finish}>
              Not yet
            </Button>
          </div>
        </div>
      )}

      {phase === "rekindling" && after && (
        <div className="flex flex-col gap-4">
          <RekindlePreview
            before={contact}
            after={after}
            config={config}
            onEnd={skipToEnd}
          />
          <div>
            <Button variant="secondary" onClick={skipToEnd}>
              Skip
            </Button>
          </div>
        </div>
      )}

      {phase === "done" && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-[#f5f0e8]">
            {cardGone ? RESTING_NOTE : rekindledMessage}
          </p>
          <div>
            <Button id={doneButtonId} onClick={finish}>
              Done
            </Button>
          </div>
        </div>
      )}

      {/* Stable live regions: both exist from the first render, only their text changes. */}
      <div className="flex flex-col gap-1">
        <p role="status" className="min-h-[1.25rem] text-sm text-[#f5f0e8]">
          {statusMsg}
        </p>
        <p role="alert" className="min-h-[1.25rem] text-sm text-amber-200">
          {phase === "drafting" && failed ? FRIENDLY_ERROR : ""}
        </p>
      </div>
    </Modal>
  );
}
