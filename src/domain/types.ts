/**
 * Domain types. These describe the vocabulary of the service and nothing about
 * how it's stored or served. Kept as `as const` tuples so the union types and
 * the runtime validators (src/api/validation.ts) come from one source.
 */

export const CHANNELS = ['email', 'sms', 'push', 'messenger'] as const;
export type Channel = (typeof CHANNELS)[number];

export const NOTIFICATION_TYPES = [
  'transactional_email',
  'marketing_email',
  'transactional_sms',
  'marketing_sms',
  'transactional_push',
  'marketing_push',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/**
 * Category drives one behaviour: whether quiet hours apply. Transactional
 * notifications (password resets, receipts) must reach the user even at night;
 * marketing must not. Keeping this as data — not an `if name.startsWith(...)` —
 * means adding a type is a single table entry here.
 */
export type NotificationCategory = 'transactional' | 'marketing';

export const CATEGORY_BY_TYPE: Record<NotificationType, NotificationCategory> = {
  transactional_email: 'transactional',
  marketing_email: 'marketing',
  transactional_sms: 'transactional',
  marketing_sms: 'marketing',
  transactional_push: 'transactional',
  marketing_push: 'marketing',
};

/** Region code, e.g. 'EU', 'US', 'RU'. Free-form string — regions come from the
 *  caller and from org policy; the service does not own a closed list. */
export type Region = string;

export type UserId = string;

export type Decision = 'allow' | 'deny';

export type DenyReason =
  | 'blocked_by_global_policy'
  | 'disabled_by_user'
  | 'disabled_by_default'
  | 'no_preference_configured'
  | 'quiet_hours';

export type EvaluationResult =
  | { decision: 'allow'; reason: 'allowed' }
  | { decision: 'deny'; reason: DenyReason };
