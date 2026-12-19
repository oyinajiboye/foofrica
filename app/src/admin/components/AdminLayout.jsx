import { useState } from 'react'
import { Link, NavLink, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import '../styles/admin.css'

const NAV_ITEMS = [
  ['/admin', 'Overview', true],
  ['/admin/users', 'Users', false],
  ['/admin/verification', 'Verification', false],
  ['/admin/moderation', 'Content Moderation', false],
  ['/admin/highlights', 'Highlights Review', false],
  ['/admin/safety', 'Reports & Safety', false],
  ['/admin/messages', 'Messages Review', false],
  ['/admin/analytics', 'Analytics', false],
  ['/admin/settings', 'Settings', false],
]

export function AdminGuard({ children }) {
  const { user, accessToken } = useAuth()
  if (!accessToken || !user) return <Navigate to="/admin/login" replace />
  if (!user.is_admin) {
    return (
      <div className="adm-login-page">
        <div className="adm-login-card">
          <h1>Admin Access Required</h1>
          <p style={{ color: '#64748b' }}>Your account does not have administrator privileges.</p>
          <div style={{ display: 'flex', gap: 10 }}>
            <Link className="adm-btn" to="/feed">Return to Footfrica</Link>
            <Link className="adm-btn secondary" to="/admin/login">Switch Account</Link>
          </div>
        </div>
      </div>
    )
  }
  return children
}

export function AdminLayout({ title, subtitle, actions, children }) {
  const { user, apiFetch, clearSession } = useAuth()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <div className="adm-shell">
      {menuOpen && <div className="adm-sidebar-backdrop" onClick={() => setMenuOpen(false)} aria-hidden="true" />}
      <aside className={`adm-sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="adm-brand">
          <Link to="/admin">
            <img src="/logo-landscape-color.png" alt="Footfrica Admin" />
          </Link>
          <span className="adm-badge green">Admin</span>
        </div>
        <nav className="adm-nav" aria-label="Admin navigation">
          {NAV_ITEMS.map(([to, label, exact]) => (
            <NavLink key={to} to={to} end={exact} onClick={() => setMenuOpen(false)}>
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div style={{ marginTop: 'auto', borderTop: '1px solid #e2e8f0', paddingTop: 14, display: 'grid', gap: 8 }}>
          <div style={{ fontSize: 12 }}>
            <strong>{user?.display_name}</strong>
            <div style={{ color: '#64748b' }}>@{user?.username}</div>
          </div>
          <Link className="adm-btn secondary" to="/feed">Back to App</Link>
          <button
            type="button"
            className="adm-btn secondary"
            onClick={async () => {
              await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => {})
              clearSession()
              navigate('/admin/login')
            }}
          >
            Sign out
          </button>
        </div>
      </aside>

      <div className="adm-main">
        <header className="adm-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <button type="button" className="adm-btn secondary" onClick={() => setMenuOpen((v) => !v)}>
              ☰
            </button>
            <span style={{ color: '#64748b', fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <span className="adm-breadcrumb-prefix">Footfrica Console / </span>
              <strong style={{ color: '#0f172a' }}>{title}</strong>
            </span>
          </div>
          <div className="adm-topbar-links" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <Link className="adm-btn secondary" to="/admin/settings?tab=audit-log">Audit Log</Link>
            <Link className="adm-btn secondary" to="/admin/settings?tab=system-status">System Status</Link>
          </div>
        </header>

        <main className="adm-content">
          <div className="adm-page-head">
            <div>
              <h1>{title}</h1>
              {subtitle && <p>{subtitle}</p>}
            </div>
            {actions && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>{actions}</div>}
          </div>
          {children}
        </main>
      </div>
    </div>
  )
}
