import { createServer } from './api/server.js';
import { migrate } from './infrastructure/migrate.js';
import { log } from './app/logger.js';

const PORT = Number(process.env.PORT ?? 3000);

async function main(): Promise<void> {
  // Apply migrations on boot so `docker compose up` gives a ready service.
  // A larger system would run migrations as a separate step in the deploy
  // pipeline rather than in-process; for this scope, boot-time is convenient.
  await migrate();
  createServer().listen(PORT, () => log.info('server.started', { port: PORT }));
}

main().catch((e) => {
  log.error('server.boot_failed', { message: e instanceof Error ? e.message : String(e) });
  process.exit(1);
});
