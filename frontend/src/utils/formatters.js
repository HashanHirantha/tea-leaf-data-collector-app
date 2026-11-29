export const DISEASE_LABELS = {
  healthy: { label: 'Healthy', short: 'Healthy', badgeClass: 'badge-green', color: '#2E7D32' },
  algal_leaf_spot: { label: 'Suspected algal leaf spot', short: 'Algal Spot', badgeClass: 'badge-amber', color: '#D97706' },
  gray_blight: { label: 'Suspected gray blight', short: 'Gray Blight', badgeClass: 'badge-slate', color: '#64748B' },
  blister_blight: { label: 'Suspected blister blight', short: 'Blister Blight', badgeClass: 'badge-red', color: '#DC2626' },
  other_unknown: { label: 'Other / unknown symptoms', short: 'Other', badgeClass: 'badge-purple', color: '#7C3AED' },
  mixed_symptoms: { label: 'Mixed symptoms', short: 'Mixed', badgeClass: 'badge-orange', color: '#B45309' },
  not_sure: { label: 'Not sure — needs expert review', short: 'Not sure', badgeClass: 'badge-blue', color: '#0284C7' },
};

export const SAMPLE_STATUS_META = {
  incomplete: { label: 'Incomplete', badgeClass: 'badge-amber' },
  ready_for_review: { label: 'Ready for review', badgeClass: 'badge-blue' },
  verified: { label: 'Verified', badgeClass: 'badge-green' },
  needs_recheck: { label: 'Needs recheck', badgeClass: 'badge-red' },
};

export const LABEL_STATUS_META = {
  pending: { label: 'Pending', badgeClass: 'badge-slate' },
  confirmed: { label: 'Confirmed', badgeClass: 'badge-green' },
  rejected_or_relabelled: { label: 'Relabelled', badgeClass: 'badge-purple' },
};

export function getDiseaseInfo(key) {
  return DISEASE_LABELS[key] || DISEASE_LABELS.not_sure;
}

export function formatUtcDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatCoords(lat, lon) {
  if (lat == null || lon == null) return 'No GPS';
  return `${Number(lat).toFixed(5)}, ${Number(lon).toFixed(5)}`;
}
