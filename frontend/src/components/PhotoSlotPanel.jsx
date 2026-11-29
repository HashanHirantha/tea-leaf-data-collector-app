import { useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  History,
  Maximize2,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../api/client.js';
import { formatBytes, formatCoords, formatUtcDate } from '../utils/formatters.js';
import { WebcamCaptureModal } from './WebcamCaptureModal.jsx';

export function PhotoSlotPanel({
  leafSide,
  primaryPhoto,
  allPhotos = [],
  onUploadFile,
  onSetPrimary,
  onMoveToTrash,
  onOpenLightbox,
  busy = false,
}) {
  const inputRef = useRef(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showWebcam, setShowWebcam] = useState(false);

  const sideTitle =
    leafSide === 'upper' ? 'Upper Surface (Adaxial)' : 'Lower Surface (Abaxial)';

  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(leafSide, file);
    }
    e.target.value = '';
  }

  return (
    <div className="card card-padded" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="card-header" style={{ marginBottom: 0 }}>
        <h3 className="card-title">{sideTitle}</h3>
        <span className={`badge ${primaryPhoto ? 'badge-green' : 'badge-amber'}`}>
          {primaryPhoto ? 'Primary Captured' : 'Awaiting Photo'}
        </span>
      </div>

      {/* Main Preview Box */}
      <div
        className={`thumb-slot ${primaryPhoto ? 'filled' : ''}`}
        style={{ aspectRatio: '16 / 11' }}
      >
        {primaryPhoto ? (
          <>
            <img
              src={api.photoFileUrl(primaryPhoto.photo_uuid)}
              alt={sideTitle}
              style={{ objectFit: 'contain', cursor: 'pointer' }}
              onClick={() => onOpenLightbox?.(primaryPhoto)}
            />
            {onOpenLightbox && (
              <button
                className="btn btn-secondary btn-sm"
                style={{ position: 'absolute', bottom: 8, right: 8 }}
                onClick={() => onOpenLightbox(primaryPhoto)}
              >
                <Maximize2 size={13} />
                Inspect
              </button>
            )}
          </>
        ) : (
          <div style={{ textAlign: 'center', padding: 18 }}>
            <Camera size={28} style={{ opacity: 0.45, marginBottom: 6 }} />
            <div style={{ fontWeight: 600 }}>No {leafSide} image yet</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Upload a JPEG/PNG or use webcam below
            </div>
          </div>
        )}
      </div>

      {/* Upload & Webcam Actions */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={handleFileChange}
        />
        <button
          className="btn btn-primary btn-sm"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          <Upload size={14} />
          {primaryPhoto ? 'Retake (Upload File)' : 'Upload Image'}
        </button>

        <button
          className="btn btn-secondary btn-sm"
          disabled={busy}
          onClick={() => setShowWebcam(true)}
        >
          <Camera size={14} />
          Webcam Capture
        </button>

        {allPhotos.length > 0 && (
          <button
            className="btn btn-ghost btn-sm"
            style={{ marginLeft: 'auto' }}
            onClick={() => setShowHistory((v) => !v)}
          >
            <History size={14} />
            History ({allPhotos.length})
            {showHistory ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        )}
      </div>

      {/* Primary Photo Provenance Metadata */}
      {primaryPhoto && (
        <div
          style={{
            background: 'var(--bg-surface-muted)',
            borderRadius: 8,
            padding: '10px 12px',
            fontSize: 12,
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px 12px',
          }}
        >
          <div>
            <span style={{ color: 'var(--text-muted)' }}>Dimensions: </span>
            <strong>
              {primaryPhoto.width_px && primaryPhoto.height_px
                ? `${primaryPhoto.width_px} × ${primaryPhoto.height_px} px`
                : '—'}
            </strong>
          </div>
          <div>
            <span style={{ color: 'var(--text-muted)' }}>File Size: </span>
            <strong>{formatBytes(primaryPhoto.file_size_bytes)}</strong>
          </div>
          <div>
            <span style={{ color: 'var(--text-muted)' }}>Device: </span>
            <strong>{primaryPhoto.device_model || primaryPhoto.device_platform || '—'}</strong>
          </div>
          <div>
            <span style={{ color: 'var(--text-muted)' }}>GPS: </span>
            <strong>
              {primaryPhoto.gps_status === 'captured'
                ? formatCoords(primaryPhoto.latitude, primaryPhoto.longitude)
                : primaryPhoto.gps_status}
            </strong>
          </div>
          <div style={{ gridColumn: '1 / -1', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            <span style={{ color: 'var(--text-muted)' }}>SHA-256: </span>
            <span className="mono" style={{ fontSize: 11 }}>
              {primaryPhoto.sha256}
            </span>
          </div>
        </div>
      )}

      {/* Immutable Retake Audit Trail */}
      {showHistory && allPhotos.length > 0 && (
        <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>
            Retake Audit Trail (Unmodified Originals)
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {allPhotos.map((p) => (
              <div
                key={p.photo_uuid}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: 8,
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 8,
                  fontSize: 12,
                }}
              >
                <img
                  src={api.photoFileUrl(p.photo_uuid)}
                  alt=""
                  style={{ width: 52, height: 40, objectFit: 'cover', borderRadius: 5 }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span className="mono" style={{ fontSize: 11 }}>
                      {p.photo_uuid.slice(0, 8)}
                    </span>
                    {p.is_primary === 1 && (
                      <span className="badge badge-green">Primary</span>
                    )}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {formatUtcDate(p.captured_at_utc)} • {formatBytes(p.file_size_bytes)}
                  </div>
                </div>
                {p.is_primary !== 1 && onSetPrimary && (
                  <button
                    className="btn btn-secondary btn-sm"
                    title="Set as active primary photo"
                    onClick={() => onSetPrimary(p.photo_uuid)}
                  >
                    <Star size={12} />
                    Promote
                  </button>
                )}
                {onMoveToTrash && (
                  <button
                    className="btn btn-ghost btn-sm"
                    title="Move photo to Trash"
                    onClick={() => onMoveToTrash(p.photo_uuid)}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {showWebcam && (
        <WebcamCaptureModal
          leafSide={leafSide}
          onClose={() => setShowWebcam(false)}
          onCapture={(file) => {
            setShowWebcam(false);
            onUploadFile(leafSide, file);
          }}
        />
      )}
    </div>
  );
}
