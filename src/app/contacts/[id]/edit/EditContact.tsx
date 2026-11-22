"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useContacts } from "@/hooks/useContacts";
import ContactForm from "@/components/contact/ContactForm";

export default function EditContact() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const { contacts, update } = useContacts();
  const contact = contacts.find((c) => c.id === id);

  if (!contact) {
    return (
      <div className="flex flex-col items-start gap-4">
        <h1 className="font-typewriter text-3xl">Contact not found</h1>
        <p className="text-muted">This card may have been deleted, or the link is out of date.</p>
        <Link
          href="/contacts"
          className="text-amber-300 underline underline-offset-2 hover:text-amber-200"
        >
          ← Back to the card file
        </Link>
      </div>
    );
  }

  return (
    <>
      <h1
        className="font-typewriter mb-6 text-3xl tracking-wide"
        style={{ textShadow: "0 0 24px rgba(245,158,11,0.35)" }}
      >
        Edit {contact.name}
      </h1>
      <ContactForm
        initialValues={contact}
        submitLabel="Save changes"
        onSubmit={(data) => {
          update(contact.id, data);
          router.push(`/contacts/${contact.id}`);
        }}
        onCancel={() => router.push(`/contacts/${contact.id}`)}
      />
    </>
  );
}
