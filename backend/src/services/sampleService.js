import {
  APP_CONSTANTS,
  DISEASE_CLASSES,
  DISEASE_CLASS_KEYS,
} from '../config/constants.js';
import {
  generateSampleCode,
  generateSampleUuid,
  nowUtcIso,
} from '../utils/idGenerator.js';

export class SampleService {
  /**
   * @param {import('node:sqlite').DatabaseSync} db
   * @param {import('./settingsService.js').SettingsService} settingsService
   */
  constructor(db, settingsService) {
    this.db = db;
    this.settingsService = settingsService;
  }

  /**
   * Lists active samples matching optional search and attribute filters,
   * enriched with their active primary upper & lower photo metadata.
   */
  listSamples(filters = {}) {
    const where = ['s.deleted_at_utc IS NULL'];
    const params = [];

    if (filters.projectCode) {
      where.push('s.project_code = ?');
      params.push(filters.projectCode);
    }

    if (filters.query && filters.query.trim()) {
      const q = `%${filters.query.trim()}%`;
      where.push(
        '(s.sample_code LIKE ? OR s.estate_name LIKE ? OR s.bush_plot_code LIKE ? OR s.field_label LIKE ? OR s.expert_label LIKE ? OR s.collector_code LIKE ? OR s.symptom_notes LIKE ?)',
      );
      params.push(q, q, q, q, q, q, q);
    }

    if (filters.status && filters.status !== 'all') {
      where.push('s.sample_status = ?');
      params.push(filters.status);
    }

    if (filters.labelStatus && filters.labelStatus !== 'all') {
      where.push('s.label_status = ?');
      params.push(filters.labelStatus);
    }

    if (filters.estate && filters.estate !== 'all') {
      where.push('s.estate_name = ?');
      params.push(filters.estate);
    }

    if (filters.region && filters.region !== 'all') {
      where.push('s.region = ?');
      params.push(filters.region);
    }

    if (filters.fieldLabel && filters.fieldLabel !== 'all') {
      where.push('s.field_label = ?');
      params.push(filters.fieldLabel);
    }

    if (filters.expertLabel && filters.expertLabel !== 'all') {
      where.push('s.expert_label = ?');
      params.push(filters.expertLabel);
    }

    if (filters.missingSide === 'upper' || filters.missingSide === 'lower') {
      where.push(`
        NOT EXISTS (
          SELECT 1 FROM leaf_photos p
          WHERE p.sample_uuid = s.sample_uuid
            AND p.leaf_side = ?
            AND p.is_primary = 1
            AND p.deleted_at_utc IS NULL
        )
      `);
      params.push(filters.missingSide);
    } else if (filters.missingSide === 'any') {
      where.push(`
        (
          NOT EXISTS (
            SELECT 1 FROM leaf_photos p
            WHERE p.sample_uuid = s.sample_uuid
              AND p.leaf_side = 'upper'
              AND p.is_primary = 1
              AND p.deleted_at_utc IS NULL
          )
          OR NOT EXISTS (
            SELECT 1 FROM leaf_photos p
            WHERE p.sample_uuid = s.sample_uuid
              AND p.leaf_side = 'lower'
              AND p.is_primary = 1
              AND p.deleted_at_utc IS NULL
          )
        )
      `);
    }

    const rows = this.db
      .prepare(
        `SELECT s.*
         FROM leaf_samples s
         WHERE ${where.join(' AND ')}
         ORDER BY s.created_at_utc DESC`,
      )
      .all(...params);

    if (rows.length === 0) return [];

    const placeholders = rows.map(() => '?').join(',');
    const photos = this.db
      .prepare(
        `SELECT *
         FROM leaf_photos
         WHERE sample_uuid IN (${placeholders})
           AND is_primary = 1
           AND deleted_at_utc IS NULL`,
      )
      .all(...rows.map((r) => r.sample_uuid));

    const photoMap = new Map();
    for (const p of photos) {
      const current = photoMap.get(p.sample_uuid) || { upper: null, lower: null };
      if (p.leaf_side === 'upper') current.upper = p;
      else if (p.leaf_side === 'lower') current.lower = p;
      photoMap.set(p.sample_uuid, current);
    }

    const photoCounts = this.db
      .prepare(
        `SELECT sample_uuid, COUNT(*) as cnt
         FROM leaf_photos
         WHERE sample_uuid IN (${placeholders}) AND deleted_at_utc IS NULL
         GROUP BY sample_uuid`,
      )
      .all(...rows.map((r) => r.sample_uuid));
    const countMap = new Map(photoCounts.map((c) => [c.sample_uuid, c.cnt]));

    return rows.map((sample) => {
      const pair = photoMap.get(sample.sample_uuid) || { upper: null, lower: null };
      return {
        ...sample,
        upperPhoto: pair.upper,
        lowerPhoto: pair.lower,
        photoCount: countMap.get(sample.sample_uuid) || 0,
      };
    });
  }

