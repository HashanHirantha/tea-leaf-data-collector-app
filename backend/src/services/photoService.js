import fs from 'node:fs';
import path from 'node:path';
import { APP_CONSTANTS } from '../config/constants.js';
import { sha256Bytes } from '../utils/checksum.js';
import { generatePhotoUuid, nowUtcIso } from '../utils/idGenerator.js';
import { parseImageMetadata } from '../utils/imageDimensions.js';
import { resolveSafeChildPath } from '../utils/pathSafety.js';

export class PhotoService {
  /**
   * @param {import('node:sqlite').DatabaseSync} db
   * @param {string} photosDir
   * @param {import('./sampleService.js').SampleService} sampleService
   * @param {import('./settingsService.js').SettingsService} settingsService
   */
  constructor(db, photosDir, sampleService, settingsService) {
    this.db = db;
    this.photosDir = photosDir;
    this.sampleService = sampleService;
    this.settingsService = settingsService;
  }

  getPhotoByUuid(photoUuid) {
    return (
      this.db
        .prepare('SELECT * FROM leaf_photos WHERE photo_uuid = ? LIMIT 1')
        .get(photoUuid) || null
    );
  }

  /**
   * Resolves physical image path on disk safely for a given photo record.
   */
  resolvePhotoFilePath(photo) {
    if (!photo) return null;
    const fileName = path.basename(photo.file_path);
    const candidate = resolveSafeChildPath(
      this.photosDir,
      `${photo.sample_uuid}/${fileName}`,
    );
    if (fs.existsSync(candidate)) return candidate;
    if (photo.file_path && fs.existsSync(photo.file_path)) {
      return photo.file_path;
    }
    return null;
  }

  /**
   * Saves raw unmodified photo bytes to `storage/photos/<sample_uuid>/<photo_uuid>_<side>.<ext>`,
   * preserves retake audit trail (`is_primary = 0` on previous primaries), and recalculates sample_status.
   */
  saveUploadedPhoto({
    sampleUuid,
    leafSide,
    buffer,
    originalFileName,
    metadata = {},
  }) {
    if (leafSide !== 'upper' && leafSide !== 'lower') {
      throw new Error(`Invalid leaf_side "${leafSide}". Expected "upper" or "lower".`);
    }

    const sample = this.sampleService.getSampleByUuid(sampleUuid);
    if (!sample) {
      throw new Error(`Sample ${sampleUuid} not found or is in Trash.`);
    }

    const settings = this.settingsService.getAll();
    const photoUuid = metadata.photo_uuid || generatePhotoUuid();
    const now = nowUtcIso();
    const parsed = parseImageMetadata(buffer);
    const rawExt = path.extname(originalFileName || '').toLowerCase();
    const ext = ['.jpg', '.jpeg', '.png', '.webp'].includes(rawExt)
      ? rawExt
      : parsed.ext;

    const sampleDir = resolveSafeChildPath(this.photosDir, sampleUuid);
    fs.mkdirSync(sampleDir, { recursive: true });

    const storedFileName = `${photoUuid}_${leafSide}${ext}`;
    const diskPath = resolveSafeChildPath(
      this.photosDir,
      `${sampleUuid}/${storedFileName}`,
    );
    fs.writeFileSync(diskPath, buffer);

    const hash = sha256Bytes(buffer);
    const lat =
      metadata.latitude != null && metadata.latitude !== ''
        ? Number(metadata.latitude)
        : null;
    const lon =
      metadata.longitude != null && metadata.longitude !== ''
        ? Number(metadata.longitude)
        : null;
    const acc =
      metadata.gps_accuracy_m != null && metadata.gps_accuracy_m !== ''
        ? Number(metadata.gps_accuracy_m)
        : null;
    const validGps =
      lat !== null &&
      lon !== null &&
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      !(lat === 0 && lon === 0);

    const record = {
      photo_uuid: photoUuid,
      sample_uuid: sampleUuid,
      leaf_side: leafSide,
      file_path: `photos/${sampleUuid}/${storedFileName}`,
      original_file_name: originalFileName || storedFileName,
      sha256: hash,
      width_px: parsed.widthPx,
      height_px: parsed.heightPx,
      file_size_bytes: buffer.length,
      captured_at_utc: metadata.captured_at_utc || now,
      device_id: metadata.device_id || settings.webDeviceId,
      device_platform: metadata.device_platform || 'web',
      device_manufacturer: metadata.device_manufacturer || 'Browser',
      device_model: metadata.device_model || 'Web Capture Workbench',
      os_version: metadata.os_version || process.platform,
      app_version: metadata.app_version || APP_CONSTANTS.appVersion,
      latitude: validGps ? lat : null,
      longitude: validGps ? lon : null,
      gps_accuracy_m: validGps && Number.isFinite(acc) ? acc : null,
      gps_captured_at_utc: validGps ? now : null,
      gps_status:
        metadata.gps_status || (validGps ? 'captured' : 'not_requested'),
      is_primary: 1,
      photo_review_status: 'accepted',
      deleted_at_utc: null,
      created_at_utc: now,
    };

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `UPDATE leaf_photos
           SET is_primary = 0
           WHERE sample_uuid = ? AND leaf_side = ? AND is_primary = 1 AND deleted_at_utc IS NULL`,
        )
        .run(sampleUuid, leafSide);

