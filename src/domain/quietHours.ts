import { DateTime, IANAZone } from 'luxon';

// Stored as minutes-from-midnight in the user's own timezone (not a Date), so
// the window stays timezone-relative; the zone is applied at check time.
export interface QuietHours {
  startMinute: number; // 0..1439, e.g. 22:00 -> 1320
  endMinute: number; // 0..1439, e.g. 08:00 -> 480
  timezone: string; // IANA name, e.g. 'Europe/Moscow'
}

export function isValidTimezone(tz: string): boolean {
  return IANAZone.isValidZone(tz);
}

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

// Is the UTC instant inside the user's window, seen in their timezone? The
// window may wrap past midnight (22:00–08:00 -> start > end). Timezone/DST
// correctness is luxon's job: parse as UTC, read the wall clock in the user's
// zone.
export function isWithinQuietHours(instantUtcIso: string, qh: QuietHours): boolean {
  const local = DateTime.fromISO(instantUtcIso, { zone: 'utc' }).setZone(qh.timezone);
  if (!local.isValid) {
    throw new Error(`invalid datetime or timezone: "${instantUtcIso}" / "${qh.timezone}"`);
  }
  const minutes = local.hour * 60 + local.minute;
  const { startMinute: s, endMinute: e } = qh;
  if (s === e) return false;
  if (s < e) return minutes >= s && minutes < e; // same-day
  return minutes >= s || minutes < e; // wraps past midnight
}