  getSampleByUuid(sampleUuid, { includeDeleted = false } = {}) {
    const sql = includeDeleted
      ? 'SELECT * FROM leaf_samples WHERE sample_uuid = ? LIMIT 1'
      : 'SELECT * FROM leaf_samples WHERE sample_uuid = ? AND deleted_at_utc IS NULL LIMIT 1';
    return this.db.prepare(sql).get(sampleUuid) || null;
  }

  /**
   * Returns sample detail including all active photos (primary + retakes) and open conflicts.
   */
  getSampleDetail(sampleUuid) {
    const sample = this.getSampleByUuid(sampleUuid, { includeDeleted: false });
    if (!sample) return null;

    const photos = this.db
      .prepare(
        `SELECT * FROM leaf_photos
         WHERE sample_uuid = ? AND deleted_at_utc IS NULL
         ORDER BY is_primary DESC, captured_at_utc DESC`,
      )
      .all(sampleUuid);

    const conflicts = this.db
      .prepare(
        `SELECT * FROM import_conflicts
         WHERE sample_uuid = ? AND status = 'open'
         ORDER BY created_at_utc DESC`,
      )
      .all(sampleUuid);

    const upperPhotos = photos.filter((p) => p.leaf_side === 'upper');
    const lowerPhotos = photos.filter((p) => p.leaf_side === 'lower');

    return {
      sample,
      photos,
      upperPhotos,
      lowerPhotos,
      primaryUpper: upperPhotos.find((p) => p.is_primary === 1) || null,
      primaryLower: lowerPhotos.find((p) => p.is_primary === 1) || null,
      conflicts,
    };
  }

  createSample(payload = {}) {
    const settings = this.settingsService.getAll();
    const now = nowUtcIso();
    const sampleUuid = payload.sample_uuid || generateSampleUuid();
    const deviceId = payload.created_by_device_id || settings.webDeviceId;
    const sampleCode =
      payload.sample_code || generateSampleCode(deviceId);
    const projectCode = payload.project_code || settings.projectCode;

    const fieldLabel = DISEASE_CLASS_KEYS.has(payload.field_label)
      ? payload.field_label
      : 'not_sure';

    const severity =
      payload.severity === null || payload.severity === undefined || payload.severity === ''
        ? null
        : Math.max(1, Math.min(5, Number(payload.severity)));

    const lat =
      payload.sample_latitude != null && payload.sample_latitude !== ''
        ? Number(payload.sample_latitude)
        : null;
    const lon =
      payload.sample_longitude != null && payload.sample_longitude !== ''
        ? Number(payload.sample_longitude)
        : null;
    const acc =
      payload.sample_gps_accuracy_m != null && payload.sample_gps_accuracy_m !== ''
        ? Number(payload.sample_gps_accuracy_m)
        : null;

    const validCoords =
      lat !== null &&
      lon !== null &&
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      !(lat === 0 && lon === 0);

    const gpsStatus =
      payload.sample_gps_status ||
      (validCoords ? 'captured' : 'not_requested');

    const record = {
      sample_uuid: sampleUuid,
      sample_code: sampleCode,
      project_code: projectCode,
      created_at_utc: payload.created_at_utc || now,
      updated_at_utc: payload.updated_at_utc || now,
      created_by_device_id: deviceId,
      master_device_id: payload.master_device_id ?? deviceId,
      estate_name: payload.estate_name || null,
      region: payload.region || null,
      district: payload.district || null,
      bush_plot_code: payload.bush_plot_code || null,
      collector_code: payload.collector_code ?? settings.collectorCode ?? null,
      field_label: fieldLabel,
      expert_label: payload.expert_label || null,
      label_status: payload.label_status || 'pending',
      expert_reviewer_code: payload.expert_reviewer_code || null,
      expert_reviewed_at_utc: payload.expert_reviewed_at_utc || null,
      severity: Number.isFinite(severity) ? severity : null,
      symptom_notes: payload.symptom_notes || null,
      other_notes: payload.other_notes || null,
      sample_latitude: validCoords ? lat : null,
      sample_longitude: validCoords ? lon : null,
      sample_gps_accuracy_m: validCoords && Number.isFinite(acc) ? acc : null,
      sample_gps_captured_at_utc: validCoords
        ? payload.sample_gps_captured_at_utc || now
        : null,
      sample_gps_status: gpsStatus,
      sample_status: payload.sample_status || 'incomplete',
      deleted_at_utc: payload.deleted_at_utc || null,
      is_imported: payload.is_imported ? 1 : 0,
      source_sample_uuid: payload.source_sample_uuid || null,
    };

    this.insertSampleRow(record);
    return this.getSampleByUuid(sampleUuid);
  }