      this.insertPhotoRow(record);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    this.sampleService.recalculateSampleStatus(sampleUuid);
    return this.getPhotoByUuid(photoUuid);
  }

  insertPhotoRow(record) {
    this.db
      .prepare(
        `INSERT INTO leaf_photos (
          photo_uuid, sample_uuid, leaf_side, file_path, original_file_name,
          sha256, width_px, height_px, file_size_bytes, captured_at_utc,
          device_id, device_platform, device_manufacturer, device_model,
          os_version, app_version, latitude, longitude, gps_accuracy_m,
          gps_captured_at_utc, gps_status, is_primary, photo_review_status,
          deleted_at_utc, created_at_utc
        ) VALUES (
          @photo_uuid, @sample_uuid, @leaf_side, @file_path, @original_file_name,
          @sha256, @width_px, @height_px, @file_size_bytes, @captured_at_utc,
          @device_id, @device_platform, @device_manufacturer, @device_model,
          @os_version, @app_version, @latitude, @longitude, @gps_accuracy_m,
          @gps_captured_at_utc, @gps_status, @is_primary, @photo_review_status,
          @deleted_at_utc, @created_at_utc
        )`,
      )
      .run(record);
  }

  /**
   * Promotes an older retake photo back to primary without deleting current photos.
   */
  setPrimaryPhoto(photoUuid) {
    const target = this.getPhotoByUuid(photoUuid);
    if (!target || target.deleted_at_utc != null) return null;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `UPDATE leaf_photos
           SET is_primary = 0
           WHERE sample_uuid = ? AND leaf_side = ? AND deleted_at_utc IS NULL`,
        )
        .run(target.sample_uuid, target.leaf_side);

      this.db
        .prepare('UPDATE leaf_photos SET is_primary = 1 WHERE photo_uuid = ?')
        .run(photoUuid);

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    this.sampleService.recalculateSampleStatus(target.sample_uuid);
    return this.getPhotoByUuid(photoUuid);
  }

  isPhotoDuplicate({ photoUuid, sampleUuid, sha256 }) {
    const row = this.db
      .prepare(
        `SELECT 1 FROM leaf_photos
         WHERE photo_uuid = ?
            OR (sample_uuid = ? AND sha256 = ? AND deleted_at_utc IS NULL)
         LIMIT 1`,
      )
      .get(photoUuid, sampleUuid, sha256);
    return Boolean(row);
  }
}
