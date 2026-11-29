/**
 * Application-wide constants and domain enumerations for TeaField Capture Web.
 * Mirrors `teafield_capture/lib/core/constants/` to keep web & mobile data
 * schemas and export/import formats 100% compatible.
 */

export const APP_CONSTANTS = Object.freeze({
  appName: 'TeaField Capture Web',
  appVersion: '1.0.0+1',
  projectCodeDefault: 'SL_TEA_RESEARCH',
  sampleCodePrefix: 'TEA',
  qrAppIdentifier: 'teafield',
  qrSchemaVersion: 1,
  maxPhotoRetakes: 10,
  webDeviceIdKey: 'web_device_id',
});

export const DISEASE_CLASSES = Object.freeze([
  { key: 'healthy', label: 'Healthy', color: '#2E7D32' },
  { key: 'algal_leaf_spot', label: 'Suspected algal leaf spot', color: '#D97706' },
  { key: 'gray_blight', label: 'Suspected gray blight', color: '#64748B' },
  { key: 'blister_blight', label: 'Suspected blister blight', color: '#DC2626' },
  { key: 'other_unknown', label: 'Other / unknown symptoms', color: '#7C3AED' },
  { key: 'mixed_symptoms', label: 'Mixed symptoms', color: '#B45309' },
  { key: 'not_sure', label: 'Not sure — needs expert review', color: '#0284C7' },
]);

export const DISEASE_CLASS_KEYS = new Set(DISEASE_CLASSES.map((d) => d.key));

export const LEAF_SIDES = Object.freeze(['upper', 'lower']);

export const SAMPLE_STATUSES = Object.freeze([
  { key: 'incomplete', label: 'Incomplete' },
  { key: 'ready_for_review', label: 'Ready for review' },
  { key: 'verified', label: 'Verified' },
  { key: 'needs_recheck', label: 'Needs recheck' },
]);

export const LABEL_STATUSES = Object.freeze([
  { key: 'pending', label: 'Pending' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'rejected_or_relabelled', label: 'Rejected / Relabelled' },
]);

export const GPS_STATUSES = new Set([
  'not_requested',
  'captured',
  'permission_denied',
  'service_disabled',
  'timeout',
  'unavailable',
  'redacted',
]);

export const DEFAULT_ESTATES = Object.freeze([
  'Pedro Estate',
  'Hantana Research Plot',
  'Talawakelle TRI',
  'Ratnapura TRI',
  'Passara TRI',
  'Kottawa Estate',
  'Dambatenne Estate',
  'Haputale Estate',
]);

export const DEFAULT_REGIONS = Object.freeze([
  'Up Country',
  'Mid Country',
  'Low Country',
  'Uva',
]);

export const DEFAULT_DISTRICTS = Object.freeze([
  'Nuwara Eliya',
  'Kandy',
  'Badulla',
  'Ratnapura',
  'Matara',
  'Galle',
  'Kegalle',
  'Matale',
  'Kalutara',
]);
