import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const storageRoot =
  process.env.TEAFIELD_STORAGE_DIR || path.resolve(__dirname, '..', 'storage');
const port = Number(process.env.PORT || 4000);

const { app, dbContext } = createApp({ storageRoot });

app.listen(port, () => {
  console.log(`TeaField Capture Backend running at http://localhost:${port}`);
  console.log(`SQLite DB: ${dbContext.dbPath}`);
});
