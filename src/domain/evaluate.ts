import { CATEGORY_BY_TYPE, type Channel, type EvaluationResult, type NotificationType, type Region } from './types.js';
import { isWithinQuietHours, type QuietHours } from './quietHours.js';
import { resolveEnabled, type Preference } from './preferences.js';

// A null field is a wildcard, so { notificationType: 'marketing_sms', channel:
// null, region: 'EU' } denies marketing SMS on any channel in the EU.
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

// Loaded from the DB by the app layer; the engine itself never does I/O, which
// is what makes the behavioural scenarios testable without a database.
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

// Pure decision. Precedence is the business rule, most authoritative first:
//   1. Global policy — an org deny overrides any user choice (compliance).
//   2. On/off — user override beats default; an unconfigured pair is denied.
//   3. Quiet hours — only for non-transactional types, so 2FA/receipts still
//      go out at night.
// Each branch returns its own reason so the caller and the logs see why.
export function evaluate(input: EvaluationInput, ctx: EvaluationContext): EvaluationResult {
  if (ctx.globalPolicies.some((p) => policyMatches(p, input))) {
    return { decision: 'deny', reason: 'blocked_by_global_policy' };
  }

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

  const respectsQuietHours = CATEGORY_BY_TYPE[input.notificationType] !== 'transactional';
  if (respectsQuietHours && ctx.quietHours && isWithinQuietHours(input.datetime, ctx.quietHours)) {
    return { decision: 'deny', reason: 'quiet_hours' };
  }

  return { decision: 'allow', reason: 'allowed' };
}
