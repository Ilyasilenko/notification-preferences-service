import { pool, type Queryable } from '../db.js';
import type { Preference } from '../../domain/preferences.js';
import type { Channel, NotificationType, UserId } from '../../domain/types.js';

export class PreferencesRepository {
  async getDefaults(db: Queryable = pool): Promise<Preference[]> {
    const { rows } = await db.query(`SELECT notification_type, channel, enabled FROM notification_defaults`);
    return rows.map(toPreference);
  }

  async getUserOverrides(userId: UserId, db: Queryable = pool): Promise<Preference[]> {
    const { rows } = await db.query(
      `SELECT notification_type, channel, enabled FROM user_preferences WHERE user_id = $1`,
      [userId],
    );
    return rows.map(toPreference);
  }

  // UPSERT to a target state, so applying the same change twice converges to the
  // same row. That's the idempotency guarantee.
  async setUserPreference(
    userId: UserId,
    type: NotificationType,
    channel: Channel,
    enabled: boolean,
    db: Queryable = pool,
  ): Promise<void> {
    await db.query(
      `INSERT INTO user_preferences (user_id, notification_type, channel, enabled)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, notification_type, channel)
       DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()`,
      [userId, type, channel, enabled],
    );
  }
}

function toPreference(row: { notification_type: string; channel: string; enabled: boolean }): Preference {
  return { type: row.notification_type as NotificationType, channel: row.channel as Channel, enabled: row.enabled };
}
