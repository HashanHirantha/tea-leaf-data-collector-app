import { useEffect, useState } from 'react';
import { AlertTriangle, RotateCcw, Trash2 } from 'lucide-react';
import { api } from '../api/client.js';
import { formatBytes, formatUtcDate } from '../utils/formatters.js';

export function TrashPage({ onGlobalRefresh }) {
  const [trash, setTrash] = useState({ trashedSamples: [], trashedPhotos: [] });
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function loadTrash() {
    const data = await api.listTrash();
    setTrash(data);
  }

  useEffect(() => {
    loadTrash();
  }, []);

  async function handleRestoreSample(uuid) {
    await api.restoreSample(uuid);
    await loadTrash();
    await onGlobalRefresh?.();
  }

  async function handlePurgeSample(uuid, code) {
    if (
      !window.confirm(
        `Permanently erase ${code} and delete its original image files from disk? This cannot be undone.`,
      )
    ) {
      return;
    }
    await api.permanentlyDeleteSample(uuid);
    await loadTrash();
    await onGlobalRefresh?.();
  }

  async function handleRestorePhoto(photoUuid) {
    await api.restorePhoto(photoUuid);
    await loadTrash();
    await onGlobalRefresh?.();
  }

  async function handlePurgePhoto(photoUuid) {
    if (!window.confirm('Permanently delete this photograph file from disk?')) return;
    await api.permanentlyDeletePhoto(photoUuid);
    await loadTrash();
    await onGlobalRefresh?.();
  }

  async function handleFullReset(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await api.resetAllData(confirmPhrase);
      setConfirmPhrase('');
      await loadTrash();
      await onGlobalRefresh?.();
      setNotice('All local research samples, photographs, and archives have been permanently purged.');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Two-Stage Trash &amp; Storage Governance</h1>
          <p className="page-subtitle">
            Stage 1 soft-delete retains original images so records can be restored cleanly. Stage 2 permanently removes image files from disk.
          </p>
        </div>
      </div>

      {notice && <div className="banner banner-info">{notice}</div>}
      {error && <div className="banner banner-error">{error}</div>}

      <div className="card card-padded" style={{ marginBottom: 20 }}>
        <div className="card-header">
          <h3 className="card-title">
            <Trash2 size={16} />
            Trashed Leaf Samples ({trash.trashedSamples.length})
          </h3>
        </div>
        {trash.trashedSamples.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            No trashed samples.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Sample Code</th>
                  <th>Estate</th>
                  <th>Linked Photos</th>
                  <th>Deleted At</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {trash.trashedSamples.map((s) => (
                  <tr key={s.sample_uuid}>
                    <td className="mono">{s.sample_code}</td>
                    <td>{s.estate_name || '—'}</td>
                    <td>{s.photo_count}</td>
                    <td>{formatUtcDate(s.deleted_at_utc)}</td>
                    <td style={{ display: 'flex', gap: 8 }}>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleRestoreSample(s.sample_uuid)}
                      >
                        <RotateCcw size={13} />
                        Restore
                      </button>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => handlePurgeSample(s.sample_uuid, s.sample_code)}
                      >
                        Permanently Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card card-padded" style={{ marginBottom: 20 }}>
        <div className="card-header">
          <h3 className="card-title">
            Individually Trashed Photos ({trash.trashedPhotos.length})
          </h3>
        </div>
        {trash.trashedPhotos.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            No individually trashed photos.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Preview</th>
                  <th>Parent Sample</th>
                  <th>Leaf Side</th>
                  <th>Size</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {trash.trashedPhotos.map((p) => (
                  <tr key={p.photo_uuid}>
                    <td>
                      <img
                        src={api.photoFileUrl(p.photo_uuid)}
                        alt=""
                        style={{ width: 54, height: 40, objectFit: 'cover', borderRadius: 5 }}
                      />
                    </td>
                    <td className="mono">{p.sample_code}</td>
                    <td>{p.leaf_side}</td>
                    <td>{formatBytes(p.file_size_bytes)}</td>
                    <td style={{ display: 'flex', gap: 8 }}>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleRestorePhoto(p.photo_uuid)}
                      >
                        <RotateCcw size={13} />
                        Restore
                      </button>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => handlePurgePhoto(p.photo_uuid)}
                      >
                        Delete Forever
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Full Project Data Reset */}
      <form
        className="card card-padded"
        style={{ borderColor: '#f5b5b5', background: '#fff9f9' }}
        onSubmit={handleFullReset}
      >
        <div className="card-header">
          <h3 className="card-title" style={{ color: '#991b1b' }}>
            <AlertTriangle size={17} />
            Danger Zone — Reset All Web Project Data
          </h3>
        </div>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 0 }}>
          Permanently wipes every sample, photograph file, generated ZIP, and import record from this web workbench without affecting remote Google Drive backups. Type{' '}
          <strong className="mono">DELETE ALL DATA</strong> to confirm:
        </p>
        <div style={{ display: 'flex', gap: 10, maxWidth: 480 }}>
          <input
            className="input mono"
            placeholder="DELETE ALL DATA"
            value={confirmPhrase}
            onChange={(e) => setConfirmPhrase(e.target.value)}
          />
          <button
            className="btn btn-danger"
            disabled={confirmPhrase !== 'DELETE ALL DATA'}
          >
            Purge Everything
          </button>
        </div>
      </form>
    </div>
  );
}
