import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  History,
  Shield,
} from 'lucide-react';
import { api } from '../api/client.js';
import {
  formatBytes,
  formatUtcDate,
  getDiseaseInfo,
} from '../utils/formatters.js';

export function PackagesPage({ onGlobalRefresh }) {
  const fileInputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [imports, setImports] = useState([]);
  const [conflicts, setConflicts] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [exportNotice, setExportNotice] = useState('');

  const [exportOpts, setExportOpts] = useState({
    scope: 'all',
    omitGps: false,
    includeRetakeHistory: true,
  });

  async function loadAuditData() {
    const [impData, confData] = await Promise.all([
      api.listImports(),
      api.listConflicts(),
    ]);
    setImports(impData.imports || []);
    setConflicts(confData.conflicts || []);
  }

  useEffect(() => {
    loadAuditData();
  }, []);

  async function handleInspectFile(file) {
    if (!file) return;
    setSelectedFile(file);
    setImportResult(null);
    setError('');
    setBusy(true);
    try {
      const data = await api.inspectZipPackage(file);
      setPreview(data.preview);
    } catch (err) {
      setPreview(null);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRunImport() {
    if (!selectedFile) return;
    setBusy(true);
    setError('');
    try {
      const data = await api.importZipPackage(selectedFile);
      setImportResult(data.result);
      await loadAuditData();
      await onGlobalRefresh?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleResolveConflict(conflictId, choice) {
    await api.resolveConflict(conflictId, { choice });
    await loadAuditData();
    await onGlobalRefresh?.();
  }

  async function handleDownloadZip() {
    setBusy(true);
    setExportNotice('');
    setError('');
    try {
      const res = await api.downloadExportZip(exportOpts);
      setExportNotice(
        `Downloaded ${res.fileName} (${formatBytes(res.sizeBytes)}) • SHA-256: ${res.sha256.slice(0, 16)}...`,
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadCsv(type) {
    setBusy(true);
    setExportNotice('');
    setError('');
    try {
      const res = await api.downloadExportCsv({
        type,
        scope: exportOpts.scope,
        omitGps: exportOpts.omitGps,
      });
      setExportNotice(`Downloaded ${res.fileName} (${formatBytes(res.sizeBytes)}).`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Research ZIP Merge &amp; Dataset Export</h1>
          <p className="page-subtitle">
            100% compatible with the TeaField Capture Android/iOS archive specification (SHA-256 checksums, path traversal checks, and 21-column CSVs).
          </p>
        </div>
      </div>

      {error && <div className="banner banner-error">{error}</div>}
      {exportNotice && <div className="banner banner-info">{exportNotice}</div>}

      <div className="dashboard-grid">
        {/* IMPORT SECTION */}
        <div className="card card-padded">
          <div className="card-header">
            <h3 className="card-title">
              <FileUp size={17} />
              Import Field Collector ZIP Package
            </h3>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,application/zip"
            hidden
            onChange={(e) => {
              handleInspectFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          <div
            className="dropzone"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleInspectFile(e.dataTransfer.files?.[0]);
            }}
          >
            <Archive size={28} color="var(--brand-primary)" />
            <div style={{ fontWeight: 700, marginTop: 8 }}>
              Click or drag a TeaField `.zip` package here
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
              Verifies `checksums.sha256`, deduplicates photos, and merges paired leaf sides by `sample_uuid`.
            </div>
          </div>

          {preview && (
            <div
              style={{
                marginTop: 14,
                padding: 14,
                border: '1px solid var(--border-subtle)',
                borderRadius: 8,
                fontSize: 13,
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: 6 }}>
                Preview: <span className="mono">{preview.fileName}</span>
              </div>
              <div>
                Project: <strong>{preview.manifest.project_code}</strong>{' '}
                {preview.projectMatches ? (
                  <span className="badge badge-green">Matches Workspace</span>
                ) : (
                  <span className="badge badge-red">
                    Mismatch (Expected {preview.currentProjectCode})
                  </span>
                )}
              </div>
              <div>
                Device ID: <span className="mono">{preview.manifest.export_device_id}</span>
              </div>
              <div>
                Exported: {formatUtcDate(preview.manifest.export_time_utc)} •{' '}
                <strong>{preview.manifest.sample_count}</strong> samples,{' '}
                <strong>{preview.manifest.photo_count}</strong> photos
              </div>

              <button
                className="btn btn-primary"
                style={{ marginTop: 12 }}
                disabled={busy || !preview.projectMatches}
                onClick={handleRunImport}
              >
                <CheckCircle2 size={15} />
                {busy ? 'Verifying Checksums & Merging...' : 'Verify SHA-256 & Merge Package'}
              </button>
            </div>
          )}

          {importResult && (
            <div className="banner banner-info" style={{ marginTop: 14, flexDirection: 'column', alignItems: 'flex-start' }}>
              <strong>Import Complete</strong>
              <span>{importResult.summary}</span>
            </div>
          )}
        </div>

        {/* EXPORT SECTION */}
        <div className="card card-padded">
          <div className="card-header">
            <h3 className="card-title">
              <Download size={17} />
              Export Research Package &amp; ML Datasets
            </h3>
          </div>

          <div className="field" style={{ marginBottom: 14 }}>
            <label>Sample Scope Filter</label>
            <select
              className="select"
              value={exportOpts.scope}
              onChange={(e) =>
                setExportOpts((o) => ({ ...o, scope: e.target.value }))
              }
            >
              <option value="all">All Active Samples</option>
              <option value="ready_or_verified">
                Complete Samples (Ready for Review + Verified)
              </option>
              <option value="verified_only">
                Expert-Verified Ground Truth Only (Recommended for DL Training)
              </option>
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={exportOpts.omitGps}
                onChange={(e) =>
                  setExportOpts((o) => ({ ...o, omitGps: e.target.checked }))
                }
              />
              <Shield size={14} color="var(--brand-primary)" />
              <strong>Omit GPS coordinates</strong> (redact coordinates &amp; set status to redacted)
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={exportOpts.includeRetakeHistory}
                onChange={(e) =>
                  setExportOpts((o) => ({
                    ...o,
                    includeRetakeHistory: e.target.checked,
                  }))
                }
              />
              Include superseded retake photos (`is_primary = 0`) in ZIP
            </label>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={handleDownloadZip}
            >
              <Archive size={15} />
              Download Full Archival Research ZIP (Photos + JSON + CSV + SHA-256)
            </button>

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                className="btn btn-secondary"
                style={{ flex: 1 }}
                disabled={busy}
                onClick={() => handleDownloadCsv('samples')}
              >
                <FileSpreadsheet size={15} />
                Samples CSV (1 row/leaf)
              </button>
              <button
                className="btn btn-secondary"
                style={{ flex: 1 }}
                disabled={busy}
                onClick={() => handleDownloadCsv('photos')}
              >
                <FileSpreadsheet size={15} />
                Photos CSV (Image Audit)
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Open Merge Conflicts */}
      {conflicts.length > 0 && (
        <div className="card card-padded" style={{ marginBottom: 20 }}>
          <div className="card-header">
            <h3 className="card-title">
              <AlertTriangle size={17} color="#d97706" />
              Open Merge Conflicts ({conflicts.length})
            </h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {conflicts.map((c) => (
              <div
                key={c.conflict_id}
                style={{
                  border: '1px solid #f7d996',
                  background: '#fffcf5',
                  borderRadius: 8,
                  padding: 14,
                  fontSize: 13,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                  <strong>
                    <span className="mono">{c.sample_code}</span> — Differing fields:{' '}
                    {c.conflictingFields.join(', ')}
                  </strong>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleResolveConflict(c.conflict_id, 'keep_local')}
                    >
                      Keep Local Value
                    </button>
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => handleResolveConflict(c.conflict_id, 'use_incoming')}
                    >
                      Apply Incoming ZIP Value
                    </button>
                  </div>
                </div>
                <div className="paired-grid" style={{ fontSize: 12 }}>
                  <div>
                    <strong>Local:</strong> Label{' '}
                    {getDiseaseInfo(c.localSample.field_label).short} • Estate:{' '}
                    {c.localSample.estate_name || '—'} • Plot:{' '}
                    {c.localSample.bush_plot_code || '—'}
                  </div>
                  <div>
                    <strong>Incoming ZIP:</strong> Label{' '}
                    {getDiseaseInfo(c.incomingSample.field_label).short} • Estate:{' '}
                    {c.incomingSample.estate_name || '—'} • Plot:{' '}
                    {c.incomingSample.bush_plot_code || '—'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Import History */}
      <div className="card card-padded">
        <div className="card-header">
          <h3 className="card-title">
            <History size={16} />
            Package Import Audit History
          </h3>
        </div>
        {imports.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            No ZIP packages imported yet.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Package Name</th>
                  <th>Source Device</th>
                  <th>Imported At</th>
                  <th>Package SHA-256</th>
                  <th>Merge Summary</th>
                </tr>
              </thead>
              <tbody>
                {imports.map((imp) => (
                  <tr key={imp.import_id}>
                    <td className="mono">{imp.package_name}</td>
                    <td className="mono" style={{ fontSize: 11 }}>
                      {imp.source_device_id?.slice(0, 12) || '—'}
                    </td>
                    <td>{formatUtcDate(imp.imported_at_utc)}</td>
                    <td className="mono" style={{ fontSize: 11 }}>
                      {imp.package_checksum?.slice(0, 14)}...
                    </td>
                    <td>{imp.result_summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
