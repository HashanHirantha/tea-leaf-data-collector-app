import crypto from 'node:crypto';

const SAMPLE_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Excludes I, O, 0, 1
const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function generateSampleUuid() {
  return crypto.randomUUID();
}

export function generatePhotoUuid() {
  return crypto.randomUUID();
}

export function generateDeviceId() {
  return crypto.randomUUID();
}

export function generateImportId() {
  return crypto.randomUUID();
}

export function generateConflictId() {
  return crypto.randomUUID();
}

/**
 * Extracts first 4 alphanumeric characters of a device UUID.
 * @param {string} deviceId
 */
export function getDeviceShortId(deviceId) {
  const cleaned = String(deviceId || 'WEB0').replaceAll('-', '').toUpperCase();
  return (cleaned.slice(0, 4) || 'WEB0').padEnd(4, '0');
}

/**
 * Generates human-readable field sample code: `TEA-YYYYMMDD-XXXX-NNNNN`.
 * @param {string} deviceId
 * @param {Date} [date]
 */
export function generateSampleCode(deviceId, date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const shortDev = getDeviceShortId(deviceId);

  let rand = '';
  for (let i = 0; i < 5; i++) {
    const idx = crypto.randomInt(0, SAMPLE_CODE_CHARS.length);
    rand += SAMPLE_CODE_CHARS[idx];
  }
  return `TEA-${y}${m}${d}-${shortDev}-${rand}`;
}

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_V4_RE.test(value.trim());
}

export function nowUtcIso() {
  return new Date().toISOString();
}
