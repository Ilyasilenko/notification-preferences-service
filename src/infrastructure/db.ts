import pg from 'pg';

/**
 * One shared connection pool. `DATABASE_URL` is the only knob; everything else
 * uses pg's defaults. Exported as a singleton so repositories and tests share
 * the same pool (and so a test can close it cleanly).
 */
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

export type Queryable = Pick<pg.Pool, 'query'>;

export async function closePool(): Promise<void> {
  await pool.end();
}
