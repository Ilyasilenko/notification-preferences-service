import { z } from 'zod';
import { CHANNELS, NOTIFICATION_TYPES } from '../domain/types.js';
import { hhmmToMinutes, isValidTimezone } from '../domain/quietHours.js';

// Validators are built from the same `as const` tuples as the domain types, so
// the wire contract can't drift from them. Quiet hours come in as friendly
// "HH:MM" strings and are converted to the domain's minutes here, at the edge —
// including rejecting a bad timezone at write time rather than failing later in
// evaluate().
export const notificationTypeSchema = z.enum(NOTIFICATION_TYPES);
export const channelSchema = z.enum(CHANNELS);

export const preferenceChangeSchema = z.object({
  type: notificationTypeSchema,
  channel: channelSchema,
  enabled: z.boolean(),
});

export const quietHoursInputSchema = z
  .object({
    start: z.string(),
    end: z.string(),
    timezone: z.string().min(1),
  })
  .transform((q, ctx) => {
    if (!isValidTimezone(q.timezone)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `unknown timezone: "${q.timezone}"` });
      return z.NEVER;
    }
    try {
      return { startMinute: hhmmToMinutes(q.start), endMinute: hhmmToMinutes(q.end), timezone: q.timezone };
    } catch (e) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: (e as Error).message });
      return z.NEVER;
    }
  });

export const updatePreferencesSchema = z
  .object({
    changes: z.array(preferenceChangeSchema).optional(),
    quietHours: quietHoursInputSchema.optional(),
  })
  .refine((b) => (b.changes && b.changes.length > 0) || b.quietHours, {
    message: 'provide `changes` and/or `quietHours`',
  });

export const evaluateSchema = z.object({
  userId: z.string().min(1),
  notificationType: notificationTypeSchema,
  channel: channelSchema,
  region: z.string().min(1),
  datetime: z.string().datetime({ offset: true }),
});

export type UpdatePreferencesBody = z.infer<typeof updatePreferencesSchema>;
export type EvaluateBody = z.infer<typeof evaluateSchema>;
