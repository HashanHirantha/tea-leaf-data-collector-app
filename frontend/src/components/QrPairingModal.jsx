import { QRCodeSVG } from 'qrcode.react';
import { QrCode, Shield, X } from 'lucide-react';

export function QrPairingModal({ payload, onClose }) {
  if (!payload) return null;
  const serialized = JSON.stringify(payload);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 460 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="card-header">
          <h3 className="card-title">
            <QrCode size={18} />
            Two-Device QR Sample Pairing
          </h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 0 }}>
          Scan this QR code in the mobile app (<strong>Join Existing Sample</strong>) so a field handset can capture the opposite leaf surface into this exact same <span className="mono">sample_uuid</span>.
        </p>

        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            padding: 20,
            background: '#fff',
            borderRadius: 12,
            border: '1px solid var(--border-subtle)',
            marginBottom: 14,
          }}
        >
          <QRCodeSVG value={serialized} size={220} level="M" />
        </div>

        <div className="banner banner-info" style={{ marginBottom: 12 }}>
          <Shield size={16} />
          <span>Privacy safe: Contains only app ID, project code, UUID, and sample code — zero GPS or PII.</span>
        </div>

        <pre
          className="mono"
          style={{
            background: 'var(--bg-surface-muted)',
            padding: 12,
            borderRadius: 8,
            fontSize: 11,
            overflowX: 'auto',
            margin: 0,
          }}
        >
          {JSON.stringify(payload, null, 2)}
        </pre>
      </div>
    </div>
  );
}
