import { describe, it, expect } from 'vitest';
import { evaluate, type EvaluationContext, type GlobalPolicy } from '../../src/domain/evaluate.js';
import type { Preference } from '../../src/domain/preferences.js';

/**
 * The five behavioural scenarios from the brief, tested against the pure engine.
 * No database, no HTTP — just inputs and the decision, which is the point of
 * keeping evaluate() pure.
 */

// Mirrors the seeded defaults (migrations/001_init.sql).
const defaults: Preference[] = [
  { type: 'transactional_email', channel: 'email', enabled: true },
  { type: 'marketing_email', channel: 'email', enabled: false },
  { type: 'transactional_sms', channel: 'sms', enabled: true },
  { type: 'marketing_sms', channel: 'sms', enabled: false },
  { type: 'transactional_push', channel: 'push', enabled: true },
  { type: 'marketing_push', channel: 'push', enabled: true },
];

const ctx = (over: Partial<EvaluationContext> = {}): EvaluationContext => ({
  defaults,
  userOverrides: [],
  globalPolicies: [],
  quietHours: null,
  ...over,
});

const AT_NOON = '2026-05-21T09:00:00Z'; // 12:00 in Europe/Moscow (UTC+3)

describe('scenario 1 — new user falls back to defaults', () => {
  it('allows a default-on type (transactional_email)', () => {
    const r = evaluate(
      { notificationType: 'transactional_email', channel: 'email', region: 'RU', datetime: AT_NOON },
      ctx(),
    );
    expect(r).toEqual({ decision: 'allow', reason: 'allowed' });
  });

  it('denies a default-off type (marketing_email) as disabled_by_default', () => {
    const r = evaluate(
      { notificationType: 'marketing_email', channel: 'email', region: 'RU', datetime: AT_NOON },
      ctx(),
    );
    expect(r).toEqual({ decision: 'deny', reason: 'disabled_by_default' });
  });
});

describe('scenario 2 — a user override beats the default', () => {
  it('user turning a default-on type off → disabled_by_user', () => {
    const r = evaluate(
      { notificationType: 'marketing_push', channel: 'push', region: 'RU', datetime: AT_NOON },
      ctx({ userOverrides: [{ type: 'marketing_push', channel: 'push', enabled: false }] }),
    );
    expect(r).toEqual({ decision: 'deny', reason: 'disabled_by_user' });
  });

  it('disabling marketing does not affect transactional on the same channel', () => {
    const c = ctx({ userOverrides: [{ type: 'marketing_email', channel: 'email', enabled: false }] });
    expect(evaluate({ notificationType: 'marketing_email', channel: 'email', region: 'RU', datetime: AT_NOON }, c).decision).toBe('deny');
    expect(evaluate({ notificationType: 'transactional_email', channel: 'email', region: 'RU', datetime: AT_NOON }, c).decision).toBe('allow');
  });
});

describe('scenario 3 — quiet hours (timezone-aware)', () => {
  const quietHours = { startMinute: 22 * 60, endMinute: 8 * 60, timezone: 'Europe/Moscow' }; // 22:00–08:00
  const NIGHT = '2026-05-21T20:30:00Z'; // 23:30 in Moscow → inside the window

  it('blocks marketing push during quiet hours', () => {
    const r = evaluate(
      { notificationType: 'marketing_push', channel: 'push', region: 'RU', datetime: NIGHT },
      ctx({ quietHours }),
    );
    expect(r).toEqual({ decision: 'deny', reason: 'quiet_hours' });
  });

  it('lets transactional push through during quiet hours (exempt)', () => {
    const r = evaluate(
      { notificationType: 'transactional_push', channel: 'push', region: 'RU', datetime: NIGHT },
      ctx({ quietHours }),
    );
    expect(r).toEqual({ decision: 'allow', reason: 'allowed' });
  });

  it('allows marketing push outside quiet hours', () => {
    const r = evaluate(
      { notificationType: 'marketing_push', channel: 'push', region: 'RU', datetime: AT_NOON },
      ctx({ quietHours }),
    );
    expect(r).toEqual({ decision: 'allow', reason: 'allowed' });
  });
});

describe('scenario 4 — global policy', () => {
  const euNoMarketingSms: GlobalPolicy = { notificationType: 'marketing_sms', channel: 'sms', region: 'EU' };

  it('blocks the type/channel in the policed region', () => {
    const r = evaluate(
      { notificationType: 'marketing_sms', channel: 'sms', region: 'EU', datetime: AT_NOON },
      ctx({ globalPolicies: [euNoMarketingSms] }),
    );
    expect(r).toEqual({ decision: 'deny', reason: 'blocked_by_global_policy' });
  });

  it('policy is region-scoped — same request in US is judged by preferences instead', () => {
    const r = evaluate(
      { notificationType: 'marketing_sms', channel: 'sms', region: 'US', datetime: AT_NOON },
      ctx({ globalPolicies: [euNoMarketingSms] }),
    );
    expect(r).toEqual({ decision: 'deny', reason: 'disabled_by_default' });
  });

  it('a global deny overrides a user opt-in', () => {
    const r = evaluate(
      { notificationType: 'marketing_sms', channel: 'sms', region: 'EU', datetime: AT_NOON },
      ctx({ globalPolicies: [euNoMarketingSms], userOverrides: [{ type: 'marketing_sms', channel: 'sms', enabled: true }] }),
    );
    expect(r).toEqual({ decision: 'deny', reason: 'blocked_by_global_policy' });
  });
});

describe('scenario 5 — idempotency at the pure layer', () => {
  it('evaluate is a pure function: same inputs → same output, no matter how often', () => {
    const input = { notificationType: 'marketing_email', channel: 'email', region: 'RU', datetime: AT_NOON } as const;
    const a = evaluate(input, ctx());
    const b = evaluate(input, ctx());
    expect(a).toEqual(b);
  });

  it('a duplicated user override resolves to a single effective state', () => {
    // The DB upsert can never produce duplicates; even if it somehow did, the
    // first match wins and the result is stable. (End-to-end idempotency over
    // the API is covered in test/integration.)
    const c = ctx({
      userOverrides: [
        { type: 'marketing_push', channel: 'push', enabled: false },
        { type: 'marketing_push', channel: 'push', enabled: false },
      ],
    });
    const r = evaluate({ notificationType: 'marketing_push', channel: 'push', region: 'RU', datetime: AT_NOON }, c);
    expect(r).toEqual({ decision: 'deny', reason: 'disabled_by_user' });
  });
});
