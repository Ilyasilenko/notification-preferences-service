import { describe, it, expect } from 'vitest';
import { quietHoursInputSchema, evaluateSchema } from '../src/api/validation.js';

// Pure (no DB): the request boundary. Notably the timezone is rejected here, at
// write time, instead of blowing up later inside evaluate().
describe('quiet hours input', () => {
  it('converts HH:MM to minutes', () => {
    expect(quietHoursInputSchema.parse({ start: '22:00', end: '08:00', timezone: 'Europe/Moscow' })).toEqual({
      startMinute: 1320,
      endMinute: 480,
      timezone: 'Europe/Moscow',
    });
  });
  it('rejects an unknown timezone', () => {
    expect(quietHoursInputSchema.safeParse({ start: '22:00', end: '08:00', timezone: 'Mars/Phobos' }).success).toBe(false);
  });
  it('rejects a malformed time', () => {
    expect(quietHoursInputSchema.safeParse({ start: '25:00', end: '08:00', timezone: 'UTC' }).success).toBe(false);
  });
});

describe('evaluate input', () => {
  it('rejects an unknown notification type', () => {
    expect(
      evaluateSchema.safeParse({ userId: 'u1', notificationType: 'nope', channel: 'email', region: 'EU', datetime: '2026-05-21T12:00:00Z' }).success,
    ).toBe(false);
  });
  it('accepts a well-formed request', () => {
    const r = evaluateSchema.safeParse({ userId: 'u1', notificationType: 'marketing_email', channel: 'email', region: 'EU', datetime: '2026-05-21T12:00:00Z' });
    expect(r.success).toBe(true);
  });
});
