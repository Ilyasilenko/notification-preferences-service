import { pool, type Queryable } from '../db.js';
import type { GlobalPolicy } from '../../domain/evaluate.js';
import type { Channel, NotificationType, Region } from '../../domain/types.js';

export class PoliciesRepository {
  // Org policies are low-cardinality (a handful of compliance rules), so we
  // load them all and let the domain do the matching — one matching
  // implementation, in evaluate(), instead of duplicating it in SQL. If this
  // table ever grew large, push the wildcard filter back into the query.
  async getAll(db: Queryable = pool): Promise<GlobalPolicy[]> {
    const { rows } = await db.query(`SELECT notification_type, channel, region FROM global_policies`);
    return rows.map((r) => ({
      notificationType: (r.notification_type as NotificationType) ?? null,
      channel: (r.channel as Channel) ?? null,
      region: (r.region as Region) ?? null,
    }));
  }
}
