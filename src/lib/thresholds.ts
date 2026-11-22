import type { ThresholdConfig } from "@/types/settings";
import type { Contact, RoleType, RecruiterMode } from "@/types/contact";
import { ROLE_LABELS, RECRUITER_MODE_LABELS } from "@/types/contact";

/**
 * Default "goes cold" thresholds in days per role type.
 * This is the single source of truth — no other file may define threshold constants.
 */
export const DEFAULT_THRESHOLDS: ThresholdConfig = {
  advisor_pi: 14,
  committee_member: 30,
  mentor: 30,
  target_company: 30,
  hiring_manager_recruiter_active: 7,
  hiring_manager_recruiter_maintaining: 45,
  collaborator: 45,
  letter_writer: 60,
  conference_contact: 90,
};

/** Settings rows, in display order. Labels live here so Settings never hard-codes them. */
export const THRESHOLD_FIELDS: ReadonlyArray<{
  key: keyof ThresholdConfig;
  label: string;
}> = [
  { key: "advisor_pi", label: ROLE_LABELS.advisor_pi },
  { key: "committee_member", label: ROLE_LABELS.committee_member },
  { key: "mentor", label: ROLE_LABELS.mentor },
  { key: "target_company", label: ROLE_LABELS.target_company },
  {
    key: "hiring_manager_recruiter_active",
    label: `${ROLE_LABELS.hiring_manager_recruiter} · ${RECRUITER_MODE_LABELS.active}`,
  },
  {
    key: "hiring_manager_recruiter_maintaining",
    label: `${ROLE_LABELS.hiring_manager_recruiter} · ${RECRUITER_MODE_LABELS.maintaining}`,
  },
  { key: "collaborator", label: ROLE_LABELS.collaborator },
  { key: "letter_writer", label: ROLE_LABELS.letter_writer },
  { key: "conference_contact", label: ROLE_LABELS.conference_contact },
];

export const MAX_THRESHOLD_DAYS = 3650;

/** A threshold must be a whole number of days from 1 to 3650 */
export function isValidThresholdDays(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= MAX_THRESHOLD_DAYS;
}

/**
 * Returns the base threshold (days) for a given role type from the config.
 * Does NOT apply per-card overrides.
 */
export function getRoleThreshold(
  roleType: RoleType,
  recruiterMode: RecruiterMode | undefined,
  config: ThresholdConfig
): number {
  if (roleType === "hiring_manager_recruiter") {
    return recruiterMode === "active"
      ? config.hiring_manager_recruiter_active
      : config.hiring_manager_recruiter_maintaining;
  }
  return config[roleType];
}

/**
 * Returns the effective threshold that governs a specific card:
 * - card-level thresholdOverride if set (non-null, > 0)
 * - otherwise the global role-type default from config
 */
export function getActiveThreshold(
  contact: Contact,
  config: ThresholdConfig
): number {
  if (contact.thresholdOverride != null && contact.thresholdOverride > 0) {
    return contact.thresholdOverride;
  }
  return getRoleThreshold(contact.roleType, contact.recruiterMode, config);
}
