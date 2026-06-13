import { createServer } from './api/server.js';
import { migrate } from './infrastructure/migrate.js';
import { log } from './app/logger.js';

const PORT = Number(process.env.PORT ?? 3000);

async function main(): Promise<void> {
  // Migrate on boot for convenience; a real deploy would run it as a separate step.
  await migrate();
  createServer().listen(PORT, () => log.info('server.started', { port: PORT }));
}

main().catch((e) => {
  log.error('server.boot_failed', { message: e instanceof Error ? e.message : String(e) });
  process.exit(1);
});
