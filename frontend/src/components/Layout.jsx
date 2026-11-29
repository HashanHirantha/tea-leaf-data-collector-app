import { useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import {
  Archive,
  Camera,
  CheckSquare,
  FolderOpen,
  LayoutDashboard,
  Leaf,
  Menu,
  Plus,
  Settings,
  Trash2,
  X,
} from 'lucide-react';

export function Layout({ stats, children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navItems = [
    { to: '/', label: 'Overview Dashboard', icon: LayoutDashboard, end: true },
    {
      to: '/samples',
      label: 'Leaf Samples',
      icon: FolderOpen,
      badge: stats?.totalSamples,
    },
    { to: '/capture', label: 'Web Capture / Upload', icon: Camera },
    {
      to: '/review',
      label: 'Expert Review Queue',
      icon: CheckSquare,
      badge: stats?.readyForReview,
      alert: (stats?.readyForReview || 0) > 0,
    },
    {
      to: '/packages',
      label: 'Import & Export ZIP',
      icon: Archive,
      badge: stats?.openConflicts > 0 ? `${stats.openConflicts} conflict` : null,
      alert: (stats?.openConflicts || 0) > 0,
    },
    {
      to: '/trash',
      label: 'Trash & Storage',
      icon: Trash2,
      badge: stats?.trashedSamples > 0 ? stats.trashedSamples : null,
    },
    { to: '/settings', label: 'Project Settings', icon: Settings },
  ];

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-icon">
            <Leaf size={20} />
          </div>
          <div>
            <div className="brand-title">TeaField Capture</div>
            <div className="brand-sub">SL Tea Research Hub</div>
          </div>
          <button
            className="mobile-menu-btn"
            style={{ marginLeft: 'auto', color: '#fff', borderColor: 'rgba(255,255,255,0.2)' }}
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X size={16} />
          </button>
        </div>

        <nav className="nav-list">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `nav-link ${isActive ? 'active' : ''}`
                }
                onClick={() => setSidebarOpen(false)}
              >
                <Icon size={17} />
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge !== null && item.badge !== 0 && (
                  <span
                    className={`nav-badge ${item.alert ? 'nav-badge-alert' : ''}`}
                  >
                    {item.badge}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div>Rule: 1 physical leaf = 1 UUID</div>
          <div>Upper &amp; Lower paired images</div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={18} />
            </button>
            <span className="project-pill">
              <Leaf size={13} />
              {stats?.projectCode || 'SL_TEA_RESEARCH'}
            </span>
            {stats?.collectorCode && (
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Collector: <strong>{stats.collectorCode}</strong>
              </span>
            )}
          </div>

          <div className="topbar-actions">
            <Link to="/packages" className="btn btn-secondary btn-sm">
              <Archive size={14} />
              Import Field ZIP
            </Link>
            <Link to="/capture" className="btn btn-primary btn-sm">
              <Plus size={14} />
              New Leaf Sample
            </Link>
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>
    </div>
  );
}
