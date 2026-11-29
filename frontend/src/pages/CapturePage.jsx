import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Check, LocateFixed, Upload } from 'lucide-react';
import { api } from '../api/client.js';
import { WebcamCaptureModal } from '../components/WebcamCaptureModal.jsx';

export function CapturePage({ meta, onGlobalRefresh }) {
  const navigate = useNavigate();
  const upperInputRef = useRef(null);
  const lowerInputRef = useRef(null);

  const [upperFile, setUpperFile] = useState(null);
  const [lowerFile, setLowerFile] = useState(null);
  const [upperPreview, setUpperPreview] = useState('');
  const [lowerPreview, setLowerPreview] = useState('');
  const [webcamSide, setWebcamSide] = useState(null);

  const [submitting, setSubmitting] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    estate_name: meta?.settings?.estates?.[0] || '',
    region: meta?.settings?.regions?.[0] || '',
    district: meta?.settings?.districts?.[0] || '',
    bush_plot_code: '',
    collector_code: meta?.settings?.collectorCode || 'WEB-LAB-01',
    field_label: 'not_sure',
    severity: '',
    symptom_notes: '',
    sample_latitude: '',
    sample_longitude: '',
    sample_gps_accuracy_m: '',
    sample_gps_status: 'not_requested',
  });

  function selectFile(side, file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    if (side === 'upper') {
      if (upperPreview) URL.revokeObjectURL(upperPreview);
      setUpperFile(file);
      setUpperPreview(url);
    } else {
      if (lowerPreview) URL.revokeObjectURL(lowerPreview);
      setLowerFile(file);
      setLowerPreview(url);
    }
  }

  function handleGetBrowserGps() {
    if (!navigator.geolocation) {
      setForm((f) => ({ ...f, sample_gps_status: 'unavailable' }));
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        const { latitude, longitude, accuracy } = pos.coords;
        if (latitude === 0 && longitude === 0) {
          setForm((f) => ({ ...f, sample_gps_status: 'unavailable' }));
          return;
        }
        setForm((f) => ({
          ...f,
          sample_latitude: latitude.toFixed(6),
          sample_longitude: longitude.toFixed(6),
          sample_gps_accuracy_m: accuracy.toFixed(1),
          sample_gps_status: 'captured',
        }));
      },
      (err) => {
        setGpsLoading(false);
        const status =
          err.code === 1
            ? 'permission_denied'
            : err.code === 3
              ? 'timeout'
              : 'unavailable';
        setForm((f) => ({ ...f, sample_gps_status: status }));
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const { sample } = await api.createSample({
        ...form,
        severity: form.severity === '' ? null : Number(form.severity),
      });

      const gpsMeta = {
        latitude: form.sample_latitude,
        longitude: form.sample_longitude,
        gps_accuracy_m: form.sample_gps_accuracy_m,
        gps_status: form.sample_gps_status,
      };

      if (upperFile) {
        await api.uploadSamplePhoto(sample.sample_uuid, {
          leafSide: 'upper',
          file: upperFile,
          metadata: gpsMeta,
        });
      }
      if (lowerFile) {
        await api.uploadSamplePhoto(sample.sample_uuid, {
          leafSide: 'lower',
          file: lowerFile,
          metadata: gpsMeta,
        });
      }

      await onGlobalRefresh?.();
      navigate(`/samples/${sample.sample_uuid}`);
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Web Paired Leaf Capture &amp; Upload</h1>
          <p className="page-subtitle">
            Register one physical leaf and attach both Upper (Adaxial) and Lower (Abaxial) surface images on the same screen.
          </p>
        </div>
      </div>

      {error && <div className="banner banner-error">{error}</div>}

      <form onSubmit={handleSubmit}>
        {/* Dual Photo Capture Slots */}
        <div className="paired-grid" style={{ marginBottom: 20 }}>
          {[
            {
              side: 'upper',
              title: '1. Upper Surface (Adaxial)',
              file: upperFile,
              preview: upperPreview,
              ref: upperInputRef,
            },
            {
              side: 'lower',
              title: '2. Lower Surface (Abaxial)',
              file: lowerFile,
              preview: lowerPreview,
              ref: lowerInputRef,
            },
          ].map((slot) => (
            <div key={slot.side} className="card card-padded">
              <div className="card-header">
                <h3 className="card-title">{slot.title}</h3>
                <span className={`badge ${slot.file ? 'badge-green' : 'badge-slate'}`}>
                  {slot.file ? 'Ready' : 'Optional / Add Later'}
                </span>
              </div>

              <div
                className={`thumb-slot ${slot.preview ? 'filled' : ''}`}
                style={{ aspectRatio: '16 / 10', marginBottom: 12 }}
              >
                {slot.preview ? (
                  <img
                    src={slot.preview}
                    alt={slot.title}
                    style={{ objectFit: 'contain' }}
                  />
                ) : (
                  <div style={{ textAlign: 'center', padding: 16 }}>
                    <Camera size={26} style={{ opacity: 0.4 }} />
                    <div style={{ marginTop: 4 }}>No {slot.side} image selected</div>
                  </div>
                )}
              </div>

              <input
                ref={slot.ref}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  selectFile(slot.side, e.target.files?.[0]);
                  e.target.value = '';
                }}
              />

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => slot.ref.current?.click()}
                >
                  <Upload size={14} />
                  Choose Image
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setWebcamSide(slot.side)}
                >
                  <Camera size={14} />
                  Use Webcam
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Metadata & Labels */}
        <div className="card card-padded">
          <div className="card-header">
            <h3 className="card-title">3. Location &amp; Provisional Field Label</h3>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleGetBrowserGps}
              disabled={gpsLoading}
            >
              <LocateFixed size={14} />
              {gpsLoading ? 'Locating...' : 'Capture Browser GPS'}
            </button>
          </div>

          <div className="paired-grid" style={{ gap: 14, marginBottom: 14 }}>
            <div className="field">
              <label>Estate / Research Station</label>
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
                placeholder="e.g., PED-BLK-A04"
                value={form.bush_plot_code}
                onChange={(e) =>
                  setForm((f) => ({ ...f, bush_plot_code: e.target.value }))
                }
              />
            </div>

            <div className="field">
              <label>Provisional Field Disease Label</label>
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
              <label>Severity (1–5)</label>
              <select
                className="select"
                value={form.severity}
                onChange={(e) => setForm((f) => ({ ...f, severity: e.target.value }))}
              >
                <option value="">Unrated</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>Latitude / Longitude (Optional)</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input mono"
                  placeholder="Lat (e.g. 6.9688)"
                  value={form.sample_latitude}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, sample_latitude: e.target.value }))
                  }
                />
                <input
                  className="input mono"
                  placeholder="Lon (e.g. 80.7852)"
                  value={form.sample_longitude}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, sample_longitude: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className="field">
              <label>Collector Code</label>
              <input
                className="input"
                value={form.collector_code}
                onChange={(e) =>
                  setForm((f) => ({ ...f, collector_code: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="field" style={{ marginBottom: 18 }}>
            <label>Symptom Observations &amp; Field Notes</label>
            <textarea
              className="textarea"
              rows={2}
              placeholder="Describe lesion translucency, spore color, margin necrosis, shade conditions..."
              value={form.symptom_notes}
              onChange={(e) =>
                setForm((f) => ({ ...f, symptom_notes: e.target.value }))
              }
            />
          </div>

          <button className="btn btn-primary" disabled={submitting}>
            <Check size={15} />
            {submitting ? 'Saving Sample & Computing SHA-256...' : 'Create Paired Leaf Sample'}
          </button>
        </div>
      </form>

      {webcamSide && (
        <WebcamCaptureModal
          leafSide={webcamSide}
          onClose={() => setWebcamSide(null)}
          onCapture={(file) => {
            selectFile(webcamSide, file);
            setWebcamSide(null);
          }}
        />
      )}
    </div>
  );
}
