import { pool } from '../db.js';
import type { GlobalPolicy } from '../../domain/evaluate.js';
import type { Channel, NotificationType, Region } from '../../domain/types.js';

export class PoliciesRepository {
  /**
   * All deny policies that could match this request, fetched with the wildcard
   * logic pushed into SQL (NULL column = matches any). For this scope the policy
   * table is tiny; the matching could equally run in the domain layer, but
   * filtering in SQL keeps the row count returned to the engine minimal and is
   * the shape that scales if policies grow.
   */
  async findMatching(type: NotificationType, channel: Channel, region: Region): Promise<GlobalPolicy[]> {
    const { rows } = await pool.query(
      `SELECT notification_type, channel, region
         FROM global_policies
        WHERE (notification_type IS NULL OR notification_type = $1)
          AND (channel           IS NULL OR channel           = $2)
          AND (region            IS NULL OR region            = $3)`,
      [type, channel, region],
    );
    return rows.map((r) => ({
      notificationType: (r.notification_type as NotificationType) ?? null,
      channel: (r.channel as Channel) ?? null,
      region: (r.region as Region) ?? null,
    }));
  }
}
