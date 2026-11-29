import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive,
  Grid,
  List,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client.js';
import { SampleCard } from '../components/SampleCard.jsx';
import {
  formatUtcDate,
  getDiseaseInfo,
  SAMPLE_STATUS_META,
} from '../utils/formatters.js';

export function SamplesPage({ meta, onGlobalRefresh }) {
  const [samples, setSamples] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState('grid');
  const [selectedUuids, setSelectedUuids] = useState(new Set());
  const [notice, setNotice] = useState('');

  const [filters, setFilters] = useState({
    q: '',
    status: 'all',
    labelStatus: 'all',
    fieldLabel: 'all',
    estate: 'all',
    missingSide: 'all',
  });

  async function loadSamples(activeFilters = filters) {
    setLoading(true);
    try {
      const data = await api.listSamples(activeFilters);
      setSamples(data.samples || []);
    } catch (err) {
      setNotice(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSamples(filters);
  }, [filters]);

  function toggleSelect(uuid) {
    setSelectedUuids((prev) => {
      const next = new Set(prev);
      if (next.has(uuid)) next.delete(uuid);
      else next.add(uuid);
      return next;
    });
  }

  async function handleExportSelectedZip() {
    if (selectedUuids.size === 0) return;
    try {
      const res = await api.downloadExportZip({
        sampleUuids: [...selectedUuids],
        includeRetakeHistory: true,
      });
      setNotice(`Exported ${res.fileName} (${selectedUuids.size} samples).`);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function handleTrashSelected() {
    if (selectedUuids.size === 0) return;
    if (!window.confirm(`Move ${selectedUuids.size} selected sample(s) to Trash?`)) return;
    for (const uuid of selectedUuids) {
      await api.moveSampleToTrash(uuid);
    }
    setSelectedUuids(new Set());
    await loadSamples();
    await onGlobalRefresh?.();
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Leaf Samples Repository</h1>
          <p className="page-subtitle">
            Each card represents one physical tea leaf with paired Adaxial (Upper) and Abaxial (Lower) images.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            className={`btn btn-sm ${viewMode === 'grid' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setViewMode('grid')}
          >
            <Grid size={14} />
            Paired Cards
          </button>
          <button
            className={`btn btn-sm ${viewMode === 'table' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setViewMode('table')}
          >
            <List size={14} />
            Research Table
          </button>
          <Link to="/capture" className="btn btn-primary btn-sm">
            <Plus size={14} />
            New Leaf Sample
          </Link>
        </div>
      </div>

      {notice && <div className="banner banner-info">{notice}</div>}

      {/* Filter Bar */}
      <div className="card filter-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 220 }}>
          <Search size={16} color="var(--text-muted)" />
          <input
            className="input search-input"
            placeholder="Search code (TEA-...), estate, bush plot, collector, symptom..."
            value={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
          />
        </div>

        <select
          className="select"
          value={filters.status}
          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
        >
          <option value="all">All Statuses</option>
          {(meta?.sampleStatuses || []).map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>

        <select
          className="select"
          value={filters.fieldLabel}
          onChange={(e) => setFilters((f) => ({ ...f, fieldLabel: e.target.value }))}
        >
          <option value="all">All Disease Labels</option>
          {(meta?.diseaseClasses || []).map((d) => (
            <option key={d.key} value={d.key}>
              {d.label}
            </option>
          ))}
        </select>

        <select
          className="select"
          value={filters.estate}
          onChange={(e) => setFilters((f) => ({ ...f, estate: e.target.value }))}
        >
          <option value="all">All Estates</option>
          {(meta?.settings?.estates || []).map((est) => (
            <option key={est} value={est}>
              {est}
            </option>
          ))}
        </select>

        <select
          className="select"
          value={filters.missingSide}
          onChange={(e) => setFilters((f) => ({ ...f, missingSide: e.target.value }))}
        >
          <option value="all">Surface Completeness</option>
          <option value="any">Missing Upper or Lower</option>
          <option value="upper">Missing Upper Only</option>
          <option value="lower">Missing Lower Only</option>
        </select>
      </div>

      {/* Batch Action Bar */}
      {selectedUuids.size > 0 && (
        <div className="banner banner-info">
          <span>
            <strong>{selectedUuids.size}</strong> leaf sample(s) selected
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-primary btn-sm" onClick={handleExportSelectedZip}>
              <Archive size={14} />
              Export Selected ZIP
            </button>
            <button className="btn btn-danger btn-sm" onClick={handleTrashSelected}>
              <Trash2 size={14} />
              Move to Trash
            </button>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => setSelectedUuids(new Set())}
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="card card-padded">Loading leaf specimens...</div>
      ) : samples.length === 0 ? (
        <div className="card card-padded" style={{ textAlign: 'center', padding: 40 }}>
          <p style={{ margin: '0 0 12px', color: 'var(--text-secondary)' }}>
            No samples match the active filters.
          </p>
          <Link to="/capture" className="btn btn-primary">
            Capture or Upload First Sample
          </Link>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="samples-grid">
          {samples.map((sample) => (
            <SampleCard
              key={sample.sample_uuid}
              sample={sample}
              selected={selectedUuids.has(sample.sample_uuid)}
              onToggleSelect={toggleSelect}
            />
          ))}
        </div>
      ) : (
        <div className="card table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th></th>
                <th>Sample Code</th>
                <th>Estate &amp; Plot</th>
                <th>Upper / Lower</th>
                <th>Field Label</th>
                <th>Expert Label</th>
                <th>Status</th>
                <th>Captured</th>
              </tr>
            </thead>
            <tbody>
              {samples.map((s) => {
                const fInfo = getDiseaseInfo(s.field_label);
                const eInfo = s.expert_label ? getDiseaseInfo(s.expert_label) : null;
                const stMeta =
                  SAMPLE_STATUS_META[s.sample_status] || SAMPLE_STATUS_META.incomplete;
                return (
                  <tr key={s.sample_uuid}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selectedUuids.has(s.sample_uuid)}
                        onChange={() => toggleSelect(s.sample_uuid)}
                      />
                    </td>
                    <td>
                      <Link
                        to={`/samples/${s.sample_uuid}`}
                        className="mono"
                        style={{ fontWeight: 700, color: 'var(--brand-primary)' }}
                      >
                        {s.sample_code}
                      </Link>
                    </td>
                    <td>
                      <div><strong>{s.estate_name || '—'}</strong></div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {s.bush_plot_code || 'No plot'} • {s.region || '—'}
                      </div>
                    </td>
                    <td>
                      <span className={`badge ${s.upperPhoto ? 'badge-green' : 'badge-amber'}`} style={{ marginRight: 4 }}>
                        U:{s.upperPhoto ? '✓' : '—'}
                      </span>
                      <span className={`badge ${s.lowerPhoto ? 'badge-green' : 'badge-amber'}`}>
                        L:{s.lowerPhoto ? '✓' : '—'}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${fInfo.badgeClass}`}>{fInfo.short}</span>
                    </td>
                    <td>
                      {eInfo ? (
                        <span className="badge badge-green">{eInfo.short}</span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>Pending</span>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${stMeta.badgeClass}`}>{stMeta.label}</span>
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {formatUtcDate(s.created_at_utc)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
