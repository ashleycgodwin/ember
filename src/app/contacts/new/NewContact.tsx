"use client";

import { useRouter } from "next/navigation";
import { useContacts } from "@/hooks/useContacts";
import { setCardFocus } from "@/lib/cardFocus";
import ContactForm from "@/components/contact/ContactForm";

export default function NewContact() {
  const router = useRouter();
  const { create } = useContacts();

  return (
    <ContactForm
      submitLabel="Save contact"
      onSubmit={(data) => {
        const saved = create(data);
        setCardFocus(saved.id); // land on the new card
        router.push("/contacts");
      }}
      onCancel={() => router.push("/contacts")}
    />
  );
}
