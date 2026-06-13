// Vocabulary of the service. `as const` tuples so the union types and the zod
// validators (api/validation.ts) come from one source and can't drift.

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

export type NotificationCategory = 'transactional' | 'marketing';

// Category decides one thing: whether quiet hours apply (transactional doesn't).
// Kept as data, not a name-prefix check, so adding a type is one entry here.
export const CATEGORY_BY_TYPE: Record<NotificationType, NotificationCategory> = {
  transactional_email: 'transactional',
  marketing_email: 'marketing',
  transactional_sms: 'transactional',
  marketing_sms: 'marketing',
  transactional_push: 'transactional',
  marketing_push: 'marketing',
};

export type Region = string; // 'EU', 'US', 'RU', ...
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
