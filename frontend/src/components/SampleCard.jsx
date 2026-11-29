import { Link } from 'react-router-dom';
import { Camera, MapPin, ShieldCheck } from 'lucide-react';
import { api } from '../api/client.js';
import {
  formatUtcDate,
  getDiseaseInfo,
  SAMPLE_STATUS_META,
} from '../utils/formatters.js';

export function SampleCard({ sample, selected = false, onToggleSelect }) {
  const fieldDisease = getDiseaseInfo(sample.field_label);
  const expertDisease = sample.expert_label
    ? getDiseaseInfo(sample.expert_label)
    : null;
  const statusMeta =
    SAMPLE_STATUS_META[sample.sample_status] || SAMPLE_STATUS_META.incomplete;

  return (
    <div className="card card-padded" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          {onToggleSelect && (
            <input
              type="checkbox"
              checked={selected}
              onChange={() => onToggleSelect(sample.sample_uuid)}
              aria-label={`Select ${sample.sample_code}`}
            />
          )}
          <Link
            to={`/samples/${sample.sample_uuid}`}
            className="mono"
            style={{
              fontWeight: 700,
              fontSize: 13,
              color: 'var(--brand-primary)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {sample.sample_code}
          </Link>
        </div>
        <span className={`badge ${statusMeta.badgeClass}`}>{statusMeta.label}</span>
      </div>

      {/* Paired Adaxial (Upper) + Abaxial (Lower) Preview */}
      <Link to={`/samples/${sample.sample_uuid}`} className="dual-thumb-pair">
        <div className={`thumb-slot ${sample.upperPhoto ? 'filled' : ''}`}>
          {sample.upperPhoto ? (
            <img
              src={api.photoFileUrl(sample.upperPhoto.photo_uuid)}
              alt="Upper leaf surface"
              loading="lazy"
            />
          ) : (
            <div style={{ textAlign: 'center', padding: 8 }}>
              <Camera size={16} />
              <div>Missing upper</div>
            </div>
          )}
          <span className="thumb-tag">Upper (Adaxial)</span>
        </div>

        <div className={`thumb-slot ${sample.lowerPhoto ? 'filled' : ''}`}>
          {sample.lowerPhoto ? (
            <img
              src={api.photoFileUrl(sample.lowerPhoto.photo_uuid)}
              alt="Lower leaf surface"
              loading="lazy"
            />
          ) : (
            <div style={{ textAlign: 'center', padding: 8 }}>
              <Camera size={16} />
              <div>Missing lower</div>
            </div>
          )}
          <span className="thumb-tag">Lower (Abaxial)</span>
        </div>
      </Link>

      {/* Labels & Metadata */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        <span className={`badge ${fieldDisease.badgeClass}`}>
          Field: {fieldDisease.short}
        </span>
        {expertDisease && (
          <span className="badge badge-green">
            <ShieldCheck size={11} />
            Expert: {expertDisease.short}
          </span>
        )}
        {sample.severity && (
          <span className="badge badge-slate">Severity {sample.severity}/5</span>
        )}
      </div>

      <div style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <span>
          <strong>{sample.estate_name || 'No estate'}</strong>
          {sample.bush_plot_code ? ` • ${sample.bush_plot_code}` : ''}
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
          <MapPin size={12} />
          {sample.sample_gps_status === 'captured' ? 'GPS' : 'No GPS'}
        </span>
      </div>

      <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)', paddingTop: 8 }}>
        <span>{formatUtcDate(sample.created_at_utc)}</span>
        <span>{sample.photoCount} photo(s)</span>
      </div>
    </div>
  );
}
