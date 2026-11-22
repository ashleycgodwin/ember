"use client";

import { useSyncExternalStore } from "react";
import {
  contactsStore,
  createContact,
  updateContact,
  deleteContact,
  logInteraction,
} from "@/lib/contacts";

/** Live list of contacts plus the actions that change it. Re-renders on every change. */
export function useContacts() {
  const contacts = useSyncExternalStore(
    contactsStore.subscribe,
    contactsStore.getSnapshot,
    contactsStore.getServerSnapshot
  );

  return {
    contacts,
    create: createContact,
    update: updateContact,
    remove: deleteContact,
    logInteraction,
  };
}
