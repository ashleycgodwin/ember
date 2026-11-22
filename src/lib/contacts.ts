import type { Contact, ContactInput, RoleType } from "@/types/contact";
import { ROLE_TYPES } from "@/types/contact";
import { createLocalStore } from "@/lib/localStore";

export const CONTACTS_KEY = "ember_contacts";

const EMPTY_CONTACTS: Contact[] = [];

// ─── Reading: keep only well-formed contacts ─────────────────────────────────

function isContact(value: unknown): value is Contact {
  if (typeof value !== "object" || value === null) return false;
  const c = value as Record<string, unknown>;
  if (typeof c.id !== "string" || c.id === "") return false;
  if (typeof c.name !== "string" || c.name.trim() === "") return false;
  if (typeof c.lastContactDate !== "string") return false;
  if (!ROLE_TYPES.includes(c.roleType as RoleType)) return false;
  // A recruiter card must say which mode it is in (REQ-2.2)
  if (
    c.roleType === "hiring_manager_recruiter" &&
    c.recruiterMode !== "active" &&
    c.recruiterMode !== "maintaining"
  ) {
    return false;
  }
  return true;
}

/** Card state is always computed, never stored, so drop it if it ever sneaks in */
function withoutCardState(contact: Contact): Contact {
  const copy = { ...contact } as Record<string, unknown>;
  delete copy.cardState;
  return copy as unknown as Contact;
}

function parseContacts(raw: unknown): Contact[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isContact).map((c) =>
    withoutCardState({
      ...c,
      createdAt: typeof c.createdAt === "string" ? c.createdAt : c.lastContactDate,
      updatedAt: typeof c.updatedAt === "string" ? c.updatedAt : c.lastContactDate,
    })
  );
}

export const contactsStore = createLocalStore<Contact[]>(
  CONTACTS_KEY,
  parseContacts,
  EMPTY_CONTACTS
);

// ─── Dates ───────────────────────────────────────────────────────────────────

/** Today's date in the user's own time zone, as YYYY-MM-DD */
export function todayISO(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

// ─── Reading and writing ─────────────────────────────────────────────────────

export function loadContacts(): Contact[] {
  return contactsStore.getSnapshot();
}

export function saveContacts(contacts: Contact[]): void {
  contactsStore.set(contacts.map(withoutCardState));
}

export function createContact(data: ContactInput): Contact {
  const timestamp = new Date().toISOString();
  const contact: Contact = {
    ...data,
    id: crypto.randomUUID(),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  saveContacts([...loadContacts(), contact]);
  return contact;
}

/** Returns the updated contact, or undefined if no contact has that id */
export function updateContact(
  id: string,
  patch: Partial<ContactInput>
): Contact | undefined {
  const contacts = loadContacts();
  const existing = contacts.find((c) => c.id === id);
  if (!existing) return undefined;

  const updated: Contact = {
    ...existing,
    ...patch,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: new Date().toISOString(),
  };
  saveContacts(contacts.map((c) => (c.id === id ? updated : c)));
  return updated;
}

export function deleteContact(id: string): void {
  saveContacts(loadContacts().filter((c) => c.id !== id));
}

/** Rekindle: sets the last contact date to today, which makes the card Glowing */
export function logInteraction(id: string): Contact | undefined {
  return updateContact(id, { lastContactDate: todayISO() });
}
