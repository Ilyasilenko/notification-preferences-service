import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createServer } from '../../src/api/server.js';
import { migrate } from '../../src/infrastructure/migrate.js';
import { pool, closePool } from '../../src/infrastructure/db.js';

/**
 * End-to-end over the real HTTP + PostgreSQL stack. Needs a database, so it
 * skips when DATABASE_URL is unset (the domain suite still proves the rules).
 * Run it with: DATABASE_URL=... npm test  (docker compose up -d db first).
 */
const hasDb = !!process.env.DATABASE_URL;

describe.skipIf(!hasDb)('API + PostgreSQL', () => {
  const app = createServer();
  const userId = `test-user-${Date.now()}`;

  beforeAll(async () => {
    await migrate();
  });
  afterAll(async () => {
    await pool.query('DELETE FROM user_preferences WHERE user_id = $1', [userId]);
    await pool.query('DELETE FROM user_quiet_hours WHERE user_id = $1', [userId]);
    await closePool();
  });

  it('a new user sees the default preference set', async () => {
    const res = await request(app).get(`/users/${userId}/preferences`).expect(200);
    const marketingEmail = res.body.preferences.find((p: any) => p.type === 'marketing_email');
    const txEmail = res.body.preferences.find((p: any) => p.type === 'transactional_email');
    expect(marketingEmail).toMatchObject({ enabled: false, source: 'default' });
    expect(txEmail).toMatchObject({ enabled: true, source: 'default' });
  });

  it('a user can disable a type and it shows as their own override', async () => {
    await request(app)
      .post(`/users/${userId}/preferences`)
      .send({ changes: [{ type: 'marketing_email', channel: 'email', enabled: false }] })
      .expect(200);
    const res = await request(app).get(`/users/${userId}/preferences`).expect(200);
    expect(res.body.preferences.find((p: any) => p.type === 'marketing_email')).toMatchObject({
      enabled: false,
      source: 'user',
    });
  });

  it('applying the same change twice is idempotent', async () => {
    const body = { changes: [{ type: 'marketing_push', channel: 'push', enabled: false }] };
    await request(app).post(`/users/${userId}/preferences`).send(body).expect(200);
    await request(app).post(`/users/${userId}/preferences`).send(body).expect(200);
    const { rows } = await pool.query(
      `SELECT enabled FROM user_preferences WHERE user_id = $1 AND notification_type = 'marketing_push'`,
      [userId],
    );
    expect(rows).toHaveLength(1); // exactly one row, not two
    expect(rows[0].enabled).toBe(false);
  });

  it('quiet hours block marketing but not transactional pushes', async () => {
    await request(app)
      .post(`/users/${userId}/preferences`)
      .send({
        changes: [{ type: 'marketing_push', channel: 'push', enabled: true }],
        quietHours: { start: '22:00', end: '08:00', timezone: 'Europe/Moscow' },
      })
      .expect(200);

    const night = '2026-05-21T20:30:00Z'; // 23:30 MSK
    const mk = await request(app)
      .post('/evaluate')
      .send({ userId, notificationType: 'marketing_push', channel: 'push', region: 'RU', datetime: night })
      .expect(200);
    const tx = await request(app)
      .post('/evaluate')
      .send({ userId, notificationType: 'transactional_push', channel: 'push', region: 'RU', datetime: night })
      .expect(200);

    expect(mk.body).toEqual({ decision: 'deny', reason: 'quiet_hours' });
    expect(tx.body).toEqual({ decision: 'allow', reason: 'allowed' });
  });

  it('a seeded global policy blocks marketing_sms in the EU', async () => {
    const res = await request(app)
      .post('/evaluate')
      .send({
        userId,
        notificationType: 'marketing_sms',
        channel: 'sms',
        region: 'EU',
        datetime: '2026-05-21T12:00:00Z',
      })
      .expect(200);
    expect(res.body).toEqual({ decision: 'deny', reason: 'blocked_by_global_policy' });
  });

  it('rejects an unknown notification type with 400', async () => {
    await request(app)
      .post('/evaluate')
      .send({ userId, notificationType: 'not_a_type', channel: 'email', region: 'RU', datetime: '2026-05-21T12:00:00Z' })
      .expect(400);
  });
});
