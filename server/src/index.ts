import app from './app';
import { config } from './config';
import { ensureDatabaseReady } from './bootstrapDb';
import { resolvedDatabaseUrl } from './db';

async function start() {
  await ensureDatabaseReady();

  app.listen(config.port, () => {
    console.log(`[OpenPayables] Server running on http://localhost:${config.port}`);
    console.log(
      `[OpenPayables] Database: ${resolvedDatabaseUrl.startsWith('file:') ? 'SQLite' : 'Configured Relational DB'} | Demo Mode: ${config.isDemoMode}`
    );
  });
}

start().catch((err) => {
  console.error('[OpenPayables] Fatal startup error:', err);
  process.exit(1);
});
