import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronRight,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../api/client.js';
import { getDiseaseInfo, SAMPLE_STATUS_META } from '../utils/formatters.js';

export function ReviewQueuePage({ meta, onGlobalRefresh }) {
  const [queue, setQueue] = useState([]);
  const [activeUuid, setActiveUuid] = useState('');
  const [detail, setDetail] = useState(null);
  const [scope, setScope] = useState('pending_queue');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const [reviewForm, setReviewForm] = useState({
    expert_label: 'not_sure',
    label_status: 'confirmed',
    expert_reviewer_code: meta?.settings?.reviewerCode || 'PATH-01',
    mark_needs_recheck: false,
  });

  async function loadQueue() {
    const data = await api.listSamples();
    const all = data.samples || [];
    const filtered =
      scope === 'pending_queue'
        ? all.filter(
            (s) =>
              s.sample_status === 'ready_for_review' ||
              s.sample_status === 'needs_recheck' ||
              s.label_status === 'pending',
          )
        : all;

    setQueue(filtered);
    if (filtered.length > 0 && !filtered.some((s) => s.sample_uuid === activeUuid)) {
      setActiveUuid(filtered[0].sample_uuid);
    } else if (filtered.length === 0) {
      setActiveUuid('');
      setDetail(null);
    }
  }

  useEffect(() => {
    loadQueue();
  }, [scope]);

  useEffect(() => {
    if (!activeUuid) return;
    api.getSampleDetail(activeUuid).then((d) => {
      setDetail(d);
      setReviewForm((prev) => ({
        ...prev,
        expert_label: d.sample.expert_label || d.sample.field_label || 'not_sure',
        label_status:
          d.sample.label_status === 'pending' ? 'confirmed' : d.sample.label_status,
        expert_reviewer_code:
          d.sample.expert_reviewer_code ||
          prev.expert_reviewer_code ||
          meta?.settings?.reviewerCode ||
          'PATH-01',
        mark_needs_recheck: false,
      }));
    });
  }, [activeUuid]);

  async function submitAndAdvance(override = {}) {
    if (!detail) return;
    setSaving(true);
    setNotice('');
    try {
      const payload = { ...reviewForm, ...override };
      await api.submitExpertReview(detail.sample.sample_uuid, payload);
      await onGlobalRefresh?.();
      setNotice(`Saved review for ${detail.sample.sample_code}.`);

      const currentIdx = queue.findIndex(
        (q) => q.sample_uuid === detail.sample.sample_uuid,
      );
      const nextItem = queue[currentIdx + 1] || queue[0];
      await loadQueue();
      if (nextItem && nextItem.sample_uuid !== detail.sample.sample_uuid) {
        setActiveUuid(nextItem.sample_uuid);
      }
    } finally {
      setSaving(false);
    }
  }

  const activeSample = detail?.sample;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Expert Pathologist Verification Workbench</h1>
          <p className="page-subtitle">
            Inspect paired adaxial &amp; abaxial surfaces side-by-side and record ground-truth labels without altering field labels.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className={`btn btn-sm ${scope === 'pending_queue' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setScope('pending_queue')}
          >
            Pending Queue
          </button>
          <button
            className={`btn btn-sm ${scope === 'all' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setScope('all')}
          >
            All Active Samples
          </button>
        </div>
      </div>

      {notice && <div className="banner banner-info">{notice}</div>}

      {queue.length === 0 ? (
        <div className="card card-padded" style={{ textAlign: 'center', padding: 48 }}>
          <CheckCircle2 size={36} color="var(--brand-primary)" style={{ marginBottom: 8 }} />
          <h3 style={{ margin: '0 0 6px' }}>All Pending Samples Verified!</h3>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13 }}>
            Switch to <strong>All Active Samples</strong> to audit previously reviewed specimens, or export the verified dataset for ML training.
          </p>
        </div>
      ) : (
        <div className="review-workbench">
          {/* Left Queue Rail */}
          <div className="card" style={{ maxHeight: '74vh', overflowY: 'auto' }}>
            <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--border-subtle)', fontSize: 12, fontWeight: 700 }}>
              Queue ({queue.length})
            </div>
            {queue.map((item) => {
              const isSelected = item.sample_uuid === activeUuid;
              const info = getDiseaseInfo(item.field_label);
              const st =
                SAMPLE_STATUS_META[item.sample_status] || SAMPLE_STATUS_META.incomplete;
              return (
                <button
                  key={item.sample_uuid}
                  onClick={() => setActiveUuid(item.sample_uuid)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    background: isSelected ? 'var(--brand-primary-soft)' : 'transparent',
                    border: 'none',
                    borderBottom: '1px solid var(--border-subtle)',
                    padding: '11px 14px',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="mono" style={{ fontSize: 12, fontWeight: 700 }}>
                      {item.sample_code}
                    </span>
                    <span className={`badge ${st.badgeClass}`}>{st.label}</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {item.estate_name || 'No estate'} • Field: {info.short}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Center Dark Side-by-Side Image Comparator */}
          <div className="inspector-canvas">
            {activeSample ? (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <div>
                    <span className="mono" style={{ fontWeight: 700, fontSize: 15 }}>
                      {activeSample.sample_code}
                    </span>
                    <span style={{ marginLeft: 10, fontSize: 12, color: 'var(--text-on-dark-muted)' }}>
                      {activeSample.estate_name || 'Unassigned Estate'} ({activeSample.bush_plot_code || 'No plot'})
                    </span>
                  </div>
                  <Link
                    to={`/samples/${activeSample.sample_uuid}`}
                    className="btn btn-secondary btn-sm"
                  >
                    Full Detail
                    <ChevronRight size={14} />
                  </Link>
                </div>

                <div className="paired-grid">
                  {[
                    { label: 'Upper Surface (Adaxial)', p: detail.primaryUpper },
                    { label: 'Lower Surface (Abaxial)', p: detail.primaryLower },
                  ].map((s) => (
                    <div key={s.label}>
                      <div style={{ fontSize: 12, color: 'var(--text-on-dark-muted)', marginBottom: 6 }}>
                        {s.label}
                      </div>
                      <div
                        style={{
                          aspectRatio: '4 / 3',
                          background: '#050806',
                          borderRadius: 8,
                          border: '1px solid #243328',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          overflow: 'hidden',
                        }}
                      >
                        {s.p ? (
                          <img
                            src={api.photoFileUrl(s.p.photo_uuid)}
                            alt={s.label}
                            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                          />
                        ) : (
                          <span style={{ color: '#6b7d70', fontSize: 12 }}>
                            Missing {s.label}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {activeSample.symptom_notes && (
                  <div
                    style={{
                      marginTop: 12,
                      padding: 10,
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.06)',
                      fontSize: 12,
                    }}
                  >
                    <strong>Collector Symptom Notes:</strong> {activeSample.symptom_notes}
                  </div>
                )}
              </>
            ) : null}
          </div>

          {/* Right Decision Panel */}
          {activeSample && (
            <div className="card card-padded">
              <h3 className="card-title" style={{ marginBottom: 12 }}>
                <ShieldCheck size={17} color="var(--brand-primary)" />
                Pathologist Decision
              </h3>

              <div style={{ marginBottom: 14, padding: 10, background: 'var(--bg-surface-muted)', borderRadius: 8, fontSize: 12 }}>
                <div style={{ color: 'var(--text-muted)' }}>Provisional Field Label (Preserved):</div>
                <strong style={{ fontSize: 14 }}>
                  {getDiseaseInfo(activeSample.field_label).label}
                </strong>
                {activeSample.severity && (
                  <div style={{ marginTop: 4 }}>Reported severity: {activeSample.severity}/5</div>
                )}
              </div>

              <div className="field" style={{ marginBottom: 12 }}>
                <label>Confirmed Ground-Truth Disease Class</label>
                <select
                  className="select"
                  value={reviewForm.expert_label}
                  onChange={(e) => {
                    const next = e.target.value;
                    setReviewForm((r) => ({
                      ...r,
                      expert_label: next,
                      label_status:
                        next === activeSample.field_label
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
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
                <button
                  className="btn btn-primary"
                  disabled={saving}
                  onClick={() =>
                    submitAndAdvance({
                      expert_label: activeSample.field_label,
                      label_status: 'confirmed',
                      mark_needs_recheck: false,
                    })
                  }
                >
                  <CheckCircle2 size={15} />
                  Confirm Field Label &amp; Next
                </button>

                <button
                  className="btn btn-secondary"
                  disabled={saving}
                  onClick={() => submitAndAdvance({ mark_needs_recheck: false })}
                >
                  Save Selected Label ({getDiseaseInfo(reviewForm.expert_label).short}) &amp; Next
                </button>

                <button
                  className="btn btn-ghost"
                  style={{ color: '#b45309' }}
                  disabled={saving}
                  onClick={() => submitAndAdvance({ mark_needs_recheck: true })}
                >
                  <RotateCcw size={14} />
                  Flag as Needs Recheck
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
