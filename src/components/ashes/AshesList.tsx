"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useContacts } from "@/hooks/useContacts";
import { useThresholds } from "@/hooks/useThresholds";
import { daysSinceContact, getCardState } from "@/lib/aging";
import { ROLE_LABELS } from "@/types/contact";
import { setCardFocus } from "@/lib/cardFocus";
import Button from "@/components/ui/Button";
import { useResurrectPanel } from "@/hooks/useResurrectPanel";
import SampleNotice from "@/components/samples/SampleNotice";
import SampleBadge from "@/components/samples/SampleBadge";

/** The Ashes: connections that have gone quiet, each one a click away from glowing again */
export default function AshesList() {
  const { contacts, logInteraction } = useContacts();
  const { config } = useThresholds();
  const [message, setMessage] = useState("");
  const { openResurrect, resurrectPanel } = useResurrectPanel();

  const dormant = useMemo(
    () =>
      contacts
        .filter((c) => getCardState(c, config) === "ash")
        .sort((a, b) => a.name.localeCompare(b.name)),
    [contacts, config]
  );

  return (
    <div className="flex flex-col gap-6">
      {resurrectPanel}
      <SampleNotice />
      <p role="status" className="min-h-5 text-sm text-amber-200">
        {message}
      </p>

      {dormant.length === 0 ? (
        <p className="font-typewriter text-muted py-10 text-center text-lg">
          The Ashes are quiet. No dormant contacts right now.
        </p>
      ) : (
        <>
        <p className="text-muted text-sm">
          <strong className="text-[#f5f0e8]">Resurrect</strong> drafts a follow-up message for you.{" "}
          <strong className="text-[#f5f0e8]">Log interaction</strong> is for when you&apos;ve already
          been in touch, and brings the card back to Glowing straight away.
        </p>
        <ul className="flex flex-col gap-4">
          {dormant.map((contact) => (
            <li
              key={contact.id}
              className="ember-panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              style={{ boxShadow: "0 0 10px rgba(87, 37, 10, 0.5)" }}
            >
              <div className="min-w-0">
                <Link
                  href={`/contacts/${contact.id}`}
                  className="font-typewriter break-words text-lg underline-offset-2 hover:underline"
                >
                  {contact.name}
                </Link>
                {contact.sample && <SampleBadge className="ml-2 align-middle" />}
                <p className="text-muted text-sm">
                  {[ROLE_LABELS[contact.roleType], contact.institution]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <p className="text-faint text-sm">
                  Quiet for {daysSinceContact(contact.lastContactDate)} days
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
              <Button
                aria-label={`Resurrect ${contact.name}`}
                onClick={(e) => openResurrect(contact, e.currentTarget)}
              >
                Resurrect
              </Button>
              <Button
                variant="secondary"
                aria-label={`Log interaction with ${contact.name}`}
                onClick={() => {
                  logInteraction(contact.id);
                  setCardFocus(contact.id);
                  setMessage(`Rekindled ${contact.name}. They're glowing again in your card file.`);
                }}
              >
                Log interaction
              </Button>
              </div>
            </li>
          ))}
        </ul>
        </>
      )}
    </div>
  );
}
