import type { Contact, ContactInput } from "@/types/contact";
import { CONTACTS_KEY, loadContacts, saveContacts } from "@/lib/contacts";

/**
 * Sample cards for first-time visitors, named after surf-movie characters.
 * Each one is set a number of days in the past so that, with the default
 * thresholds, the five cards run from Glowing to Ash:
 *
 * | Card                | Role (default threshold) | Days quiet | State      |
 * |---------------------|--------------------------|------------|------------|
 * | Bodhi               | Mentor (30)              | 4          | Glowing    |
 * | Tyler Endicott      | Collaborator (45)        | 30         | Warm       |
 * | Johnny Utah         | Advisor / PI (14)        | 20         | Cooling    |
 * | Anne Marie Chadwick | Letter Writer (60)       | 140        | Smoldering |
 * | Matt Johnson        | Conference Contact (90)  | 300        | Ash        |
 */
export const SAMPLE_CARDS: ReadonlyArray<{ daysQuiet: number; card: Omit<ContactInput, "lastContactDate"> }> = [
  {
    daysQuiet: 4,
    card: {
      name: "Bodhi",
      roleType: "mentor",
      institution: "Pacific Coast University",
      field: "Earth science · ocean wave dynamics",
      whereMet: "Coastal fieldwork week",
      notes: "Talked about forecasting the fifty-year swell from buoy data.",
      offered: "Access to his swell-forecasting dataset",
    },
  },
  {
    daysQuiet: 30,
    card: {
      name: "Tyler Endicott",
      roleType: "collaborator",
      institution: "Westshore Marine Lab",
      field: "Ecology · coastal kelp forests",
      whereMet: "Joint survey dive",
      notes: "Co-writing a short paper on how kelp forests recover after winter storms.",
      promised: "Send her the cleaned survey counts",
    },
  },
  {
    daysQuiet: 20,
    card: {
      name: "Johnny Utah",
      roleType: "advisor_pi",
      institution: "Westshore Institute of Technology",
      field: "Physics · fluid dynamics",
      whereMet: "Lab group meeting",
      notes: "Wants a draft of the turbulence chapter before the end of term.",
      promised: "Draft of thesis chapter 3",
    },
  },
  {
    daysQuiet: 140,
    card: {
      name: "Anne Marie Chadwick",
      roleType: "letter_writer",
      institution: "North Shore College",
      field: "Materials science · composite foams",
      whereMet: "Summer school on polymer materials",
      notes: "Wrote my letter for the summer school. Training for a big competition this winter.",
    },
  },
  {
    daysQuiet: 300,
    card: {
      name: "Matt Johnson",
      roleType: "conference_contact",
      institution: "Southern Bay University",
      field: "Mathematics · wave modelling",
      whereMet: "Poster session at the applied math meeting",
      notes: "Liked my poster on rogue-wave statistics. Said to email him about a visiting spot in his group.",
      offered: "A short visit to his group",
    },
  },
];

/** The local calendar date `days` days before `today`, as YYYY-MM-DD */
export function daysAgoISO(days: number, today: Date = new Date()): string {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - days);
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}

/** Builds the sample contacts, dated relative to `today` */
export function buildSampleContacts(today: Date = new Date()): Contact[] {
  const timestamp = today.toISOString();
  return SAMPLE_CARDS.map(({ daysQuiet, card }, i) => ({
    ...card,
    id: `sample-${i + 1}`,
    sample: true,
    lastContactDate: daysAgoISO(daysQuiet, today),
    createdAt: timestamp,
    updatedAt: timestamp,
  }));
}

/**
 * Adds the sample cards for a first-time visitor only: someone whose browser has
 * never saved any contacts. Anyone who has ever saved a contact, or cleared the
 * samples (which saves an empty list), is left alone.
 * Returns true if samples were added.
 */
export function seedSamplesIfFirstVisit(today: Date = new Date()): boolean {
  try {
    if (window.localStorage.getItem(CONTACTS_KEY) !== null) return false;
  } catch {
    // Storage is blocked: don't add cards we could never clear
    return false;
  }
  saveContacts(buildSampleContacts(today));
  return true;
}

/** Removes every sample card and keeps the person's own cards */
export function clearSamples(): void {
  saveContacts(loadContacts().filter((c) => !c.sample));
}
