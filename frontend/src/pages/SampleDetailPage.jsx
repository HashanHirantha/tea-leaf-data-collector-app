import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  MapPin,
  QrCode,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api/client.js';
import { PhotoSlotPanel } from '../components/PhotoSlotPanel.jsx';
import { QrPairingModal } from '../components/QrPairingModal.jsx';
import {
  formatCoords,
  formatUtcDate,
  getDiseaseInfo,
  LABEL_STATUS_META,
  SAMPLE_STATUS_META,
} from '../utils/formatters.js';

export function SampleDetailPage({ meta, onGlobalRefresh }) {
  const { uuid } = useParams();
  const navigate = useNavigate();

  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [qrPayload, setQrPayload] = useState(null);
  const [lightboxPhoto, setLightboxPhoto] = useState(null);

  const [form, setForm] = useState({});
  const [reviewForm, setReviewForm] = useState({
    expert_label: 'healthy',
    label_status: 'confirmed',
    expert_reviewer_code: 'PATH-01',
    mark_needs_recheck: false,
  });

  async function loadDetail() {
    setLoading(true);
    setError('');
    try {
      const data = await api.getSampleDetail(uuid);
      setDetail(data);
      const s = data.sample;
      setForm({
        estate_name: s.estate_name || '',
        region: s.region || '',
        district: s.district || '',
        bush_plot_code: s.bush_plot_code || '',
        collector_code: s.collector_code || '',
        field_label: s.field_label || 'not_sure',
        severity: s.severity ?? '',
        symptom_notes: s.symptom_notes || '',
        other_notes: s.other_notes || '',
      });
      setReviewForm({
        expert_label: s.expert_label || s.field_label || 'not_sure',
        label_status:
          s.label_status === 'pending' ? 'confirmed' : s.label_status,
        expert_reviewer_code:
          s.expert_reviewer_code || meta?.settings?.reviewerCode || 'PATH-01',
        mark_needs_recheck: s.sample_status === 'needs_recheck',
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDetail();
  }, [uuid]);

  async function handleSaveMetadata(e) {
    e.preventDefault();
    setBusy(true);
    setNotice('');
    try {
      await api.updateSample(uuid, {
        ...form,
        severity: form.severity === '' ? null : Number(form.severity),
      });
      await loadDetail();
      await onGlobalRefresh?.();
      setNotice('Sample metadata saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadPhoto(leafSide, file) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.uploadSamplePhoto(uuid, { leafSide, file });
      await loadDetail();
      await onGlobalRefresh?.();
      setNotice(`Uploaded ${leafSide} surface image.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSetPrimary(photoUuid) {
    setBusy(true);
    try {
      await api.setPrimaryPhoto(photoUuid);
      await loadDetail();
      await onGlobalRefresh?.();
    } finally {
      setBusy(false);
    }
  }

  async function handleTrashPhoto(photoUuid) {
    if (!window.confirm('Move this photo to Trash? The paired sample remains active.')) return;
    setBusy(true);
    try {
      await api.movePhotoToTrash(photoUuid);
      await loadDetail();
      await onGlobalRefresh?.();
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitReview(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.submitExpertReview(uuid, reviewForm);
      await loadDetail();
      await onGlobalRefresh?.();
      setNotice('Expert verification recorded (provisional field label preserved).');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleShowQr() {
    const res = await api.getSampleQr(uuid);
    setQrPayload(res.payload);
  }

  async function handleMoveSampleToTrash() {
    if (
      !window.confirm(
        `Move sample ${detail.sample.sample_code} and all linked upper/lower photos to Trash?`,
      )
    ) {
      return;
    }
    await api.moveSampleToTrash(uuid);
    await onGlobalRefresh?.();
    navigate('/samples');
  }

  if (loading) return <div className="card card-padded">Loading specimen...</div>;
  if (error && !detail) return <div className="banner banner-error">{error}</div>;
  if (!detail) return null;

  const { sample } = detail;
  const stMeta =
    SAMPLE_STATUS_META[sample.sample_status] || SAMPLE_STATUS_META.incomplete;
  const lblMeta =
    LABEL_STATUS_META[sample.label_status] || LABEL_STATUS_META.pending;
  const fieldDisease = getDiseaseInfo(sample.field_label);

  return (
    <div>
      <div className="page-header">
        <div>
          <Link
            to="/samples"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 13,
              color: 'var(--text-secondary)',
              marginBottom: 8,
            }}
          >
            <ArrowLeft size={14} />
            Back to Samples
          </Link>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span className="mono">{sample.sample_code}</span>
            <span className={`badge ${stMeta.badgeClass}`}>{stMeta.label}</span>
            <span className={`badge ${lblMeta.badgeClass}`}>{lblMeta.label}</span>
          </h1>
          <p className="page-subtitle">
            UUID: <span className="mono">{sample.sample_uuid}</span> • Created{' '}
            {formatUtcDate(sample.created_at_utc)}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" onClick={handleShowQr}>
            <QrCode size={15} />
            Show Pairing QR
          </button>
          <button className="btn btn-danger" onClick={handleMoveSampleToTrash}>
            <Trash2 size={15} />
            Move to Trash
          </button>
        </div>
      </div>

      {notice && <div className="banner banner-info">{notice}</div>}
      {error && <div className="banner banner-error">{error}</div>}

      {/* Paired Physical Leaf Surface Viewer */}
      <div className="paired-grid" style={{ marginBottom: 20 }}>
        <PhotoSlotPanel
          leafSide="upper"
          primaryPhoto={detail.primaryUpper}
          allPhotos={detail.upperPhotos}
          onUploadFile={handleUploadPhoto}
          onSetPrimary={handleSetPrimary}
          onMoveToTrash={handleTrashPhoto}
          onOpenLightbox={setLightboxPhoto}
          busy={busy}
        />
        <PhotoSlotPanel
          leafSide="lower"
          primaryPhoto={detail.primaryLower}
          allPhotos={detail.lowerPhotos}
          onUploadFile={handleUploadPhoto}
          onSetPrimary={handleSetPrimary}
          onMoveToTrash={handleTrashPhoto}
          onOpenLightbox={setLightboxPhoto}
          busy={busy}
        />
      </div>

      <div className="dashboard-grid">
        {/* Field Metadata Form */}
        <form className="card card-padded" onSubmit={handleSaveMetadata}>
          <div className="card-header">
            <h3 className="card-title">Field Collection Metadata</h3>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <MapPin size={13} />
              {sample.sample_gps_status === 'captured'
                ? formatCoords(sample.sample_latitude, sample.sample_longitude)
                : `GPS: ${sample.sample_gps_status}`}
            </span>
          </div>

          <div className="paired-grid" style={{ gap: 12, marginBottom: 14 }}>
            <div className="field">
              <label>Estate / Research Plot</label>
              <select
                className="select"
                value={form.estate_name}
                onChange={(e) => setForm((f) => ({ ...f, estate_name: e.target.value }))}
              >
                <option value="">-- Select Estate --</option>
                {(meta?.settings?.estates || []).map((est) => (
                  <option key={est} value={est}>
                    {est}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>Agro-Climatic Region</label>
              <select
                className="select"
                value={form.region}
                onChange={(e) => setForm((f) => ({ ...f, region: e.target.value }))}
              >
                <option value="">-- Select Region --</option>
                {(meta?.settings?.regions || []).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>District</label>
              <select
                className="select"
                value={form.district}
                onChange={(e) => setForm((f) => ({ ...f, district: e.target.value }))}
              >
                <option value="">-- Select District --</option>
                {(meta?.settings?.districts || []).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>Bush / Plot Code</label>
              <input
                className="input"
                value={form.bush_plot_code}
                onChange={(e) => setForm((f) => ({ ...f, bush_plot_code: e.target.value }))}
                placeholder="e.g., PED-BLK-A04"
              />
            </div>

            <div className="field">
              <label>Provisional Field Label</label>
              <select
                className="select"
                value={form.field_label}
                onChange={(e) => setForm((f) => ({ ...f, field_label: e.target.value }))}
              >
                {(meta?.diseaseClasses || []).map((dc) => (
                  <option key={dc.key} value={dc.key}>
                    {dc.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>Severity Score (1–5)</label>
              <select
                className="select"
                value={form.severity}
                onChange={(e) => setForm((f) => ({ ...f, severity: e.target.value }))}
              >
                <option value="">Unrated</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? '(Mild / Control)' : n === 5 ? '(Severe)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field" style={{ marginBottom: 12 }}>
            <label>Collector Code</label>
            <input
              className="input"
              value={form.collector_code}
              onChange={(e) => setForm((f) => ({ ...f, collector_code: e.target.value }))}
            />
          </div>

          <div className="field" style={{ marginBottom: 14 }}>
            <label>Symptom Notes</label>
            <textarea
              className="textarea"
              rows={3}
              value={form.symptom_notes}
              onChange={(e) => setForm((f) => ({ ...f, symptom_notes: e.target.value }))}
            />
          </div>

          <button className="btn btn-primary" disabled={busy}>
            <Save size={15} />
            Save Field Metadata
          </button>
        </form>

        {/* Expert Pathologist Ground-Truth Verification */}
        <form className="card card-padded" onSubmit={handleSubmitReview}>
          <div className="card-header">
            <h3 className="card-title">
              <ShieldCheck size={17} color="var(--brand-primary)" />
              Expert Pathologist Verification
            </h3>
          </div>

          <div className="banner banner-info" style={{ marginBottom: 14 }}>
            <div>
              <strong>Preserved Field Label:</strong>{' '}
              <span className={`badge ${fieldDisease.badgeClass}`}>
                {fieldDisease.label}
              </span>
              <div style={{ fontSize: 11, marginTop: 4 }}>
                Submitting an expert label never overwrites the collector&apos;s provisional field label.
              </div>
            </div>
          </div>

          <div className="field" style={{ marginBottom: 12 }}>
            <label>Expert-Confirmed Ground Truth Label</label>
            <select
              className="select"
              value={reviewForm.expert_label}
              onChange={(e) => {
                const next = e.target.value;
                setReviewForm((r) => ({
                  ...r,
                  expert_label: next,
                  label_status:
                    next === sample.field_label
                      ? 'confirmed'
                      : 'rejected_or_relabelled',
                }));
              }}
            >
              {(meta?.diseaseClasses || []).map((dc) => (
                <option key={dc.key} value={dc.key}>
                  {dc.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field" style={{ marginBottom: 12 }}>
            <label>Verification Status</label>
            <select
              className="select"
              value={reviewForm.label_status}
              onChange={(e) =>
                setReviewForm((r) => ({ ...r, label_status: e.target.value }))
              }
            >
              <option value="confirmed">Confirmed (matches field label)</option>
              <option value="rejected_or_relabelled">
                Rejected / Relabelled by expert
              </option>
              <option value="pending">Pending further inspection</option>
            </select>
          </div>

          <div className="field" style={{ marginBottom: 12 }}>
            <label>Reviewer Code</label>
            <input
              className="input"
              value={reviewForm.expert_reviewer_code}
              onChange={(e) =>
                setReviewForm((r) => ({
                  ...r,
                  expert_reviewer_code: e.target.value,
                }))
              }
              placeholder="e.g., PATH-01"
            />
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 16, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={reviewForm.mark_needs_recheck}
              onChange={(e) =>
                setReviewForm((r) => ({
                  ...r,
                  mark_needs_recheck: e.target.checked,
                }))
              }
            />
            Request recheck / additional field photograph
          </label>

          {sample.expert_reviewed_at_utc && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>
              Last reviewed {formatUtcDate(sample.expert_reviewed_at_utc)} by{' '}
              <strong>{sample.expert_reviewer_code}</strong>
            </div>
          )}

          <button className="btn btn-primary" disabled={busy}>
            <CheckCircle2 size={15} />
            Save Expert Verification
          </button>
        </form>
      </div>

      {/* Dual-Surface Side-by-Side Comparison Lightbox */}
      {lightboxPhoto && (
        <div className="modal-backdrop" onClick={() => setLightboxPhoto(null)}>
          <div
            className="modal-card modal-card-wide"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="card-header">
              <h3 className="card-title">
                Dual-Surface High-Res Inspector — {sample.sample_code}
              </h3>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setLightboxPhoto(null)}
              >
                <X size={15} />
                Close
              </button>
            </div>

            <div className="paired-grid">
              {[
                { label: 'Upper Surface (Adaxial)', p: detail.primaryUpper },
                { label: 'Lower Surface (Abaxial)', p: detail.primaryLower },
              ].map((slot) => (
                <div key={slot.label} style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
                    {slot.label}
                  </div>
                  {slot.p ? (
                    <img
                      src={api.photoFileUrl(slot.p.photo_uuid)}
                      alt={slot.label}
                      style={{
                        width: '100%',
                        maxHeight: '64vh',
                        objectFit: 'contain',
                        borderRadius: 8,
                        background: '#050705',
                      }}
                    />
                  ) : (
                    <div style={{ padding: 60, border: '1px dashed #405044', borderRadius: 8 }}>
                      No image captured for {slot.label}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <QrPairingModal payload={qrPayload} onClose={() => setQrPayload(null)} />
    </div>
  );
}
