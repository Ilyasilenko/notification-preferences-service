import { pool, type Queryable } from '../db.js';
import type { QuietHours } from '../../domain/quietHours.js';
import type { UserId } from '../../domain/types.js';

export class QuietHoursRepository {
  async get(userId: UserId, db: Queryable = pool): Promise<QuietHours | null> {
    const { rows } = await db.query(
      `SELECT start_minute, end_minute, timezone FROM user_quiet_hours WHERE user_id = $1`,
      [userId],
    );
    const row = rows[0];
    if (!row) return null;
    return { startMinute: row.start_minute, endMinute: row.end_minute, timezone: row.timezone };
  }

  async set(userId: UserId, qh: QuietHours, db: Queryable = pool): Promise<void> {
    await db.query(
      `INSERT INTO user_quiet_hours (user_id, start_minute, end_minute, timezone)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id)
       DO UPDATE SET start_minute = EXCLUDED.start_minute,
                     end_minute   = EXCLUDED.end_minute,
                     timezone     = EXCLUDED.timezone,
                     updated_at   = now()`,
      [userId, qh.startMinute, qh.endMinute, qh.timezone],
    );
  }
}
