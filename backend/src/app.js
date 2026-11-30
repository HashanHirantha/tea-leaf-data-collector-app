import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { createDatabaseContext } from './db/database.js';
import { createApiRouter } from './routes/api.js';

/**
 * Creates a configured Express application wired to an isolated SQLite DB context.
 * Optionally serves a built frontend bundle when `staticDir` or `TEAFIELD_STATIC_DIR` is set.
 * @param {{ dbPath?: string, storageRoot?: string, staticDir?: string }} [options]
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

  const staticDir = options.staticDir ?? process.env.TEAFIELD_STATIC_DIR;
  if (staticDir && fs.existsSync(staticDir)) {
    const resolvedStaticDir = path.resolve(staticDir);
    const indexHtml = path.join(resolvedStaticDir, 'index.html');
    app.use(express.static(resolvedStaticDir));
    app.use((req, res, next) => {
      if (
        (req.method !== 'GET' && req.method !== 'HEAD') ||
        req.path === '/api' ||
        req.path.startsWith('/api/')
      ) {
        return next();
      }
      return res.sendFile(indexHtml);
    });
  }

  return { app, dbContext };
}
