import type { Contact, CardState } from "@/types/contact";
import type { ThresholdConfig } from "@/types/settings";
import { getActiveThreshold } from "@/lib/thresholds";

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/**
 * Turns "YYYY-MM-DD" into a calendar-day number (UTC midnight of that date).
 * We read the year/month/day straight from the text so the result never
 * shifts by a day depending on the user's time zone.
 */
function calendarDay(value: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (match) {
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const parsed = new Date(value);
  return Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

/**
 * Whole calendar days between lastContactDate and today.
 * A future date counts as 0 days (Glowing). An unreadable date also counts as 0.
 * `today` can be passed in so tests don't depend on the real clock.
 */
export function daysSinceContact(
  lastContactDate: string,
  today: Date = new Date()
): number {
  const last = calendarDay(lastContactDate);
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.floor((now - last) / MS_PER_DAY);
  return Number.isFinite(days) ? Math.max(0, days) : 0;
}

/**
 * Derives CardState from days since last contact vs. the card's active threshold T.
 *
 * Glowing:    0       – T × 0.5   (fresh)
 * Warm:       T × 0.5 – T         (recent)
 * Cooling:    T       – T × 2     (going quiet)
 * Smoldering: T × 2   – T × 3     (fading)
 * Ash:        T × 3 and beyond    (dormant)
 *
 * Card state is NEVER stored — always computed at render time.
 */
export function getCardState(
  contact: Contact,
  config: ThresholdConfig,
  today: Date = new Date()
): CardState {
  const T = getActiveThreshold(contact, config);
  const days = daysSinceContact(contact.lastContactDate, today);

  if (days < T * 0.5) return "glowing";
  if (days < T) return "warm";
  if (days < T * 2) return "cooling";
  if (days < T * 3) return "smoldering";
  return "ash";
}
