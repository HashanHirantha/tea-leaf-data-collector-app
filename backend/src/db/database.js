import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  APP_CONSTANTS,
  DEFAULT_DISTRICTS,
  DEFAULT_ESTATES,
  DEFAULT_REGIONS,
} from '../config/constants.js';
import { generateDeviceId } from '../utils/idGenerator.js';

/**
 * Creates the full TeaField Capture SQLite schema matching `database_migrations.dart`
 * plus web configuration and import conflict tracking tables.
 * @param {DatabaseSync} db
 */
function runMigrations(db) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS leaf_samples (
      sample_uuid TEXT PRIMARY KEY,
      sample_code TEXT NOT NULL,
      project_code TEXT NOT NULL,
      created_at_utc TEXT NOT NULL,
      updated_at_utc TEXT NOT NULL,
      created_by_device_id TEXT NOT NULL,
      master_device_id TEXT,

      estate_name TEXT,
      region TEXT,
      district TEXT,
      bush_plot_code TEXT,
      collector_code TEXT,

      field_label TEXT NOT NULL DEFAULT 'not_sure',
      expert_label TEXT,
      label_status TEXT NOT NULL DEFAULT 'pending',
      expert_reviewer_code TEXT,
      expert_reviewed_at_utc TEXT,

      severity INTEGER,
      symptom_notes TEXT,
      other_notes TEXT,

      sample_latitude REAL,
      sample_longitude REAL,
      sample_gps_accuracy_m REAL,
      sample_gps_captured_at_utc TEXT,
      sample_gps_status TEXT NOT NULL DEFAULT 'not_requested',

      sample_status TEXT NOT NULL DEFAULT 'incomplete',
      deleted_at_utc TEXT,
      is_imported INTEGER NOT NULL DEFAULT 0,
      source_sample_uuid TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_samples_date
      ON leaf_samples(created_at_utc);
    CREATE INDEX IF NOT EXISTS idx_samples_estate
      ON leaf_samples(estate_name);
    CREATE INDEX IF NOT EXISTS idx_samples_label
      ON leaf_samples(field_label, label_status);

    CREATE TABLE IF NOT EXISTS leaf_photos (
      photo_uuid TEXT PRIMARY KEY,
      sample_uuid TEXT NOT NULL,
      leaf_side TEXT NOT NULL CHECK (leaf_side IN ('upper', 'lower')),
      file_path TEXT NOT NULL,
      original_file_name TEXT,
      sha256 TEXT NOT NULL,
      width_px INTEGER,
      height_px INTEGER,
      file_size_bytes INTEGER,
      captured_at_utc TEXT NOT NULL,

      device_id TEXT NOT NULL,
      device_platform TEXT,
      device_manufacturer TEXT,
      device_model TEXT,
      os_version TEXT,
      app_version TEXT,

      latitude REAL,
      longitude REAL,
      gps_accuracy_m REAL,
      gps_captured_at_utc TEXT,
      gps_status TEXT NOT NULL DEFAULT 'not_requested',

      is_primary INTEGER NOT NULL DEFAULT 1,
      photo_review_status TEXT NOT NULL DEFAULT 'accepted',
      deleted_at_utc TEXT,
      created_at_utc TEXT NOT NULL,

      FOREIGN KEY (sample_uuid) REFERENCES leaf_samples(sample_uuid)
        ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_photos_sample_side
      ON leaf_photos(sample_uuid, leaf_side);
    CREATE INDEX IF NOT EXISTS idx_photos_hash
      ON leaf_photos(sha256);

    CREATE TABLE IF NOT EXISTS import_history (
      import_id TEXT PRIMARY KEY,
      source_device_id TEXT,
      imported_at_utc TEXT NOT NULL,
      package_name TEXT NOT NULL,
      package_checksum TEXT,
      result_summary TEXT
    );

    CREATE TABLE IF NOT EXISTS import_conflicts (
      conflict_id TEXT PRIMARY KEY,
      import_id TEXT,
      sample_uuid TEXT NOT NULL,
      sample_code TEXT NOT NULL,
      conflicting_fields_json TEXT NOT NULL,
      local_snapshot_json TEXT NOT NULL,
      incoming_snapshot_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      resolution_note TEXT,
      created_at_utc TEXT NOT NULL,
      resolved_at_utc TEXT,
      FOREIGN KEY (sample_uuid) REFERENCES leaf_samples(sample_uuid)
        ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS project_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at_utc TEXT NOT NULL
    );
  `);

  seedDefaultSettings(db);
}

/**
 * Ensures baseline project configuration keys exist on first launch.
 * @param {DatabaseSync} db
 */
function seedDefaultSettings(db) {
  const now = new Date().toISOString();
  const insertIfMissing = db.prepare(`
    INSERT OR IGNORE INTO project_settings (key, value_json, updated_at_utc)
    VALUES (?, ?, ?)
  `);

  const defaults = {
    project_code: APP_CONSTANTS.projectCodeDefault,
    collector_code: 'WEB-LAB-01',
    reviewer_code: 'PATH-01',
    allow_single_side_complete: false,
    web_device_id: generateDeviceId(),
    estates: [...DEFAULT_ESTATES],
    regions: [...DEFAULT_REGIONS],
    districts: [...DEFAULT_DISTRICTS],
  };

  for (const [key, val] of Object.entries(defaults)) {
    insertIfMissing.run(key, JSON.stringify(val), now);
  }
}

/**
 * Creates or opens an initialized SQLite database and returns its handle + storage paths.
 * @param {{ dbPath?: string, storageRoot?: string }} [options]
 */
export function createDatabaseContext(options = {}) {
  const storageRoot =
    options.storageRoot ||
    path.resolve(process.cwd(), 'storage');
  const photosDir = path.join(storageRoot, 'photos');
  const exportsDir = path.join(storageRoot, 'exports');
  const importsDir = path.join(storageRoot, 'imports');

  fs.mkdirSync(photosDir, { recursive: true });
  fs.mkdirSync(exportsDir, { recursive: true });
  fs.mkdirSync(importsDir, { recursive: true });

  const dbPath =
    options.dbPath || path.join(storageRoot, 'teafield_web.db');
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  runMigrations(db);

  return {
    db,
    dbPath,
    storageRoot,
    photosDir,
    exportsDir,
    importsDir,
  };
}
