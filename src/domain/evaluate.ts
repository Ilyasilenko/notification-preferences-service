import { CATEGORY_BY_TYPE, type Channel, type EvaluationResult, type NotificationType, type Region } from './types.js';
import { isWithinQuietHours, type QuietHours } from './quietHours.js';
import { resolveEnabled, type Preference } from './preferences.js';

/**
 * An org-level deny rule. A `null` field is a wildcard, so
 * `{ notificationType: 'marketing_sms', channel: null, region: 'EU' }` denies
 * marketing SMS on every channel in the EU. Policies only ever restrict.
 */
export interface GlobalPolicy {
  notificationType: NotificationType | null;
  channel: Channel | null;
  region: Region | null;
}

export interface EvaluationInput {
  notificationType: NotificationType;
  channel: Channel;
  region: Region;
  datetime: string; // UTC ISO-8601
}

/** Everything the pure decision needs. Loaded from the DB by the app layer,
 *  but the engine itself never touches I/O — which is what makes the five
 *  behavioural scenarios unit-testable without a database. */
export interface EvaluationContext {
  defaults: Preference[];
  userOverrides: Preference[];
  globalPolicies: GlobalPolicy[];
  quietHours?: QuietHours | null;
}

function policyMatches(p: GlobalPolicy, input: EvaluationInput): boolean {
  return (
    (p.notificationType === null || p.notificationType === input.notificationType) &&
    (p.channel === null || p.channel === input.channel) &&
    (p.region === null || p.region === input.region)
  );
}

/**
 * The decision engine. Pure: same input + context always yields the same result,
 * no I/O, no clock of its own (the instant is passed in).
 *
 * Precedence, most authoritative first — the order is the business rule:
 *
 *   1. Global policy. An org-level deny (e.g. "no marketing SMS in the EU")
 *      overrides any user choice; the platform can't let a user opt back into
 *      something compliance forbids.
 *   2. On/off preference. User override beats default. An unconfigured pair is
 *      denied conservatively (don't send what nobody enabled).
 *   3. Quiet hours. Only for quiet-hours-respecting categories — transactional
 *      notifications bypass them so receipts/2FA still arrive at night.
 *
 * Each branch returns its own reason so callers (and logs) can see *why*.
 */
export function evaluate(input: EvaluationInput, ctx: EvaluationContext): EvaluationResult {
  // 1. Org policy wins over everything.
  if (ctx.globalPolicies.some((p) => policyMatches(p, input))) {
    return { decision: 'deny', reason: 'blocked_by_global_policy' };
  }

  // 2. Effective on/off (user override > default).
  const effective = resolveEnabled(
    { type: input.notificationType, channel: input.channel },
    ctx.userOverrides,
    ctx.defaults,
  );
  if (!effective) {
    return { decision: 'deny', reason: 'no_preference_configured' };
  }
  if (!effective.enabled) {
    return {
      decision: 'deny',
      reason: effective.source === 'user' ? 'disabled_by_user' : 'disabled_by_default',
    };
  }

  // 3. Quiet hours — transactional categories are exempt.
  const respectsQuietHours = CATEGORY_BY_TYPE[input.notificationType] !== 'transactional';
  if (respectsQuietHours && ctx.quietHours && isWithinQuietHours(input.datetime, ctx.quietHours)) {
    return { decision: 'deny', reason: 'quiet_hours' };
  }

  return { decision: 'allow', reason: 'allowed' };
}
