import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabaseContext } from '../db/database.js';
import { PhotoService } from '../services/photoService.js';
import { SampleService } from '../services/sampleService.js';
import { seedDemoDataset } from '../services/seedService.js';
import { SettingsService } from '../services/settingsService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const storageRoot =
  process.env.TEAFIELD_STORAGE_DIR || path.resolve(__dirname, '..', '..', 'storage');

const ctx = createDatabaseContext({ storageRoot });
const settingsService = new SettingsService(ctx.db);
const sampleService = new SampleService(ctx.db, settingsService);
const photoService = new PhotoService(ctx.db, ctx.photosDir, sampleService, settingsService);

const res = seedDemoDataset({ sampleService, photoService });
console.log(`Seeded ${res.seededCount} Sri Lankan tea research samples.`);
