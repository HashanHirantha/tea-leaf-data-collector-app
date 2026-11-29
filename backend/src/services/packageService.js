import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import archiver from 'archiver';
import { APP_CONSTANTS } from '../config/constants.js';
import { sha256Bytes, sha256File } from '../utils/checksum.js';
import { buildPhotosCsvString, buildSamplesCsvString } from '../utils/csvBuilder.js';
import {
  generateConflictId,
  generateImportId,
  getDeviceShortId,
  nowUtcIso,
} from '../utils/idGenerator.js';
import { parseImageMetadata } from '../utils/imageDimensions.js';
import {
  resolveSafeChildPath,
  validateSafeRelativePath,
} from '../utils/pathSafety.js';

function formatZipTimestamp(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}_${hh}${mm}${ss}`;
}

function redactSampleGps(sample) {
  return {
    ...sample,
    sample_latitude: null,
    sample_longitude: null,
    sample_gps_accuracy_m: null,
    sample_gps_captured_at_utc: null,
    sample_gps_status: 'redacted',
  };
}

function redactPhotoGps(photo) {
  return {
    ...photo,
    latitude: null,
    longitude: null,
    gps_accuracy_m: null,
    gps_captured_at_utc: null,
    gps_status: 'redacted',
  };
}

function pickNonEmpty(primary, fallback) {
  if (primary != null && String(primary).trim().length > 0) return primary;
  if (fallback != null && String(fallback).trim().length > 0) return fallback;
  return primary ?? null;
}

function differsNonEmpty(a, b) {
  const ca = String(a ?? '').trim();
  const cb = String(b ?? '').trim();
  return ca.length > 0 && cb.length > 0 && ca !== cb;
}

function detectSampleConflicts(localSample, incomingSample) {
  const fields = [];
  if (
    localSample.field_label !== 'not_sure' &&
    incomingSample.field_label !== 'not_sure' &&
    localSample.field_label !== incomingSample.field_label
  ) {
    fields.push('field_label');
  }
  if (differsNonEmpty(localSample.estate_name, incomingSample.estate_name)) {
    fields.push('estate_name');
  }
  if (differsNonEmpty(localSample.bush_plot_code, incomingSample.bush_plot_code)) {
    fields.push('bush_plot_code');
  }
  return fields;
}

export class PackageService {
  /**
   * @param {import('node:sqlite').DatabaseSync} db
   * @param {{ photosDir: string, exportsDir: string }} paths
   * @param {import('./sampleService.js').SampleService} sampleService
   * @param {import('./photoService.js').PhotoService} photoService
   * @param {import('./settingsService.js').SettingsService} settingsService
   */
  constructor(db, paths, sampleService, photoService, settingsService) {
    this.db = db;
    this.paths = paths;
    this.sampleService = sampleService;
    this.photoService = photoService;
    this.settingsService = settingsService;
  }

  /**
   * Inspects a ZIP package manifest and entry inventory without mutating SQLite.
   * @param {Buffer} zipBuffer
   * @param {string} fileName
   */
  inspectZipBuffer(zipBuffer, fileName) {
    const zip = new AdmZip(zipBuffer);
    const entries = zip.getEntries();
    let manifestEntry = null;
    let hasChecksums = false;
    let hasSamplesJson = false;
    let hasPhotosJson = false;

    for (const entry of entries) {
      if (entry.isDirectory) continue;
      const rel = validateSafeRelativePath(entry.entryName);
      if (rel === 'manifest.json') manifestEntry = entry;
      if (rel === 'checksums.sha256') hasChecksums = true;
      if (rel === 'samples.json') hasSamplesJson = true;
      if (rel === 'photos.json') hasPhotosJson = true;
    }

    if (!manifestEntry) {
      throw new Error('Invalid package: manifest.json is missing from the ZIP archive.');
    }

    const manifest = JSON.parse(manifestEntry.getData().toString('utf8'));
    const currentProjectCode = this.settingsService.getAll().projectCode;

    return {
      fileName,
      packageSha256: sha256Bytes(zipBuffer),
      sizeBytes: zipBuffer.length,
      manifest,
      hasChecksums,
      hasSamplesJson,
      hasPhotosJson,
      projectMatches: manifest.project_code === currentProjectCode,
      currentProjectCode,
    };
  }

  /**
   * Verifies path safety + every SHA-256 checksum inside `checksums.sha256`,
   * merges samples non-destructively by `sample_uuid`, flags `ImportConflict`s,
   * and deduplicates photos by `photo_uuid` / `(sample_uuid, sha256)`.
   * @param {Buffer} zipBuffer
   * @param {string} fileName
   */
  importZipBuffer(zipBuffer, fileName) {
    const packageSha = sha256Bytes(zipBuffer);
    const zip = new AdmZip(zipBuffer);
    const entryMap = new Map();

    for (const entry of zip.getEntries()) {
      if (entry.isDirectory) continue;
      const relPath = validateSafeRelativePath(entry.entryName);
      entryMap.set(relPath, entry);
    }

    const manifestEntry = entryMap.get('manifest.json');
    const samplesEntry = entryMap.get('samples.json');
    const photosEntry = entryMap.get('photos.json');
    const checksumsEntry = entryMap.get('checksums.sha256');

    if (!manifestEntry || !samplesEntry || !photosEntry || !checksumsEntry) {
      throw new Error(
        'Package is missing required metadata files (manifest.json, samples.json, photos.json, or checksums.sha256).',
      );
    }

    // 1. Verify every SHA-256 entry in checksums.sha256
    const checksumText = checksumsEntry.getData().toString('utf8');
    const lines = checksumText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    for (const line of lines) {
      const spaceIdx = line.indexOf('  ');
      if (spaceIdx <= 0) {
        throw new Error(`Malformed checksum entry: ${line}`);
      }
      const expectedHash = line.slice(0, spaceIdx).trim().toLowerCase();
      const relPath = validateSafeRelativePath(line.slice(spaceIdx + 2).trim());
      const archiveFile = entryMap.get(relPath);
      if (!archiveFile) {
        throw new Error(`Missing file listed in checksums: ${relPath}`);
      }
      const actualHash = sha256Bytes(archiveFile.getData()).toLowerCase();
      if (actualHash !== expectedHash) {
        throw new Error(
          `Checksum verification failed for ${relPath} (package may be corrupted).`,
        );
      }
    }

    const manifest = JSON.parse(manifestEntry.getData().toString('utf8'));
    const currentProjectCode = this.settingsService.getAll().projectCode;
    if (manifest.project_code !== currentProjectCode) {
      throw new Error(
        `Project mismatch: package belongs to "${manifest.project_code}", but this workbench is set to "${currentProjectCode}".`,
      );
    }

    const samplesRaw = JSON.parse(samplesEntry.getData().toString('utf8'));
    const photosRaw = JSON.parse(photosEntry.getData().toString('utf8'));

    const importId = generateImportId();
    let samplesCreated = 0;
    let samplesMerged = 0;
    let photosImported = 0;
    let photosSkippedDuplicate = 0;
    const conflicts = [];

    // 2. Merge samples by sample_uuid
    for (const incoming of samplesRaw) {
      const existing = this.sampleService.getSampleByUuid(incoming.sample_uuid, {
        includeDeleted: true,
      });

      if (!existing) {
        this.sampleService.createSample({
          ...incoming,
          is_imported: 1,
          source_sample_uuid: incoming.source_sample_uuid || incoming.sample_uuid,
        });
        samplesCreated++;
      } else {
        samplesMerged++;
        const conflictingFields = detectSampleConflicts(existing, incoming);
        if (conflictingFields.length > 0) {
          const conflictId = generateConflictId();
          const conflictRow = {
            conflict_id: conflictId,
            import_id: importId,
            sample_uuid: existing.sample_uuid,
            sample_code: existing.sample_code,
            conflicting_fields_json: JSON.stringify(conflictingFields),
            local_snapshot_json: JSON.stringify(existing),
            incoming_snapshot_json: JSON.stringify(incoming),
            status: 'open',
            resolution_note: null,
            created_at_utc: nowUtcIso(),
            resolved_at_utc: null,
          };
          this.db
            .prepare(
              `INSERT INTO import_conflicts (
                conflict_id, import_id, sample_uuid, sample_code,
                conflicting_fields_json, local_snapshot_json, incoming_snapshot_json,
                status, resolution_note, created_at_utc, resolved_at_utc
              ) VALUES (
                @conflict_id, @import_id, @sample_uuid, @sample_code,
                @conflicting_fields_json, @local_snapshot_json, @incoming_snapshot_json,
                @status, @resolution_note, @created_at_utc, @resolved_at_utc
              )`,
            )
            .run(conflictRow);
          conflicts.push({
            ...conflictRow,
            conflictingFields,
            localSample: existing,
            incomingSample: incoming,
          });
        }

        // Non-destructive fill only; never overwrite expert labels or conflicting non-not_sure field labels
        this.sampleService.updateSample(existing.sample_uuid, {
          estate_name: pickNonEmpty(existing.estate_name, incoming.estate_name),
          region: pickNonEmpty(existing.region, incoming.region),
          district: pickNonEmpty(existing.district, incoming.district),
          bush_plot_code: pickNonEmpty(existing.bush_plot_code, incoming.bush_plot_code),
          collector_code: pickNonEmpty(existing.collector_code, incoming.collector_code),
          field_label:
            existing.field_label === 'not_sure' &&
            incoming.field_label &&
            incoming.field_label !== 'not_sure'
              ? incoming.field_label
              : existing.field_label,
          symptom_notes: pickNonEmpty(existing.symptom_notes, incoming.symptom_notes),
          other_notes: pickNonEmpty(existing.other_notes, incoming.other_notes),
          expert_label: existing.expert_label ?? incoming.expert_label ?? null,
          label_status:
            existing.label_status === 'pending' &&
            incoming.label_status &&
            incoming.label_status !== 'pending'
              ? incoming.label_status
              : existing.label_status,
          expert_reviewer_code:
            existing.expert_reviewer_code ?? incoming.expert_reviewer_code ?? null,
          expert_reviewed_at_utc:
            existing.expert_reviewed_at_utc ?? incoming.expert_reviewed_at_utc ?? null,
        });
      }
    }

    // 3. Merge photos by photo_uuid or (sample_uuid, sha256)
    for (const incomingPhoto of photosRaw) {
      const isDup = this.photoService.isPhotoDuplicate({
        photoUuid: incomingPhoto.photo_uuid,
        sampleUuid: incomingPhoto.sample_uuid,
        sha256: incomingPhoto.sha256,
      });

      if (isDup) {
        photosSkippedDuplicate++;
        continue;
      }

      const candidates = [];
      if (incomingPhoto.zip_path) {
        candidates.push(validateSafeRelativePath(incomingPhoto.zip_path));
      }
      candidates.push(
        `photos/${incomingPhoto.sample_uuid}/${incomingPhoto.photo_uuid}_${incomingPhoto.leaf_side}.jpg`,
        `photos/${incomingPhoto.sample_uuid}/${incomingPhoto.photo_uuid}_${incomingPhoto.leaf_side}.png`,
      );

      let photoEntry = null;
      for (const candidate of candidates) {
        if (entryMap.has(candidate)) {
          photoEntry = entryMap.get(candidate);
          break;
        }
      }
      if (!photoEntry) continue;

      const photoBytes = photoEntry.getData();
      const actualSha = sha256Bytes(photoBytes).toLowerCase();
      if (actualSha !== String(incomingPhoto.sha256).toLowerCase()) {
        throw new Error(`Photo checksum mismatch for ${incomingPhoto.photo_uuid}.`);
      }

      const meta = parseImageMetadata(photoBytes);
      const extRaw = path.extname(photoEntry.entryName).toLowerCase();
      const ext = extRaw || meta.ext || '.jpg';
      const storedName = `${incomingPhoto.photo_uuid}_${incomingPhoto.leaf_side}${ext}`;
      const sampleDir = resolveSafeChildPath(this.paths.photosDir, incomingPhoto.sample_uuid);
      fs.mkdirSync(sampleDir, { recursive: true });
      const diskPath = resolveSafeChildPath(
        this.paths.photosDir,
        `${incomingPhoto.sample_uuid}/${storedName}`,
      );
      fs.writeFileSync(diskPath, photoBytes);

      const existingPrimary = this.db
        .prepare(
          `SELECT photo_uuid FROM leaf_photos
           WHERE sample_uuid = ? AND leaf_side = ? AND is_primary = 1 AND deleted_at_utc IS NULL
           LIMIT 1`,
        )
        .get(incomingPhoto.sample_uuid, incomingPhoto.leaf_side);

      const cleanRow = {
        photo_uuid: incomingPhoto.photo_uuid,
        sample_uuid: incomingPhoto.sample_uuid,
        leaf_side: incomingPhoto.leaf_side,
        file_path: `photos/${incomingPhoto.sample_uuid}/${storedName}`,
        original_file_name: incomingPhoto.original_file_name || storedName,
        sha256: incomingPhoto.sha256,
        width_px: incomingPhoto.width_px ?? meta.widthPx,
        height_px: incomingPhoto.height_px ?? meta.heightPx,
        file_size_bytes: incomingPhoto.file_size_bytes ?? photoBytes.length,
        captured_at_utc: incomingPhoto.captured_at_utc || nowUtcIso(),
        device_id: incomingPhoto.device_id || manifest.export_device_id || 'unknown',
        device_platform: incomingPhoto.device_platform ?? null,
        device_manufacturer: incomingPhoto.device_manufacturer ?? null,
        device_model: incomingPhoto.device_model ?? null,
        os_version: incomingPhoto.os_version ?? null,
        app_version: incomingPhoto.app_version ?? null,
        latitude: incomingPhoto.latitude ?? null,
        longitude: incomingPhoto.longitude ?? null,
        gps_accuracy_m: incomingPhoto.gps_accuracy_m ?? null,
        gps_captured_at_utc: incomingPhoto.gps_captured_at_utc ?? null,
        gps_status: incomingPhoto.gps_status || 'not_requested',
        is_primary: existingPrimary && incomingPhoto.is_primary === 1 ? 0 : (incomingPhoto.is_primary ?? 1),
        photo_review_status: incomingPhoto.photo_review_status || 'accepted',
        deleted_at_utc: incomingPhoto.deleted_at_utc ?? null,
        created_at_utc: incomingPhoto.created_at_utc || nowUtcIso(),
      };

      this.photoService.insertPhotoRow(cleanRow);
      photosImported++;
    }

    // 4. Recalculate completeness for all touched samples
    for (const s of samplesRaw) {
      this.sampleService.recalculateSampleStatus(s.sample_uuid);
    }

    const summary = `Created ${samplesCreated}, merged ${samplesMerged} samples; imported ${photosImported}, skipped ${photosSkippedDuplicate} duplicate photos; ${conflicts.length} conflicts.`;

    this.db
      .prepare(
        `INSERT INTO import_history (
          import_id, source_device_id, imported_at_utc, package_name, package_checksum, result_summary
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        importId,
        manifest.export_device_id || null,
        nowUtcIso(),
        fileName,
        packageSha,
        summary,
      );

    return {
      importId,
      samplesCreated,
      samplesMerged,
      photosImported,
      photosSkippedDuplicate,
      conflicts,
      packageChecksum: packageSha,
      summary,
    };
  }

  listImportHistory() {
    return this.db
      .prepare('SELECT * FROM import_history ORDER BY imported_at_utc DESC')
      .all();
  }

  listOpenConflicts() {
    const rows = this.db
      .prepare(
        `SELECT * FROM import_conflicts WHERE status = 'open' ORDER BY created_at_utc DESC`,
      )
      .all();
    return rows.map((r) => ({
      ...r,
      conflictingFields: JSON.parse(r.conflicting_fields_json),
      localSample: JSON.parse(r.local_snapshot_json),
      incomingSample: JSON.parse(r.incoming_snapshot_json),
    }));
  }

  resolveConflict(conflictId, { choice = 'keep_local', overrides = {}, note = '' } = {}) {
    const conflict = this.db
      .prepare('SELECT * FROM import_conflicts WHERE conflict_id = ?')
      .get(conflictId);
    if (!conflict) return null;

    const incoming = JSON.parse(conflict.incoming_snapshot_json);

    if (choice === 'use_incoming') {
      this.sampleService.updateSample(conflict.sample_uuid, {
        field_label: incoming.field_label,
        estate_name: incoming.estate_name,
        region: incoming.region,
        district: incoming.district,
        bush_plot_code: incoming.bush_plot_code,
      });
    } else if (choice === 'custom') {
      this.sampleService.updateSample(conflict.sample_uuid, overrides);
    }

    this.db
      .prepare(
        `UPDATE import_conflicts
         SET status = 'resolved', resolution_note = ?, resolved_at_utc = ?
         WHERE conflict_id = ?`,
      )
      .run(note || choice, nowUtcIso(), conflictId);

    return { conflictId, status: 'resolved', choice };
  }

  _selectSamplesForExport({ sampleUuids = null, scope = 'all' } = {}) {
    let samples = this.sampleService.listSamples().map((s) => {
      const { upperPhoto, lowerPhoto, photoCount, ...raw } = s;
      return raw;
    });

    if (Array.isArray(sampleUuids) && sampleUuids.length > 0) {
      const wanted = new Set(sampleUuids);
      samples = samples.filter((s) => wanted.has(s.sample_uuid));
    } else if (scope === 'verified_only') {
      samples = samples.filter((s) => s.sample_status === 'verified');
    } else if (scope === 'ready_or_verified') {
      samples = samples.filter(
        (s) => s.sample_status === 'ready_for_review' || s.sample_status === 'verified',
      );
    }
    return samples;
  }

  /**
   * Generates standalone CSV (`samples` or `photos`).
   */
  exportCsv({ type = 'samples', sampleUuids = null, scope = 'all', omitGps = false } = {}) {
    const samples = this._selectSamplesForExport({ sampleUuids, scope });
    const sanitizedSamples = omitGps ? samples.map(redactSampleGps) : samples;

    let photos = [];
    if (samples.length > 0) {
      const placeholders = samples.map(() => '?').join(',');
      const primaryClause = type === 'samples' ? 'AND is_primary = 1' : '';
      photos = this.db
        .prepare(
          `SELECT * FROM leaf_photos
           WHERE sample_uuid IN (${placeholders}) AND deleted_at_utc IS NULL ${primaryClause}
           ORDER BY captured_at_utc ASC`,
        )
        .all(...samples.map((s) => s.sample_uuid));
    }

    const sanitizedPhotos = omitGps ? photos.map(redactPhotoGps) : photos;
    const csvString =
      type === 'photos'
        ? buildPhotosCsvString({ photos: sanitizedPhotos })
        : buildSamplesCsvString({
            samples: sanitizedSamples,
            photos: sanitizedPhotos,
          });

    const ts = formatZipTimestamp();
    const fileName =
      type === 'photos' ? `teafield_photos_${ts}.csv` : `teafield_samples_${ts}.csv`;
    const filePath = path.join(this.paths.exportsDir, fileName);
    const buffer = Buffer.from(csvString, 'utf8');
    fs.writeFileSync(filePath, buffer);

    return {
      fileName,
      filePath,
      buffer,
      sampleCount: sanitizedSamples.length,
      photoCount: sanitizedPhotos.length,
      sha256: sha256Bytes(buffer),
    };
  }

  /**
   * Builds full archival Research ZIP compatible 1:1 with mobile Flutter app.
   * @returns {Promise<{ fileName: string, filePath: string, sampleCount: number, photoCount: number, sha256: string, sizeBytes: number }>}
   */
  async exportResearchZip({
    sampleUuids = null,
    scope = 'all',
    omitGps = false,
    includeRetakeHistory = true,
  } = {}) {
    const settings = this.settingsService.getAll();
    const samples = this._selectSamplesForExport({ sampleUuids, scope });
    const sanitizedSamples = omitGps ? samples.map(redactSampleGps) : samples;

    let allPhotos = [];
    if (samples.length > 0) {
      const placeholders = samples.map(() => '?').join(',');
      const primaryClause = includeRetakeHistory ? '' : 'AND is_primary = 1';
      allPhotos = this.db
        .prepare(
          `SELECT * FROM leaf_photos
           WHERE sample_uuid IN (${placeholders}) AND deleted_at_utc IS NULL ${primaryClause}
           ORDER BY captured_at_utc ASC`,
        )
        .all(...samples.map((s) => s.sample_uuid));
    }

    const shortDev = getDeviceShortId(settings.webDeviceId);
    const ts = formatZipTimestamp();
    const fileName = `teafield_export_${shortDev}_${ts}.zip`;
    const zipPath = path.join(this.paths.exportsDir, fileName);

    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 6 } });

    const finished = new Promise((resolve, reject) => {
      output.on('close', resolve);
      archive.on('error', reject);
    });
    archive.pipe(output);

    const zipRelPaths = {};
    const includedPhotos = [];
    const checksumLines = [];

    for (const photo of allPhotos) {
      const diskPath = this.photoService.resolvePhotoFilePath(photo);
      if (!diskPath || !fs.existsSync(diskPath)) continue;

      const ext = path.extname(diskPath).toLowerCase() || '.jpg';
      const rel = `photos/${photo.sample_uuid}/${photo.photo_uuid}_${photo.leaf_side}${ext}`;
      archive.file(diskPath, { name: rel });

      const fileSha = sha256File(diskPath);
      checksumLines.push(`${fileSha}  ${rel}`);
      zipRelPaths[photo.photo_uuid] = rel;
      includedPhotos.push(omitGps ? redactPhotoGps(photo) : photo);
    }

    const samplesJsonBytes = Buffer.from(
      JSON.stringify(sanitizedSamples, null, 2),
      'utf8',
    );
    const photosJsonList = includedPhotos.map((p) => ({
      ...p,
      zip_path: zipRelPaths[p.photo_uuid],
    }));
    const photosJsonBytes = Buffer.from(
      JSON.stringify(photosJsonList, null, 2),
      'utf8',
    );
    const samplesCsvBytes = Buffer.from(
      buildSamplesCsvString({
        samples: sanitizedSamples,
        photos: includedPhotos,
        zipRelativePaths: zipRelPaths,
      }),
      'utf8',
    );
    const photosCsvBytes = Buffer.from(
      buildPhotosCsvString({
        photos: includedPhotos,
        zipRelativePaths: zipRelPaths,
      }),
      'utf8',
    );
    const manifestBytes = Buffer.from(
      JSON.stringify(
        {
          schema_version: APP_CONSTANTS.qrSchemaVersion,
          project_code: settings.projectCode,
          export_device_id: settings.webDeviceId,
          export_time_utc: nowUtcIso(),
          sample_count: sanitizedSamples.length,
          photo_count: includedPhotos.length,
          app_version: APP_CONSTANTS.appVersion,
        },
        null,
        2,
      ),
      'utf8',
    );

    const metaEntries = [
      ['manifest.json', manifestBytes],
      ['samples.json', samplesJsonBytes],
      ['photos.json', photosJsonBytes],
      ['samples.csv', samplesCsvBytes],
      ['photos.csv', photosCsvBytes],
    ];

    for (const [name, buf] of metaEntries) {
      archive.append(buf, { name });
      checksumLines.push(`${sha256Bytes(buf)}  ${name}`);
    }

    const checksumBytes = Buffer.from(`${checksumLines.join('\n')}\n`, 'utf8');
    archive.append(checksumBytes, { name: 'checksums.sha256' });

    await archive.finalize();
    await finished;

    const stats = fs.statSync(zipPath);
    return {
      fileName,
      filePath: zipPath,
      sampleCount: sanitizedSamples.length,
      photoCount: includedPhotos.length,
      sha256: sha256File(zipPath),
      sizeBytes: stats.size,
    };
  }
}
