/**
 * RFC-4180 CSV builders matching `PackageTransferService.buildSamplesCsvString`
 * (21 columns, strictly one row per physical leaf) and `buildPhotosCsvString`
 * (21 columns, image-level audit trail).
 */

function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

function toCsv(rows) {
  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n') + '\r\n';
}

export const SAMPLES_CSV_HEADERS = Object.freeze([
  'sample_uuid',
  'sample_code',
  'project_code',
  'estate_name',
  'region',
  'district',
  'bush_plot_code',
  'field_label',
  'expert_label',
  'label_status',
  'severity',
  'sample_latitude',
  'sample_longitude',
  'sample_gps_accuracy_m',
  'created_at_utc',
  'upper_photo_file',
  'lower_photo_file',
  'upper_device_model',
  'lower_device_model',
  'upper_captured_at_utc',
  'lower_captured_at_utc',
]);

export const PHOTOS_CSV_HEADERS = Object.freeze([
  'photo_uuid',
  'sample_uuid',
  'leaf_side',
  'file_path',
  'sha256',
  'width_px',
  'height_px',
  'file_size_bytes',
  'captured_at_utc',
  'device_id',
  'device_platform',
  'device_manufacturer',
  'device_model',
  'os_version',
  'app_version',
  'latitude',
  'longitude',
  'gps_accuracy_m',
  'gps_status',
  'is_primary',
  'photo_review_status',
]);

/**
 * Always emits one row per physical `LeafSample`.
 * @param {{ samples: Array<object>, photos: Array<object>, zipRelativePaths?: Record<string, string> }} params
 */
export function buildSamplesCsvString({ samples, photos, zipRelativePaths = {} }) {
  const primaryBySample = new Map();

  for (const photo of photos) {
    if (photo.is_primary !== 1 || photo.deleted_at_utc != null) continue;
    const entry = primaryBySample.get(photo.sample_uuid) || { upper: null, lower: null };
    if (photo.leaf_side === 'upper') {
      entry.upper = photo;
    } else if (photo.leaf_side === 'lower') {
      entry.lower = photo;
    }
    primaryBySample.set(photo.sample_uuid, entry);
  }

  const rows = [SAMPLES_CSV_HEADERS];

  for (const s of samples) {
    const pair = primaryBySample.get(s.sample_uuid);
    const upper = pair?.upper || null;
    const lower = pair?.lower || null;

    const upperFile = upper ? zipRelativePaths[upper.photo_uuid] ?? upper.file_path : '';
    const lowerFile = lower ? zipRelativePaths[lower.photo_uuid] ?? lower.file_path : '';

    rows.push([
      s.sample_uuid,
      s.sample_code,
      s.project_code,
      s.estate_name ?? '',
      s.region ?? '',
      s.district ?? '',
      s.bush_plot_code ?? '',
      s.field_label,
      s.expert_label ?? '',
      s.label_status,
      s.severity ?? '',
      s.sample_latitude ?? '',
      s.sample_longitude ?? '',
      s.sample_gps_accuracy_m ?? '',
      s.created_at_utc,
      upperFile,
      lowerFile,
      upper?.device_model ?? '',
      lower?.device_model ?? '',
      upper?.captured_at_utc ?? '',
      lower?.captured_at_utc ?? '',
    ]);
  }

  return toCsv(rows);
}

/**
 * One row per photograph for image-level ML auditing & provenance.
 * @param {{ photos: Array<object>, zipRelativePaths?: Record<string, string> }} params
 */
export function buildPhotosCsvString({ photos, zipRelativePaths = {} }) {
  const rows = [PHOTOS_CSV_HEADERS];

  for (const p of photos) {
    rows.push([
      p.photo_uuid,
      p.sample_uuid,
      p.leaf_side,
      zipRelativePaths[p.photo_uuid] ?? p.file_path,
      p.sha256,
      p.width_px ?? '',
      p.height_px ?? '',
      p.file_size_bytes ?? '',
      p.captured_at_utc,
      p.device_id,
      p.device_platform ?? '',
      p.device_manufacturer ?? '',
      p.device_model ?? '',
      p.os_version ?? '',
      p.app_version ?? '',
      p.latitude ?? '',
      p.longitude ?? '',
      p.gps_accuracy_m ?? '',
      p.gps_status,
      p.is_primary,
      p.photo_review_status,
    ]);
  }

  return toCsv(rows);
}