  insertSampleRow(record) {
    this.db
      .prepare(
        `INSERT INTO leaf_samples (
          sample_uuid, sample_code, project_code, created_at_utc, updated_at_utc,
          created_by_device_id, master_device_id, estate_name, region, district,
          bush_plot_code, collector_code, field_label, expert_label, label_status,
          expert_reviewer_code, expert_reviewed_at_utc, severity, symptom_notes,
          other_notes, sample_latitude, sample_longitude, sample_gps_accuracy_m,
          sample_gps_captured_at_utc, sample_gps_status, sample_status,
          deleted_at_utc, is_imported, source_sample_uuid
        ) VALUES (
          @sample_uuid, @sample_code, @project_code, @created_at_utc, @updated_at_utc,
          @created_by_device_id, @master_device_id, @estate_name, @region, @district,
          @bush_plot_code, @collector_code, @field_label, @expert_label, @label_status,
          @expert_reviewer_code, @expert_reviewed_at_utc, @severity, @symptom_notes,
          @other_notes, @sample_latitude, @sample_longitude, @sample_gps_accuracy_m,
          @sample_gps_captured_at_utc, @sample_gps_status, @sample_status,
          @deleted_at_utc, @is_imported, @source_sample_uuid
        )`,
      )
      .run(record);
  }

  updateSample(sampleUuid, patch = {}) {
    const existing = this.getSampleByUuid(sampleUuid, { includeDeleted: true });
    if (!existing) return null;

    const merged = {
      sample_uuid: existing.sample_uuid,
      estate_name:
        patch.estate_name !== undefined ? patch.estate_name || null : existing.estate_name,
      region: patch.region !== undefined ? patch.region || null : existing.region,
      district:
        patch.district !== undefined ? patch.district || null : existing.district,
      bush_plot_code:
        patch.bush_plot_code !== undefined
          ? patch.bush_plot_code || null
          : existing.bush_plot_code,
      collector_code:
        patch.collector_code !== undefined
          ? patch.collector_code || null
          : existing.collector_code,
      field_label:
        patch.field_label !== undefined && DISEASE_CLASS_KEYS.has(patch.field_label)
          ? patch.field_label
          : existing.field_label,
      expert_label:
        patch.expert_label !== undefined
          ? patch.expert_label || null
          : existing.expert_label,
      label_status:
        patch.label_status !== undefined
          ? patch.label_status
          : existing.label_status,
      expert_reviewer_code:
        patch.expert_reviewer_code !== undefined
          ? patch.expert_reviewer_code || null
          : existing.expert_reviewer_code,
      expert_reviewed_at_utc:
        patch.expert_reviewed_at_utc !== undefined
          ? patch.expert_reviewed_at_utc || null
          : existing.expert_reviewed_at_utc,
      severity:
        patch.severity !== undefined
          ? patch.severity === null || patch.severity === ''
            ? null
            : Math.max(1, Math.min(5, Number(patch.severity)))
          : existing.severity,
      symptom_notes:
        patch.symptom_notes !== undefined
          ? patch.symptom_notes || null
          : existing.symptom_notes,
      other_notes:
        patch.other_notes !== undefined
          ? patch.other_notes || null
          : existing.other_notes,
      sample_latitude:
        patch.sample_latitude !== undefined
          ? patch.sample_latitude
          : existing.sample_latitude,
      sample_longitude:
        patch.sample_longitude !== undefined
          ? patch.sample_longitude
          : existing.sample_longitude,
      sample_gps_accuracy_m:
        patch.sample_gps_accuracy_m !== undefined
          ? patch.sample_gps_accuracy_m
          : existing.sample_gps_accuracy_m,
      sample_gps_captured_at_utc:
        patch.sample_gps_captured_at_utc !== undefined
          ? patch.sample_gps_captured_at_utc
          : existing.sample_gps_captured_at_utc,
      sample_gps_status:
        patch.sample_gps_status !== undefined
          ? patch.sample_gps_status
          : existing.sample_gps_status,
      sample_status:
        patch.sample_status !== undefined
          ? patch.sample_status
          : existing.sample_status,
      updated_at_utc: nowUtcIso(),
    };

    this.db
      .prepare(
        `UPDATE leaf_samples SET
          estate_name = @estate_name,
          region = @region,
          district = @district,
          bush_plot_code = @bush_plot_code,
          collector_code = @collector_code,
          field_label = @field_label,
          expert_label = @expert_label,
          label_status = @label_status,
          expert_reviewer_code = @expert_reviewer_code,
          expert_reviewed_at_utc = @expert_reviewed_at_utc,
          severity = @severity,
          symptom_notes = @symptom_notes,
          other_notes = @other_notes,
          sample_latitude = @sample_latitude,
          sample_longitude = @sample_longitude,
          sample_gps_accuracy_m = @sample_gps_accuracy_m,
          sample_gps_captured_at_utc = @sample_gps_captured_at_utc,
          sample_gps_status = @sample_gps_status,
          sample_status = @sample_status,
          updated_at_utc = @updated_at_utc
        WHERE sample_uuid = @sample_uuid`,
      )
      .run(merged);

    return this.getSampleByUuid(sampleUuid, { includeDeleted: true });
  }

