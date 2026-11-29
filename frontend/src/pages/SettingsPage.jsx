import { useEffect, useState } from 'react';
import { Plus, Save, Settings, Sparkles, X } from 'lucide-react';
import { api } from '../api/client.js';

export function SettingsPage({ onGlobalRefresh }) {
  const [form, setForm] = useState(null);
  const [newEstate, setNewEstate] = useState('');
  const [newRegion, setNewRegion] = useState('');
  const [newDistrict, setNewDistrict] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.getSettings().then((d) => setForm(d.settings));
  }, []);

  if (!form) return <div className="card card-padded">Loading project settings...</div>;

  async function save(nextForm = form) {
    setSaving(true);
    setNotice('');
    try {
      const res = await api.updateSettings(nextForm);
      setForm(res.settings);
      await onGlobalRefresh?.();
      setNotice('Project configuration saved.');
    } finally {
      setSaving(false);
    }
  }

  function addChip(key, val, setter) {
    const cleaned = val.trim();
    if (!cleaned || form[key].includes(cleaned)) return;
    const next = { ...form, [key]: [...form[key], cleaned] };
    setForm(next);
    setter('');
  }

  function removeChip(key, item) {
    setForm((f) => ({ ...f, [key]: f[key].filter((x) => x !== item) }));
  }

  async function handleSeed() {
    setSaving(true);
    const res = await api.seedDemoData();
    await onGlobalRefresh?.();
    setSaving(false);
    setNotice(`Added ${res.seededCount} demonstration plantation leaf samples.`);
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Project &amp; Taxonomy Configuration</h1>
          <p className="page-subtitle">
            Manage project code synchronization, preset Sri Lankan plantation lists, and workflow rules.
          </p>
        </div>
        <button className="btn btn-secondary" onClick={handleSeed} disabled={saving}>
          <Sparkles size={14} />
          Add Demo Plantation Dataset
        </button>
      </div>

      {notice && <div className="banner banner-info">{notice}</div>}

      <div className="card card-padded" style={{ marginBottom: 20 }}>
        <div className="card-header">
          <h3 className="card-title">
            <Settings size={16} />
            Project &amp; Identity Settings
          </h3>
        </div>

        <div className="paired-grid" style={{ gap: 14, marginBottom: 14 }}>
          <div className="field">
            <label>Project Code (Must match mobile app for ZIP merge &amp; QR pairing)</label>
            <input
              className="input mono"
              value={form.projectCode}
              onChange={(e) => setForm({ ...form, projectCode: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Web Workbench Device UUID (Read-Only)</label>
            <input className="input mono" value={form.webDeviceId} readOnly />
          </div>
          <div className="field">
            <label>Default Collector Code</label>
            <input
              className="input"
              value={form.collectorCode}
              onChange={(e) => setForm({ ...form, collectorCode: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Default Expert Reviewer Code</label>
            <input
              className="input"
              value={form.reviewerCode}
              onChange={(e) => setForm({ ...form, reviewerCode: e.target.value })}
            />
          </div>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 18, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={form.allowSingleSideComplete}
            onChange={(e) =>
              setForm({ ...form, allowSingleSideComplete: e.target.checked })
            }
          />
          Allow single-side capture to mark a sample ready for review (default requires both Upper and Lower surfaces)
        </label>

        {[
          { key: 'estates', label: 'Preset Estates & Research Stations', val: newEstate, setter: setNewEstate },
          { key: 'regions', label: 'Agro-Climatic Regions', val: newRegion, setter: setNewRegion },
          { key: 'districts', label: 'Districts', val: newDistrict, setter: setNewDistrict },
        ].map((group) => (
          <div key={group.key} style={{ marginBottom: 18 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8 }}>
              {group.label}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
              {form[group.key].map((item) => (
                <span key={item} className="badge badge-slate" style={{ padding: '4px 10px', fontSize: 12 }}>
                  {item}
                  <button
                    type="button"
                    onClick={() => removeChip(group.key, item)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                    aria-label={`Remove ${item}`}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, maxWidth: 360 }}>
              <input
                className="input"
                placeholder={`Add ${group.label.toLowerCase()}...`}
                value={group.val}
                onChange={(e) => group.setter(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => addChip(group.key, group.val, group.setter)}
              >
                <Plus size={14} />
                Add
              </button>
            </div>
          </div>
        ))}

        <button className="btn btn-primary" onClick={() => save(form)} disabled={saving}>
          <Save size={15} />
          {saving ? 'Saving...' : 'Save Configuration'}
        </button>
      </div>
    </div>
  );
}
