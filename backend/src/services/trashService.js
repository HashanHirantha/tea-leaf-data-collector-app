import fs from 'node:fs';
import { nowUtcIso } from '../utils/idGenerator.js';
import { resolveSafeChildPath } from '../utils/pathSafety.js';

export class TrashService {
  /**
   * @param {import('node:sqlite').DatabaseSync} db
   * @param {{ photosDir: string, exportsDir: string, importsDir: string }} paths
   * @param {import('./sampleService.js').SampleService} sampleService
   * @param {import('./photoService.js').PhotoService} photoService
   */
  constructor(db, paths, sampleService, photoService) {
    this.db = db;
    this.paths = paths;
    this.sampleService = sampleService;
    this.photoService = photoService;
  }

  /**
   * Lists soft-deleted samples and individually soft-deleted photos on active samples.
   */
  listTrash() {
    const trashedSamples = this.db
      .prepare(
        `SELECT s.*,
           (SELECT COUNT(*) FROM leaf_photos p WHERE p.sample_uuid = s.sample_uuid) AS photo_count
         FROM leaf_samples s
         WHERE s.deleted_at_utc IS NOT NULL
         ORDER BY s.deleted_at_utc DESC`,
      )
      .all();

    const trashedPhotos = this.db
      .prepare(
        `SELECT p.*, s.sample_code, s.estate_name
         FROM leaf_photos p
         INNER JOIN leaf_samples s ON s.sample_uuid = p.sample_uuid
         WHERE p.deleted_at_utc IS NOT NULL AND s.deleted_at_utc IS NULL
         ORDER BY p.deleted_at_utc DESC`,
      )
      .all();

    return { trashedSamples, trashedPhotos };
  }

  /**
   * Stage 1 Soft-Delete: marks sample + linked photos deleted while keeping disk files for Restore.
   */
  moveSampleToTrash(sampleUuid) {
    const now = nowUtcIso();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          'UPDATE leaf_samples SET deleted_at_utc = ?, updated_at_utc = ? WHERE sample_uuid = ?',
        )
        .run(now, now, sampleUuid);
      this.db
        .prepare(
          'UPDATE leaf_photos SET deleted_at_utc = ? WHERE sample_uuid = ? AND deleted_at_utc IS NULL',
        )
        .run(now, sampleUuid);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return { sampleUuid, deletedAtUtc: now };
  }

  restoreSample(sampleUuid) {
    const now = nowUtcIso();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          'UPDATE leaf_samples SET deleted_at_utc = NULL, updated_at_utc = ? WHERE sample_uuid = ?',
        )
        .run(now, sampleUuid);
      this.db
        .prepare('UPDATE leaf_photos SET deleted_at_utc = NULL WHERE sample_uuid = ?')
        .run(sampleUuid);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    this.sampleService.recalculateSampleStatus(sampleUuid);
    return this.sampleService.getSampleByUuid(sampleUuid);
  }

  /**
   * Stage 1 Soft-Delete for a single photo; promotes newest remaining non-deleted photo on same side.
   */
  movePhotoToTrash(photoUuid) {
    const photo = this.photoService.getPhotoByUuid(photoUuid);
    if (!photo) return null;
    const now = nowUtcIso();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          'UPDATE leaf_photos SET deleted_at_utc = ?, is_primary = 0 WHERE photo_uuid = ?',
        )
        .run(now, photoUuid);

      const fallback = this.db
        .prepare(
          `SELECT photo_uuid FROM leaf_photos
           WHERE sample_uuid = ? AND leaf_side = ? AND deleted_at_utc IS NULL
           ORDER BY captured_at_utc DESC LIMIT 1`,
        )
        .get(photo.sample_uuid, photo.leaf_side);

      if (fallback) {
        this.db
          .prepare('UPDATE leaf_photos SET is_primary = 1 WHERE photo_uuid = ?')
          .run(fallback.photo_uuid);
      }

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    this.sampleService.recalculateSampleStatus(photo.sample_uuid);
    return { photoUuid, deletedAtUtc: now };
  }

  restorePhoto(photoUuid) {
    const photo = this.photoService.getPhotoByUuid(photoUuid);
    if (!photo) return null;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existingPrimary = this.db
        .prepare(
          `SELECT photo_uuid FROM leaf_photos
           WHERE sample_uuid = ? AND leaf_side = ? AND is_primary = 1 AND deleted_at_utc IS NULL
           LIMIT 1`,
        )
        .get(photo.sample_uuid, photo.leaf_side);

      const nextPrimary = existingPrimary ? 0 : 1;
      this.db
        .prepare(
          'UPDATE leaf_photos SET deleted_at_utc = NULL, is_primary = ? WHERE photo_uuid = ?',
        )
        .run(nextPrimary, photoUuid);

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    this.sampleService.recalculateSampleStatus(photo.sample_uuid);
    return this.photoService.getPhotoByUuid(photoUuid);
  }

  /**
   * Stage 2 Permanent Deletion: removes photo files on disk and cascades DB row.
   */
  permanentlyDeleteSample(sampleUuid) {
    const photos = this.db
      .prepare('SELECT * FROM leaf_photos WHERE sample_uuid = ?')
      .all(sampleUuid);

    for (const p of photos) {
      const diskPath = this.photoService.resolvePhotoFilePath(p);
      if (diskPath && fs.existsSync(diskPath)) {
        fs.unlinkSync(diskPath);
      }
    }

    try {
      const sampleDir = resolveSafeChildPath(this.paths.photosDir, sampleUuid);
      if (fs.existsSync(sampleDir)) {
        fs.rmSync(sampleDir, { recursive: true, force: true });
      }
    } catch {
      // Ignore if directory didn't exist
    }

    this.db.prepare('DELETE FROM leaf_samples WHERE sample_uuid = ?').run(sampleUuid);
    return { deletedSampleUuid: sampleUuid };
  }

  permanentlyDeletePhoto(photoUuid) {
    const photo = this.photoService.getPhotoByUuid(photoUuid);
    if (!photo) return null;

    const diskPath = this.photoService.resolvePhotoFilePath(photo);
    if (diskPath && fs.existsSync(diskPath)) {
      fs.unlinkSync(diskPath);
    }

    this.db.prepare('DELETE FROM leaf_photos WHERE photo_uuid = ?').run(photoUuid);
    this.sampleService.recalculateSampleStatus(photo.sample_uuid);
    return { deletedPhotoUuid: photoUuid };
  }

  /**
   * Full local project data reset guarded by explicit confirmation phrase `DELETE ALL DATA`.
   */
  resetAllProjectData(confirmationText) {
    if (confirmationText !== 'DELETE ALL DATA') {
      throw new Error('Confirmation text must match exactly "DELETE ALL DATA".');
    }

    this.db.exec(`
      DELETE FROM import_conflicts;
      DELETE FROM leaf_photos;
      DELETE FROM leaf_samples;
      DELETE FROM import_history;
    `);

    for (const dir of [this.paths.photosDir, this.paths.exportsDir, this.paths.importsDir]) {
      if (fs.existsSync(dir)) {
        for (const entry of fs.readdirSync(dir)) {
          fs.rmSync(`${dir}/${entry}`, { recursive: true, force: true });
        }
      }
    }

    return { reset: true };
  }
}
