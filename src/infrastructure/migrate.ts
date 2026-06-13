import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, closePool } from './db.js';

/**
 * Tiny forward-only migration runner: applies every `migrations/*.sql` in
 * filename order, once, tracked in a `schema_migrations` table. Deliberately
 * minimal — a real service would use a library (node-pg-migrate / Flyway), but
 * for this scope a transparent 20-line runner is easier to read and review.
 */
const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, '..', '..', 'migrations');

export async function migrate(): Promise<void> {
  await pool.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  );
  const files = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    const { rowCount } = await pool.query('SELECT 1 FROM schema_migrations WHERE name = $1', [file]);
    if (rowCount) continue;
    const sql = readFileSync(join(migrationsDir, file), 'utf8');
    await pool.query('BEGIN');
    try {
      await pool.query(sql);
      await pool.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      await pool.query('COMMIT');
      console.log(`[migrate] applied ${file}`);
    } catch (e) {
      await pool.query('ROLLBACK');
      throw e;
    }
  }
}

// Allow `npm run migrate` to run this file directly.
if (import.meta.url === `file://${process.argv[1]}`) {
  migrate()
    .then(() => closePool())
    .then(() => console.log('[migrate] done'))
    .catch((e) => {
      console.error('[migrate] failed:', e);
      process.exit(1);
    });
}