  /**
   * Preserves `field_label` untouched and records ground-truth expert review separately.
   */
  submitExpertReview(sampleUuid, review = {}) {
    const existing = this.getSampleByUuid(sampleUuid);
    if (!existing) return null;

    const expertLabel = DISEASE_CLASS_KEYS.has(review.expert_label)
      ? review.expert_label
      : existing.field_label;

    const labelStatus =
      review.label_status === 'confirmed' ||
      review.label_status === 'rejected_or_relabelled' ||
      review.label_status === 'pending'
        ? review.label_status
        : expertLabel === existing.field_label
          ? 'confirmed'
          : 'rejected_or_relabelled';

    const reviewerCode =
      (review.expert_reviewer_code || '').trim() ||
      this.settingsService.getAll().reviewerCode ||
      'PATH-01';

    const markNeedsRecheck = Boolean(review.mark_needs_recheck);
    const now = nowUtcIso();

    const nextSampleStatus = markNeedsRecheck
      ? 'needs_recheck'
      : labelStatus === 'pending'
        ? existing.sample_status
        : 'verified';

    return this.updateSample(sampleUuid, {
      expert_label: expertLabel,
      label_status: labelStatus,
      expert_reviewer_code: reviewerCode,
      expert_reviewed_at_utc: now,
      sample_status: nextSampleStatus,
      severity:
        review.severity !== undefined ? review.severity : existing.severity,
      other_notes:
        review.other_notes !== undefined
          ? review.other_notes
          : existing.other_notes,
    });
  }

  /**
   * Recalculates sample_status (`incomplete` vs `ready_for_review` vs `verified`)
   * based on primary upper/lower photo presence and `allow_single_side_complete`.
   */
  recalculateSampleStatus(sampleUuid) {
    const sample = this.getSampleByUuid(sampleUuid, { includeDeleted: true });
    if (!sample) return null;

    const allowSingle = this.settingsService.getAll().allowSingleSideComplete;
    const sides = this.db
      .prepare(
        `SELECT DISTINCT leaf_side FROM leaf_photos
         WHERE sample_uuid = ? AND is_primary = 1 AND deleted_at_utc IS NULL`,
      )
      .all(sampleUuid)
      .map((r) => r.leaf_side);

    const hasUpper = sides.includes('upper');
    const hasLower = sides.includes('lower');
    const isComplete = allowSingle ? hasUpper || hasLower : hasUpper && hasLower;

    let nextStatus = sample.sample_status;
    if (!isComplete) {
      nextStatus = 'incomplete';
    } else if (sample.sample_status === 'incomplete') {
      nextStatus =
        sample.label_status === 'confirmed' ||
        sample.label_status === 'rejected_or_relabelled'
          ? 'verified'
          : 'ready_for_review';
    }

    if (nextStatus !== sample.sample_status) {
      this.db
        .prepare(
          'UPDATE leaf_samples SET sample_status = ?, updated_at_utc = ? WHERE sample_uuid = ?',
        )
        .run(nextStatus, nowUtcIso(), sampleUuid);
    }

    return nextStatus;
  }

