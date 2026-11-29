import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Database,
  FolderOpen,
  Leaf,
  MapPin,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { api } from '../api/client.js';
import { GeoMapPlot } from '../components/GeoMapPlot.jsx';
import { formatUtcDate } from '../utils/formatters.js';

export function DashboardPage({ stats, loading, onRefresh }) {
  const [seeding, setSeeding] = useState(false);
  const [notice, setNotice] = useState('');

  async function handleSeedDemo() {
    setSeeding(true);
    setNotice('');
    try {
      const res = await api.seedDemoData();
      setNotice(`Loaded ${res.seededCount} Sri Lankan tea plantation research samples.`);
      await onRefresh();
    } catch (err) {
      setNotice(err.message);
    } finally {
      setSeeding(false);
    }
  }

  const maxFieldCount = Math.max(
    1,
    ...(stats?.diseaseBreakdown || []).map((d) => d.fieldCount),
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Tea Research Data Overview</h1>
          <p className="page-subtitle">
            Central web workbench for Sri Lankan plantation leaf datasets, paired-surface verification, and mobile ZIP synchronization.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            className="btn btn-secondary"
            onClick={onRefresh}
            disabled={loading}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
          <Link to="/review" className="btn btn-primary">
            <CheckCircle2 size={15} />
            Start Expert Review ({stats?.readyForReview || 0})
          </Link>
        </div>
      </div>

      {notice && <div className="banner banner-info">{notice}</div>}

      {(stats?.openConflicts || 0) > 0 && (
        <div className="banner banner-warn">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={18} />
            <span>
              <strong>{stats.openConflicts}</strong> ZIP merge conflict(s) awaiting manual resolution (divergent field labels or estate/plot metadata).
            </span>
          </div>
          <Link to="/packages" className="btn btn-secondary btn-sm">
            Resolve Conflicts
          </Link>
        </div>
      )}

      {stats && stats.totalSamples === 0 && (
        <div className="card card-padded" style={{ marginBottom: 20, background: 'linear-gradient(135deg, #f3faf3, #ffffff)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
            <div style={{ maxWidth: 620 }}>
              <h3 style={{ margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Leaf size={18} color="var(--brand-primary)" />
                Repository Database Ready
              </h3>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
                Import a field ZIP package exported from the <strong>TeaField Capture</strong> Android/iOS mobile app, capture specimens directly on the web, or populate realistic Sri Lankan plantation demo records to explore the workbench.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <Link to="/packages" className="btn btn-secondary">
                <Archive size={15} />
                Import Field ZIP
              </Link>
              <button
                className="btn btn-primary"
                onClick={handleSeedDemo}
                disabled={seeding}
              >
                <Sparkles size={15} />
                {seeding ? 'Generating Leaf Specimens...' : 'Load Plantation Demo Data (8 Leaves)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Active Leaf Samples</span>
          <span className="kpi-value">{stats?.totalSamples ?? 0}</span>
          <span className="kpi-meta">
            {stats?.completePairs ?? 0} paired upper+lower • {stats?.incompleteSamples ?? 0} incomplete
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Immutable Photos</span>
          <span className="kpi-value">{stats?.totalPhotos ?? 0}</span>
          <span className="kpi-meta">
            From {stats?.contributingDevices ?? 0} unique field/web device(s)
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Verified Ground Truth</span>
          <span className="kpi-value" style={{ color: 'var(--brand-primary)' }}>
            {stats?.verifiedCount ?? 0}
          </span>
          <span className="kpi-meta">
            {stats?.readyForReview ?? 0} ready in pathologist queue
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Needs Recheck / Trash</span>
          <span className="kpi-value">{stats?.needsRecheckCount ?? 0}</span>
          <span className="kpi-meta">
            {stats?.trashedSamples ?? 0} sample(s) currently in Trash
          </span>
        </div>
      </div>

      {/* Main Analytics Grid */}
      <div className="dashboard-grid">
        {/* Disease Class Breakdown */}
        <div className="card card-padded">
          <div className="card-header">
            <h3 className="card-title">
              <Database size={16} />
              Disease Class Distribution (Field vs Expert)
            </h3>
            <Link to="/samples" className="btn btn-ghost btn-sm">
              View All
            </Link>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {(stats?.diseaseBreakdown || []).map((d) => (
              <div key={d.key} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                  <span style={{ fontWeight: 500 }}>{d.label}</span>
                  <span className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    Field: <strong>{d.fieldCount}</strong> • Expert: <strong>{d.expertCount}</strong>
                  </span>
                </div>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{
                      width: `${Math.round((d.fieldCount / maxFieldCount) * 100)}%`,
                      background: d.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Geo Plot */}
        <div className="card card-padded">
          <div className="card-header">
            <h3 className="card-title">
              <MapPin size={16} />
              Sri Lanka Estate GPS Coverage
            </h3>
          </div>
          <GeoMapPlot points={stats?.gpsPoints || []} />
        </div>
      </div>

      {/* Bottom Row: Estate Coverage + Recent Imports */}
      <div className="dashboard-grid">
        <div className="card card-padded">
          <div className="card-header">
            <h3 className="card-title">
              <FolderOpen size={16} />
              Plantation &amp; TRI Station Breakdown
            </h3>
          </div>
          {(stats?.estateBreakdown || []).length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              No estate data recorded yet.
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Estate / Station</th>
                    <th>Region</th>
                    <th>Samples</th>
                    <th>Verified</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.estateBreakdown.map((row) => (
                    <tr key={row.estate}>
                      <td><strong>{row.estate}</strong></td>
                      <td>{row.region}</td>
                      <td>{row.total}</td>
                      <td>
                        <span className="badge badge-green">{row.verified}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card card-padded">
          <div className="card-header">
            <h3 className="card-title">
              <Archive size={16} />
              Recent Mobile ZIP Merges
            </h3>
            <Link to="/packages" className="btn btn-ghost btn-sm">
              Import / Export
            </Link>
          </div>
          {(stats?.recentImports || []).length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              No mobile research ZIP packages have been imported yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {stats.recentImports.map((imp) => (
                <div
                  key={imp.import_id}
                  style={{
                    padding: '10px 12px',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <strong className="mono">{imp.package_name}</strong>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {formatUtcDate(imp.imported_at_utc)}
                    </span>
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>{imp.result_summary}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
