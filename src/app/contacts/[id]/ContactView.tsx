"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useContacts } from "@/hooks/useContacts";
import ContactDetail from "@/components/contact/ContactDetail";

export default function ContactView() {
  const { id } = useParams<{ id: string }>();
  const { contacts } = useContacts();
  const contact = contacts.find((c) => c.id === id);

  if (!contact) {
    return (
      <div className="flex flex-col items-start gap-4">
        <h1 className="font-typewriter text-3xl">Contact not found</h1>
        <p className="text-muted">
          This card may have been deleted, or the link is out of date.
        </p>
        <Link
          href="/contacts"
          className="text-amber-300 underline underline-offset-2 hover:text-amber-200"
        >
          ← Back to the card file
        </Link>
      </div>
    );
  }

  return <ContactDetail contact={contact} />;
}
