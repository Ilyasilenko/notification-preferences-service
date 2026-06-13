import { pool } from '../db.js';
import type { Preference } from '../../domain/preferences.js';
import type { Channel, NotificationType, UserId } from '../../domain/types.js';

/**
 * Reads/writes for default and per-user preferences. Repositories are the only
 * place that knows SQL; they return plain domain shapes so the app/domain layers
 * never see a row or a pool.
 */
export class PreferencesRepository {
  async getDefaults(): Promise<Preference[]> {
    const { rows } = await pool.query(
      `SELECT notification_type, channel, enabled FROM notification_defaults`,
    );
    return rows.map(toPreference);
  }

  async getUserOverrides(userId: UserId): Promise<Preference[]> {
    const { rows } = await pool.query(
      `SELECT notification_type, channel, enabled FROM user_preferences WHERE user_id = $1`,
      [userId],
    );
    return rows.map(toPreference);
  }

  /**
   * Set a single (type, channel) on/off for a user. Declarative UPSERT: applying
   * the same change twice converges to the same row, which is the idempotency
   * guarantee — no version counters, no event log needed for this.
   */
  async setUserPreference(
    userId: UserId,
    type: NotificationType,
    channel: Channel,
    enabled: boolean,
  ): Promise<void> {
    await pool.query(
      `INSERT INTO user_preferences (user_id, notification_type, channel, enabled)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, notification_type, channel)
       DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()`,
      [userId, type, channel, enabled],
    );
  }
}

function toPreference(row: { notification_type: string; channel: string; enabled: boolean }): Preference {
  return {
    type: row.notification_type as NotificationType,
    channel: row.channel as Channel,
    enabled: row.enabled,
  };
}