  /**
   * Compact QR payload containing zero GPS or PII, matching `QrPairingService`.
   */
  buildQrPayload(sampleUuid) {
    const sample = this.getSampleByUuid(sampleUuid);
    if (!sample) return null;
    return {
      app: APP_CONSTANTS.qrAppIdentifier,
      version: APP_CONSTANTS.qrSchemaVersion,
      project_code: sample.project_code,
      sample_uuid: sample.sample_uuid,
      sample_code: sample.sample_code,
    };
  }

  /**
   * Aggregates dashboard analytics across active samples, photos, estates, and imports.
   */
  getDashboardStats() {
    const settings = this.settingsService.getAll();
    const samples = this.listSamples();
    const totalPhotosRow = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM leaf_photos p
         INNER JOIN leaf_samples s ON s.sample_uuid = p.sample_uuid
         WHERE p.deleted_at_utc IS NULL AND s.deleted_at_utc IS NULL`,
      )
      .get();

    const trashedCountRow = this.db
      .prepare(
        'SELECT COUNT(*) AS cnt FROM leaf_samples WHERE deleted_at_utc IS NOT NULL',
      )
      .get();

    const openConflictsRow = this.db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM import_conflicts WHERE status = 'open'",
      )
      .get();

    const recentImports = this.db
      .prepare(
        'SELECT * FROM import_history ORDER BY imported_at_utc DESC LIMIT 5',
      )
      .all();

    let completePairs = 0;
    let incompleteSamples = 0;
    let readyForReview = 0;
    let verifiedCount = 0;
    let needsRecheckCount = 0;

    const diseaseMap = new Map(
      DISEASE_CLASSES.map((dc) => [
        dc.key,
        { key: dc.key, label: dc.label, color: dc.color, fieldCount: 0, expertCount: 0 },
      ]),
    );

    const estateMap = new Map();
    const regionMap = new Map();
    const deviceSet = new Set();
    const gpsPoints = [];

    for (const s of samples) {
      if (s.upperPhoto && s.lowerPhoto) completePairs++;
      if (s.sample_status === 'incomplete') incompleteSamples++;
      if (s.sample_status === 'ready_for_review') readyForReview++;
      if (s.sample_status === 'verified') verifiedCount++;
      if (s.sample_status === 'needs_recheck') needsRecheckCount++;

      const fieldEntry =
        diseaseMap.get(s.field_label) || diseaseMap.get('not_sure');
      fieldEntry.fieldCount++;

      if (s.expert_label && diseaseMap.has(s.expert_label)) {
        diseaseMap.get(s.expert_label).expertCount++;
      }

      const estate = s.estate_name || 'Unassigned Estate';
      const eRow = estateMap.get(estate) || {
        estate,
        region: s.region || 'Unassigned',
        total: 0,
        verified: 0,
      };
      eRow.total++;
      if (s.sample_status === 'verified') eRow.verified++;
      estateMap.set(estate, eRow);

      const region = s.region || 'Unassigned';
      regionMap.set(region, (regionMap.get(region) || 0) + 1);

      if (s.created_by_device_id) deviceSet.add(s.created_by_device_id);
      if (s.upperPhoto?.device_id) deviceSet.add(s.upperPhoto.device_id);
      if (s.lowerPhoto?.device_id) deviceSet.add(s.lowerPhoto.device_id);

      if (
        s.sample_gps_status === 'captured' &&
        s.sample_latitude != null &&
        s.sample_longitude != null
      ) {
        gpsPoints.push({
          sample_uuid: s.sample_uuid,
          sample_code: s.sample_code,
          estate_name: s.estate_name,
          field_label: s.field_label,
          expert_label: s.expert_label,
          sample_status: s.sample_status,
          latitude: s.sample_latitude,
          longitude: s.sample_longitude,
        });
      }
    }

    return {
      projectCode: settings.projectCode,
      collectorCode: settings.collectorCode,
      totalSamples: samples.length,
      totalPhotos: totalPhotosRow?.cnt || 0,
      completePairs,
      incompleteSamples,
      readyForReview,
      verifiedCount,
      needsRecheckCount,
      trashedSamples: trashedCountRow?.cnt || 0,
      openConflicts: openConflictsRow?.cnt || 0,
      contributingDevices: deviceSet.size,
      diseaseBreakdown: [...diseaseMap.values()],
      estateBreakdown: [...estateMap.values()].sort((a, b) => b.total - a.total),
      regionBreakdown: [...regionMap.entries()].map(([region, count]) => ({
        region,
        count,
      })),
      gpsPoints,
      recentImports,
    };
  }
}
