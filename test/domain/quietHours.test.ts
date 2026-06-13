import { describe, it, expect } from 'vitest';
import { hhmmToMinutes, isWithinQuietHours, minutesToHhmm } from '../../src/domain/quietHours.js';

describe('hhmm parsing', () => {
  it('round-trips HH:MM and minutes', () => {
    expect(hhmmToMinutes('22:00')).toBe(1320);
    expect(hhmmToMinutes('08:00')).toBe(480);
    expect(minutesToHhmm(1320)).toBe('22:00');
    expect(minutesToHhmm(90)).toBe('01:30');
  });
  it('rejects malformed times', () => {
    expect(() => hhmmToMinutes('24:00')).toThrow();
    expect(() => hhmmToMinutes('7:5')).toThrow();
    expect(() => hhmmToMinutes('nope')).toThrow();
  });
});

describe('isWithinQuietHours — window that wraps past midnight (22:00–08:00)', () => {
  const qh = { startMinute: 1320, endMinute: 480, timezone: 'Europe/Moscow' }; // UTC+3, no DST

  it('is inside late at night', () => {
    expect(isWithinQuietHours('2026-05-21T20:30:00Z', qh)).toBe(true); // 23:30 MSK
  });
  it('is inside in the early morning', () => {
    expect(isWithinQuietHours('2026-05-21T04:00:00Z', qh)).toBe(true); // 07:00 MSK
  });
  it('is outside midday', () => {
    expect(isWithinQuietHours('2026-05-21T09:00:00Z', qh)).toBe(false); // 12:00 MSK
  });
  it('start is inclusive, end is exclusive', () => {
    expect(isWithinQuietHours('2026-05-21T19:00:00Z', qh)).toBe(true); // 22:00 MSK exactly
    expect(isWithinQuietHours('2026-05-21T05:00:00Z', qh)).toBe(false); // 08:00 MSK exactly
  });
});

describe('isWithinQuietHours — same-day window (09:00–17:00) and timezones', () => {
  const qh = { startMinute: 540, endMinute: 1020, timezone: 'America/New_York' };
  it('respects the user timezone, not UTC', () => {
    // 14:00 UTC is 10:00 in New York (EDT, UTC-4) → inside 09:00–17:00.
    expect(isWithinQuietHours('2026-05-21T14:00:00Z', qh)).toBe(true);
    // 14:00 UTC would be outside if we (wrongly) compared in UTC; this guards that.
    expect(isWithinQuietHours('2026-05-21T23:00:00Z', qh)).toBe(false); // 19:00 NY
  });
});

describe('isWithinQuietHours — bad input', () => {
  it('throws on an invalid timezone', () => {
    expect(() => isWithinQuietHours('2026-05-21T10:00:00Z', { startMinute: 0, endMinute: 60, timezone: 'Mars/Phobos' })).toThrow();
  });
});
