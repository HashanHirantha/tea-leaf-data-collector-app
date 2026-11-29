import express from 'express';
import multer from 'multer';
import { DISEASE_CLASSES, LABEL_STATUSES, SAMPLE_STATUSES } from '../config/constants.js';
import { PhotoService } from '../services/photoService.js';
import { PackageService } from '../services/packageService.js';
import { SampleService } from '../services/sampleService.js';
import { seedDemoDataset } from '../services/seedService.js';
import { SettingsService } from '../services/settingsService.js';
import { TrashService } from '../services/trashService.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 250 * 1024 * 1024, // 250 MB max for field ZIP packages / RAW captures
  },
});

/**
 * Builds the Express API router backed by the given SQLite database context.
 * Separated from listen() so unit/integration tests can spin up ephemeral servers.
 * @param {ReturnType<import('../db/database.js').createDatabaseContext>} dbContext
 */
export function createApiRouter(dbContext) {
  const router = express.Router();

  const settingsService = new SettingsService(dbContext.db);
  const sampleService = new SampleService(dbContext.db, settingsService);
  const photoService = new PhotoService(
    dbContext.db,
    dbContext.photosDir,
    sampleService,
    settingsService,
  );
  const packageService = new PackageService(
    dbContext.db,
    { photosDir: dbContext.photosDir, exportsDir: dbContext.exportsDir },
    sampleService,
    photoService,
    settingsService,
  );
  const trashService = new TrashService(
    dbContext.db,
    {
      photosDir: dbContext.photosDir,
      exportsDir: dbContext.exportsDir,
      importsDir: dbContext.importsDir,
    },
    sampleService,
    photoService,
  );

  // Health & Metadata Dictionaries
  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'teafield-capture-backend',
      timestampUtc: new Date().toISOString(),
    });
  });

  router.get('/meta', (_req, res) => {
    res.json({
      diseaseClasses: DISEASE_CLASSES,
      sampleStatuses: SAMPLE_STATUSES,
      labelStatuses: LABEL_STATUSES,
      settings: settingsService.getAll(),
    });
  });

  // Dashboard analytics
  router.get('/dashboard', (_req, res) => {
    res.json(sampleService.getDashboardStats());
  });

  // Samples CRUD & Search
  router.get('/samples', (req, res) => {
    const samples = sampleService.listSamples({
      query: req.query.q,
      status: req.query.status,
      labelStatus: req.query.labelStatus,
      estate: req.query.estate,
      region: req.query.region,
      fieldLabel: req.query.fieldLabel,
      expertLabel: req.query.expertLabel,
      missingSide: req.query.missingSide,
    });
    res.json({ samples });
  });

  router.post('/samples', (req, res) => {
    try {
      const sample = sampleService.createSample(req.body || {});
      res.status(201).json({ sample });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.get('/samples/:uuid', (req, res) => {
    const detail = sampleService.getSampleDetail(req.params.uuid);
    if (!detail) {
      return res.status(404).json({ error: 'Sample not found.' });
    }
    return res.json(detail);
  });

  router.patch('/samples/:uuid', (req, res) => {
    const updated = sampleService.updateSample(req.params.uuid, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Sample not found.' });
    }
    return res.json({ sample: updated });
  });

  router.post('/samples/:uuid/review', (req, res) => {
    const updated = sampleService.submitExpertReview(
      req.params.uuid,
      req.body || {},
    );
    if (!updated) {
      return res.status(404).json({ error: 'Sample not found.' });
    }
    return res.json({ sample: updated });
  });

  router.get('/samples/:uuid/qr', (req, res) => {
    const payload = sampleService.buildQrPayload(req.params.uuid);
    if (!payload) {
      return res.status(404).json({ error: 'Sample not found.' });
    }
    return res.json({ payload });
  });

  // Photos Upload, Serving & Audit Trail
  router.post('/samples/:uuid/photos', upload.single('photo'), (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No photo file provided.' });
      }
      const leafSide = req.body.leaf_side;
      const saved = photoService.saveUploadedPhoto({
        sampleUuid: req.params.uuid,
        leafSide,
        buffer: req.file.buffer,
        originalFileName: req.file.originalname,
        metadata: req.body,
      });
      return res.status(201).json({ photo: saved });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  router.get('/photos/:photoUuid/file', (req, res) => {
    const photo = photoService.getPhotoByUuid(req.params.photoUuid);
    if (!photo) {
      return res.status(404).json({ error: 'Photo record not found.' });
    }
    const diskPath = photoService.resolvePhotoFilePath(photo);
    if (!diskPath) {
      return res.status(404).json({ error: 'Photo bytes missing on disk.' });
    }
    return res.sendFile(diskPath);
  });

  router.post('/photos/:photoUuid/set-primary', (req, res) => {
    const updated = photoService.setPrimaryPhoto(req.params.photoUuid);
    if (!updated) {
      return res.status(404).json({ error: 'Photo not found or trashed.' });
    }
    return res.json({ photo: updated });
  });

  // ZIP Package Inspection & Merge Import
  router.post('/packages/inspect', upload.single('package'), (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No ZIP file provided.' });
      }
      const preview = packageService.inspectZipBuffer(
        req.file.buffer,
        req.file.originalname,
      );
      return res.json({ preview });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  router.post('/packages/import', upload.single('package'), (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No ZIP file provided.' });
      }
      const result = packageService.importZipBuffer(
        req.file.buffer,
        req.file.originalname,
      );
      return res.status(201).json({ result });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  router.get('/imports', (_req, res) => {
    res.json({ imports: packageService.listImportHistory() });
  });

  router.get('/conflicts', (_req, res) => {
    res.json({ conflicts: packageService.listOpenConflicts() });
  });

  router.post('/conflicts/:id/resolve', (req, res) => {
    const resolved = packageService.resolveConflict(req.params.id, req.body || {});
    if (!resolved) {
      return res.status(404).json({ error: 'Conflict not found.' });
    }
    return res.json(resolved);
  });

  // Dataset Export (Research ZIP, Samples CSV, Photos CSV)
  router.post('/export/zip', async (req, res) => {
    try {
      const result = await packageService.exportResearchZip(req.body || {});
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${result.fileName}"`,
      );
      res.setHeader('X-TeaField-Sha256', result.sha256);
      res.setHeader('X-TeaField-Samples', String(result.sampleCount));
      res.setHeader('X-TeaField-Photos', String(result.photoCount));
      return res.sendFile(result.filePath);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.post('/export/csv', (req, res) => {
    try {
      const result = packageService.exportCsv(req.body || {});
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${result.fileName}"`,
      );
      res.setHeader('X-TeaField-Sha256', result.sha256);
      return res.send(result.buffer);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // Two-Stage Trash & Storage Management
  router.get('/trash', (_req, res) => {
    res.json(trashService.listTrash());
  });

  router.post('/samples/:uuid/trash', (req, res) => {
    res.json(trashService.moveSampleToTrash(req.params.uuid));
  });

  router.post('/trash/samples/:uuid/restore', (req, res) => {
    const sample = trashService.restoreSample(req.params.uuid);
    if (!sample) return res.status(404).json({ error: 'Sample not found.' });
    return res.json({ sample });
  });

  router.delete('/trash/samples/:uuid', (req, res) => {
    res.json(trashService.permanentlyDeleteSample(req.params.uuid));
  });

  router.post('/photos/:photoUuid/trash', (req, res) => {
    const result = trashService.movePhotoToTrash(req.params.photoUuid);
    if (!result) return res.status(404).json({ error: 'Photo not found.' });
    return res.json(result);
  });

  router.post('/trash/photos/:photoUuid/restore', (req, res) => {
    const photo = trashService.restorePhoto(req.params.photoUuid);
    if (!photo) return res.status(404).json({ error: 'Photo not found.' });
    return res.json({ photo });
  });

  router.delete('/trash/photos/:photoUuid', (req, res) => {
    const result = trashService.permanentlyDeletePhoto(req.params.photoUuid);
    if (!result) return res.status(404).json({ error: 'Photo not found.' });
    return res.json(result);
  });

  // Settings & Data Management
  router.get('/settings', (_req, res) => {
    res.json({ settings: settingsService.getAll() });
  });

  router.put('/settings', (req, res) => {
    const settings = settingsService.update(req.body || {});
    res.json({ settings });
  });

  router.post('/data-management/seed', (_req, res) => {
    try {
      const result = seedDemoDataset({ sampleService, photoService });
      res.status(201).json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/data-management/reset', (req, res) => {
    try {
      const result = trashService.resetAllProjectData(req.body?.confirmation);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  return router;
}
