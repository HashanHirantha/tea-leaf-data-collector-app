import {
  APP_CONSTANTS,
  DEFAULT_DISTRICTS,
  DEFAULT_ESTATES,
  DEFAULT_REGIONS,
} from '../config/constants.js';
import { generateDeviceId, nowUtcIso } from '../utils/idGenerator.js';

export class SettingsService {
  /**
   * @param {import('node:sqlite').DatabaseSync} db
   */
  constructor(db) {
    this.db = db;
  }

  getSetting(key, fallback = null) {
    const row = this.db
      .prepare('SELECT value_json FROM project_settings WHERE key = ?')
      .get(key);
    if (!row) return fallback;
    try {
      return JSON.parse(row.value_json);
    } catch {
      return fallback;
    }
  }

  setSetting(key, value) {
    const now = nowUtcIso();
    this.db
      .prepare(
        `INSERT INTO project_settings (key, value_json, updated_at_utc)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value_json = excluded.value_json,
           updated_at_utc = excluded.updated_at_utc`,
      )
      .run(key, JSON.stringify(value), now);
  }

  getAll() {
    let deviceId = this.getSetting('web_device_id', '');
    if (!deviceId) {
      deviceId = generateDeviceId();
      this.setSetting('web_device_id', deviceId);
    }
    return {
      projectCode: this.getSetting('project_code', APP_CONSTANTS.projectCodeDefault),
      collectorCode: this.getSetting('collector_code', 'WEB-LAB-01'),
      reviewerCode: this.getSetting('reviewer_code', 'PATH-01'),
      allowSingleSideComplete: Boolean(
        this.getSetting('allow_single_side_complete', false),
      ),
      webDeviceId: deviceId,
      estates: this.getSetting('estates', [...DEFAULT_ESTATES]),
      regions: this.getSetting('regions', [...DEFAULT_REGIONS]),
      districts: this.getSetting('districts', [...DEFAULT_DISTRICTS]),
    };
  }

  update(patch = {}) {
    if (typeof patch.projectCode === 'string') {
      const cleaned = patch.projectCode.trim().toUpperCase();
      this.setSetting('project_code', cleaned || APP_CONSTANTS.projectCodeDefault);
    }
    if (typeof patch.collectorCode === 'string') {
      this.setSetting('collector_code', patch.collectorCode.trim());
    }
    if (typeof patch.reviewerCode === 'string') {
      this.setSetting('reviewer_code', patch.reviewerCode.trim());
    }
    if (typeof patch.allowSingleSideComplete === 'boolean') {
      this.setSetting('allow_single_side_complete', patch.allowSingleSideComplete);
    }
    if (Array.isArray(patch.estates)) {
      this.setSetting(
        'estates',
        patch.estates.map((s) => String(s).trim()).filter(Boolean),
      );
    }
    if (Array.isArray(patch.regions)) {
      this.setSetting(
        'regions',
        patch.regions.map((s) => String(s).trim()).filter(Boolean),
      );
    }
    if (Array.isArray(patch.districts)) {
      this.setSetting(
        'districts',
        patch.districts.map((s) => String(s).trim()).filter(Boolean),
      );
    }
    return this.getAll();
  }
}
