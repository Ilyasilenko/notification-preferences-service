import { evaluate, type EvaluationInput } from '../domain/evaluate.js';
import { effectivePreferences } from '../domain/preferences.js';
import type { QuietHours } from '../domain/quietHours.js';
import type { Channel, EvaluationResult, NotificationType, UserId } from '../domain/types.js';
import { withTransaction } from '../infrastructure/db.js';
import { PreferencesRepository } from '../infrastructure/repositories/preferences.repo.js';
import { QuietHoursRepository } from '../infrastructure/repositories/quietHours.repo.js';
import { PoliciesRepository } from '../infrastructure/repositories/policies.repo.js';
import { log } from './logger.js';

export interface PreferenceChange {
  type: NotificationType;
  channel: Channel;
  enabled: boolean;
}

export interface UpdatePreferencesCommand {
  changes?: PreferenceChange[];
  quietHours?: QuietHours;
}

export interface PreferencesView {
  userId: UserId;
  preferences: Array<{ type: NotificationType; channel: Channel; enabled: boolean; source: 'user' | 'default' }>;
  quietHours: QuietHours | null;
}

// Wires the repositories to the pure domain. Holds no business rules itself —
// it loads inputs, calls evaluate(), persists changes, logs.
export class PreferencesService {
  constructor(
    private readonly prefs = new PreferencesRepository(),
    private readonly quietHours = new QuietHoursRepository(),
    private readonly policies = new PoliciesRepository(),
  ) {}

  async getPreferences(userId: UserId): Promise<PreferencesView> {
    const [defaults, overrides, qh] = await Promise.all([
      this.prefs.getDefaults(),
      this.prefs.getUserOverrides(userId),
      this.quietHours.get(userId),
    ]);
    return { userId, preferences: effectivePreferences(overrides, defaults), quietHours: qh };
  }

  async updatePreferences(userId: UserId, cmd: UpdatePreferencesCommand): Promise<PreferencesView> {
    // One transaction so a multi-field update is all-or-nothing.
    await withTransaction(async (db) => {
      for (const change of cmd.changes ?? []) {
        await this.prefs.setUserPreference(userId, change.type, change.channel, change.enabled, db);
        log.info('preference.changed', { userId, ...change });
      }
      if (cmd.quietHours) {
        await this.quietHours.set(userId, cmd.quietHours, db);
        log.info('quiet_hours.changed', { userId, ...cmd.quietHours });
      }
    });
    return this.getPreferences(userId);
  }

  async evaluate(userId: UserId, input: EvaluationInput): Promise<EvaluationResult> {
    const [defaults, overrides, qh, policies] = await Promise.all([
      this.prefs.getDefaults(),
      this.prefs.getUserOverrides(userId),
      this.quietHours.get(userId),
      this.policies.getAll(),
    ]);
    const result = evaluate(input, { defaults, userOverrides: overrides, globalPolicies: policies, quietHours: qh });
    log.info('notification.evaluated', {
      userId,
      type: input.notificationType,
      channel: input.channel,
      region: input.region,
      datetime: input.datetime,
      decision: result.decision,
      reason: result.reason,
    });
    return result;
  }
}
