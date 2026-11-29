"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Contact } from "@/types/contact";
import { RECRUITER_MODE_LABELS, ROLE_LABELS } from "@/types/contact";
import { useContacts } from "@/hooks/useContacts";
import { useThresholds } from "@/hooks/useThresholds";
import { daysSinceContact, getCardState } from "@/lib/aging";
import { getActiveThreshold } from "@/lib/thresholds";
import { isResurrectable } from "@/lib/resurrect";
import { useResurrectPanel } from "@/hooks/useResurrectPanel";
import ContactCard from "@/components/card/ContactCard";
import Button, { buttonClasses } from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import SampleBadge from "@/components/samples/SampleBadge";

const STATE_LABELS = {
  glowing: "Glowing",
  warm: "Warm",
  cooling: "Cooling",
  smoldering: "Smoldering",
  ash: "Ash (resting in The Ashes)",
} as const;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[11rem_1fr] sm:gap-4">
      <dt className="text-muted text-sm">{label}</dt>
      <dd className="whitespace-pre-wrap break-words">{children}</dd>
    </div>
  );
}

/** Everything saved about one contact, plus Log interaction, Edit and Delete */
export default function ContactDetail({ contact }: { contact: Contact }) {
  const router = useRouter();
  const { remove, logInteraction } = useContacts();
  const { config } = useThresholds();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [rekindled, setRekindled] = useState(false);

  const { openResurrect, resurrectPanel } = useResurrectPanel();

  const state = getCardState(contact, config);
  const days = daysSinceContact(contact.lastContactDate);
  const threshold = getActiveThreshold(contact, config);
  const hasOverride = contact.thresholdOverride != null;

  return (
    <article className="flex flex-col gap-8">
      <div>
        <Link
          href="/contacts"
          className="text-sm text-amber-300 underline underline-offset-2 hover:text-amber-200"
        >
          ← Back to the card file
        </Link>
        <h1
          tabIndex={-1}
          data-resurrect-fallback
          className="font-typewriter mt-3 text-3xl tracking-wide"
          style={{ textShadow: "0 0 24px rgba(245,158,11,0.35)" }}
        >
          {contact.name}
        </h1>
        {contact.sample && (
          <p className="text-muted mt-2 flex items-center gap-2 text-sm">
            <SampleBadge /> This is a sample card. You can clear all samples from the card file.
          </p>
        )}
      </div>

      {/* The visual card is a decoration here: every detail is in the list below */}
      <div aria-hidden="true" className="w-[min(420px,100%)] self-center sm:self-start">
        <ContactCard contact={contact} config={config} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          onClick={() => {
            logInteraction(contact.id);
            setRekindled(true);
          }}
        >
          Log interaction
        </Button>
        {isResurrectable(state) && (
          <Button
            variant="secondary"
            aria-label={"Resurrect " + contact.name}
            onClick={(event) => openResurrect(contact, event.currentTarget)}
          >
            Resurrect
          </Button>
        )}
        <Link href={`/contacts/${contact.id}/edit`} className={buttonClasses("secondary")}>
          Edit
        </Link>
        <Button variant="danger" onClick={() => setConfirmingDelete(true)}>
          Delete
        </Button>
      </div>

      <p role="status" className="text-sm text-amber-200">
        {rekindled ? "Rekindled. Last contact is now today, and the card is glowing again." : ""}
      </p>

      <dl className="ember-panel flex flex-col gap-4 p-5 sm:p-6">
        <Row label="Role">
          {ROLE_LABELS[contact.roleType]}
          {contact.recruiterMode && ` · ${RECRUITER_MODE_LABELS[contact.recruiterMode]}`}
        </Row>
        <Row label="Card state">{STATE_LABELS[state]}</Row>
        <Row label="Last contact">
          {contact.lastContactDate}
          {days === 0 ? " (today)" : days === 1 ? " (yesterday)" : ` (${days} days ago)`}
        </Row>
        <Row label="Starts to cool after">
          {threshold} days{hasOverride ? " (custom for this card)" : " (default for this role)"}
        </Row>
        {contact.institution && <Row label="Institution">{contact.institution}</Row>}
        {contact.field && <Row label="Field">{contact.field}</Row>}
        {contact.whereMet && <Row label="Where we met">{contact.whereMet}</Row>}
        {contact.dateMet && <Row label="Date met">{contact.dateMet}</Row>}
        {contact.promised && <Row label="What I promised">{contact.promised}</Row>}
        {contact.offered && <Row label="What they offered">{contact.offered}</Row>}
        {contact.notes && <Row label="Notes">{contact.notes}</Row>}
      </dl>

      <Modal
        open={confirmingDelete}
        title={`Delete ${contact.name}?`}
        onClose={() => setConfirmingDelete(false)}
      >
        <p className="text-muted">
          This removes the card for good. It can&rsquo;t be undone.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="danger"
            onClick={() => {
              remove(contact.id);
              router.push("/contacts");
            }}
          >
            Delete contact
          </Button>
          <Button variant="secondary" onClick={() => setConfirmingDelete(false)}>
            Keep contact
          </Button>
        </div>
      </Modal>

      {resurrectPanel}
    </article>
  );
}
