"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useContacts } from "@/hooks/useContacts";
import { useThresholds } from "@/hooks/useThresholds";
import { getCardState } from "@/lib/aging";
import { getCardFocus, setCardFocus } from "@/lib/cardFocus";
import CardStack from "@/components/card/CardStack";
import SearchBar from "@/components/ui/SearchBar";
import { buttonClasses } from "@/components/ui/Button";

/** The main screen: search box, "Add contact", and the spinning card file */
export default function CardFile() {
  const router = useRouter();
  const { contacts } = useContacts();
  const { config } = useThresholds();
  const [query, setQuery] = useState("");

  // Ash cards live in The Ashes, not in the main stack (REQ-7.4)
  const { live, dormantCount } = useMemo(() => {
    const live = contacts.filter((c) => getCardState(c, config) !== "ash");
    return { live, dormantCount: contacts.length - live.length };
  }, [contacts, config]);

  // Search by name or field, ignoring upper/lower case (REQ-8.1)
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? live.filter(
        (c) =>
          c.name.toLowerCase().includes(needle) ||
          (c.field ?? "").toLowerCase().includes(needle)
      )
    : live;

  const searching = needle !== "";

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchBar value={query} onChange={setQuery} />
        <Link href="/contacts/new" className={buttonClasses("primary")}>
          + Add contact
        </Link>
      </div>

      {searching && visible.length === 0 ? (
        <p role="status" className="font-typewriter text-muted py-12 text-center text-lg">
          No contacts match your search.
        </p>
      ) : (
        <CardStack
          // A new list of cards (search, add, delete) starts the stack fresh
          key={visible.map((c) => c.id).join("|")}
          contacts={visible}
          config={config}
          initialContactId={getCardFocus()}
          onActiveChange={(contact) => setCardFocus(contact.id)}
          onCardClick={(contact) => {
            setCardFocus(contact.id);
            router.push(`/contacts/${contact.id}`);
          }}
        />
      )}

      {dormantCount > 0 && !searching && (
        <p className="text-muted text-center text-sm">
          {dormantCount === 1
            ? "1 connection is resting in "
            : `${dormantCount} connections are resting in `}
          <Link href="/ashes" className="text-amber-300 underline underline-offset-2 hover:text-amber-200">
            The Ashes
          </Link>
          . Any of them can be rekindled.
        </p>
      )}
    </div>
  );
}
