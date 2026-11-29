import { useState } from 'react';
import { Link } from 'react-router-dom';
import { getDiseaseInfo } from '../utils/formatters.js';

/**
 * Interactive SVG geospatial plot calibrated to Sri Lanka bounds
 * (Lat 5.9°N – 9.9°N, Lon 79.6°E – 81.9°E), showing Tea Research stations
 * and captured GPS field coordinates with interactive hover inspection.
 */
const SL_BOUNDS = {
  minLat: 5.85,
  maxLat: 9.88,
  minLon: 79.55,
  maxLon: 81.95,
};

const REGION_MARKERS = [
  { name: 'Kandy (Mid Country)', lat: 7.2906, lon: 80.6337 },
  { name: 'Nuwara Eliya (Up Country)', lat: 6.9497, lon: 80.7891 },
  { name: 'Ratnapura (Low Country)', lat: 6.6828, lon: 80.3992 },
  { name: 'Badulla / Passara (Uva)', lat: 6.9934, lon: 81.055 },
  { name: 'Galle (Low Country)', lat: 6.0535, lon: 80.221 },
];

// Simplified coastline polygon of Sri Lanka in lat/lon for geographic orientation
const SL_COAST_POINTS = [
  [9.82, 80.22],
  [9.45, 80.52],
  [8.68, 81.18],
  [7.73, 81.70],
  [6.82, 81.83],
  [6.12, 81.20],
  [5.94, 80.54],
  [6.04, 80.20],
  [6.93, 79.84],
  [7.95, 79.80],
  [8.97, 79.91],
  [9.68, 80.02],
];

function project(lat, lon, width, height) {
  const pad = 28;
  const x =
    pad +
    ((lon - SL_BOUNDS.minLon) / (SL_BOUNDS.maxLon - SL_BOUNDS.minLon)) *
      (width - pad * 2);
  const y =
    height -
    pad -
    ((lat - SL_BOUNDS.minLat) / (SL_BOUNDS.maxLat - SL_BOUNDS.minLat)) *
      (height - pad * 2);
  return { x, y };
}

export function GeoMapPlot({ points = [] }) {
  const [hovered, setHovered] = useState(null);
  const width = 440;
  const height = 390;

  const polyStr = SL_COAST_POINTS.map(([lat, lon]) => {
    const p = project(lat, lon, width, height);
    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  }).join(' ');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{
          width: '100%',
          maxHeight: 340,
          background: '#eef5f4',
          borderRadius: 10,
          border: '1px solid var(--border-subtle)',
        }}
      >
        {/* Subtle coordinate grid */}
        {[6.5, 7.5, 8.5, 9.5].map((lat) => {
          const p1 = project(lat, SL_BOUNDS.minLon, width, height);
          const p2 = project(lat, SL_BOUNDS.maxLon, width, height);
          return (
            <line
              key={lat}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke="#d5e2df"
              strokeDasharray="3 3"
            />
          );
        })}

        {/* Sri Lanka Outline */}
        <polygon
          points={polyStr}
          fill="#fbfdf9"
          stroke="#9bb4a1"
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {/* Reference Towns */}
        {REGION_MARKERS.map((m) => {
          const p = project(m.lat, m.lon, width, height);
          return (
            <g key={m.name}>
              <circle cx={p.x} cy={p.y} r="2.5" fill="#708275" />
              <text
                x={p.x + 5}
                y={p.y + 3}
                fontSize="8.5"
                fill="#5d7063"
                fontFamily="Instrument Sans, sans-serif"
              >
                {m.name.split(' ')[0]}
              </text>
            </g>
          );
        })}

        {/* Captured Leaf GPS Points */}
        {points.map((pt) => {
          const p = project(pt.latitude, pt.longitude, width, height);
          const info = getDiseaseInfo(pt.expert_label || pt.field_label);
          const isActive = hovered?.sample_uuid === pt.sample_uuid;
          return (
            <g
              key={pt.sample_uuid}
              style={{ cursor: 'pointer' }}
              onMouseEnter={() => setHovered(pt)}
            >
              <circle
                cx={p.x}
                cy={p.y}
                r={isActive ? 8 : 5.5}
                fill={info.color}
                stroke="#ffffff"
                strokeWidth="1.8"
                opacity="0.92"
              />
            </g>
          );
        })}
      </svg>

      {hovered ? (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '8px 12px',
            background: 'var(--bg-surface-muted)',
            borderRadius: 8,
            fontSize: 12,
          }}
        >
          <div>
            <strong className="mono">{hovered.sample_code}</strong> •{' '}
            {hovered.estate_name || 'No estate'} ({hovered.latitude.toFixed(4)},{' '}
            {hovered.longitude.toFixed(4)})
          </div>
          <Link
            to={`/samples/${hovered.sample_uuid}`}
            className="btn btn-primary btn-sm"
          >
            Open Specimen
          </Link>
        </div>
      ) : (
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {points.length} geo-tagged leaf specimen(s) plotted. Hover a marker to inspect coordinates.
        </div>
      )}
    </div>
  );
}
