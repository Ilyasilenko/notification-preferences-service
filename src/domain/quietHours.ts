import { DateTime } from 'luxon';

/**
 * A user's quiet-hours window, stored as minutes-from-midnight in the user's own
 * timezone. Using minutes (not a `Date`) keeps the window timezone-relative and
 * trivially comparable; the timezone is applied at evaluation time against the
 * concrete instant we're checking.
 */
export interface QuietHours {
  startMinute: number; // 0..1439, e.g. 22:00 -> 1320
  endMinute: number; // 0..1439, e.g. 08:00 -> 480
  timezone: string; // IANA name, e.g. 'Europe/Moscow'
}

/** Convert "HH:MM" to minutes-from-midnight. Throws on malformed input. */
export function hhmmToMinutes(hhmm: string): number {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  if (!m) throw new Error(`invalid time, expected HH:MM (00:00–23:59): "${hhmm}"`);
  return Number(m[1]) * 60 + Number(m[2]);
}

export function minutesToHhmm(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Is the given UTC instant inside the user's quiet-hours window, as seen in the
 * user's timezone?
 *
 * The window can wrap past midnight: a 22:00–08:00 window has start (1320) >
 * end (480), and "inside" means `minutes >= start OR minutes < end`. A same-day
 * window (start < end) is the plain `start <= minutes < end`. Equal start/end is
 * treated as a zero-length (always-off) window.
 *
 * Timezone correctness is delegated to luxon: we parse the instant as UTC, then
 * read the wall-clock time in the user's zone (so DST is handled by the library,
 * not by us).
 */
export function isWithinQuietHours(instantUtcIso: string, qh: QuietHours): boolean {
  const local = DateTime.fromISO(instantUtcIso, { zone: 'utc' }).setZone(qh.timezone);
  if (!local.isValid) {
    throw new Error(`invalid datetime or timezone: "${instantUtcIso}" / "${qh.timezone}"`);
  }
  const minutes = local.hour * 60 + local.minute;
  const { startMinute: s, endMinute: e } = qh;
  if (s === e) return false; // zero-length window
  if (s < e) return minutes >= s && minutes < e; // same-day window
  return minutes >= s || minutes < e; // wraps past midnight
}
