import crypto from 'node:crypto';
import fs from 'node:fs';

/**
 * Computes lowercase hex SHA-256 checksum for a Buffer or Uint8Array.
 * @param {Buffer|Uint8Array|string} data
 * @returns {string}
 */
export function sha256Bytes(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * Computes lowercase hex SHA-256 checksum for a file on disk.
 * @param {string} filePath
 * @returns {string}
 */
export function sha256File(filePath) {
  const bytes = fs.readFileSync(filePath);
  return sha256Bytes(bytes);
}
