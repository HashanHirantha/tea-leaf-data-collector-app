import cors from 'cors';
import express from 'express';
import { createDatabaseContext } from './db/database.js';
import { createApiRouter } from './routes/api.js';

/**
 * Creates a configured Express application wired to an isolated SQLite DB context.
 * @param {{ dbPath?: string, storageRoot?: string }} [options]
 */
export function createApp(options = {}) {
  const dbContext = createDatabaseContext(options);
  const app = express();

  app.use(
    cors({
      origin: true,
      exposedHeaders: [
        'Content-Disposition',
        'X-TeaField-Sha256',
        'X-TeaField-Samples',
        'X-TeaField-Photos',
      ],
    }),
  );
  app.use(express.json({ limit: '10mb' }));
  app.use('/api', createApiRouter(dbContext));

  return { app, dbContext };
}
