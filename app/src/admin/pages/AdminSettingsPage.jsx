import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { API_BASE } from '../../lib/api'
import { AdminLayout } from '../components/AdminLayout'

const TABS = [
  ['profile', 'Admin Profile'],
  ['team', 'Team Members'],
  ['roles', 'Roles & Permissions'],
  ['verification-rules', 'Verification Rules'],
  ['moderation-rules', 'Moderation Rules'],
  ['safety', 'Safety Settings'],
  ['notifications', 'Notifications'],
  ['platform', 'Platform Settings'],
  ['security', 'Security'],
  ['audit-log', 'Audit Log'],
  ['system-status', 'System Status'],
  ['danger', 'Danger Zone'],
]

export default function AdminSettingsPage() {
  const { apiFetch, accessToken, clearSession } = useAuth()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'profile'

  const [data, setData] = useState(null)
  const [ruleName, setRuleName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    if (!accessToken || tab === 'danger') return
    setError('')
    try {
      const r = await apiFetch(`/api/admin/settings/${tab}`)
      setData(r.data)
    } catch (e) {
      setError(e.message)
    }
  }, [accessToken, apiFetch, tab])

  useEffect(() => {
    if (!accessToken) return
    const t = setTimeout(() => {
      setData(null)
      if (tab !== 'danger') load()
    }, 0)
    return () => clearTimeout(t)
  }, [accessToken, tab, load])

  const putSetting = async (payload, msg = 'Settings saved.') => {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      const r = await apiFetch(`/api/admin/settings/${tab}`, { method: 'PUT', body: JSON.stringify(payload) })
      setData(r.data)
      setNotice(msg)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const exportAuditCsv = async () => {
    const res = await fetch(`${API_BASE}/api/admin/settings/audit-log?export=csv`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const csv = await res.text()
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'footfrica-admin-audit-log.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <AdminLayout
      title="Admin Settings"
      subtitle="Manage admin access, platform rules, security, and audit logs across Footfrica."
      actions={<span className="adm-badge green">Console secured</span>}
    >
      {error && <p style={{ color: '#dc2626', margin: 0 }}>{error}</p>}
      {notice && <p style={{ color: '#006400', background: '#eaf4ec', padding: 10, borderRadius: 10, margin: 0 }}>{notice}</p>}

      <div className="adm-settings-grid">
        <aside className="adm-card" style={{ padding: 10 }}>
          <nav className="adm-nav">
            {TABS.map(([key, label]) => (
              <a
                key={key}
                href={`?tab=${key}`}
                className={tab === key ? 'active' : ''}
                onClick={(e) => {
                  e.preventDefault()
                  setParams({ tab: key })
                }}
              >
                {label}
              </a>
            ))}
          </nav>
        </aside>

        <section className="adm-card">
          {tab === 'profile' && data && (
            <form
              style={{ display: 'grid', gap: 12, maxWidth: 460 }}
              onSubmit={(e) => {
                e.preventDefault()
                const f = Object.fromEntries(new FormData(e.currentTarget))
                putSetting(f, 'Admin profile updated.')
              }}
            >
              <h2 style={{ margin: 0 }}>Admin Profile</h2>
              <label>Full name<input className="adm-input" style={{ width: '100%' }} name="display_name" defaultValue={data.display_name} required /></label>
              <label>Email<input className="adm-input" style={{ width: '100%' }} value={data.email || ''} readOnly /></label>
              <label>Location<input className="adm-input" style={{ width: '100%' }} name="location" defaultValue={data.location || ''} /></label>
              <button className="adm-btn" disabled={busy} style={{ justifySelf: 'start' }}>Save changes</button>
            </form>
          )}

          {tab === 'team' && (
            <div style={{ display: 'grid', gap: 12 }}>
              <h2 style={{ margin: 0 }}>Team Members</h2>
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead><tr><th>Admin</th><th>Email</th><th>Role</th><th>Status</th></tr></thead>
                  <tbody>
                    {(Array.isArray(data) ? data : []).map((m) => (
                      <tr key={m.user_id}>
                        <td><strong>{m.user?.display_name || 'Admin'}</strong></td>
                        <td>{m.email}</td>
                        <td><span className="adm-badge">{m.role?.name || 'Admin'}</span></td>
                        <td><span className="adm-badge green">{m.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'roles' && (
            <div style={{ display: 'grid', gap: 12 }}>
              <h2 style={{ margin: 0 }}>Roles & Permissions</h2>
              {(Array.isArray(data) ? data : []).map((role) => (
                <div key={role.id} className="adm-card">
                  <strong>{role.name}</strong>
                  <p style={{ margin: '4px 0', color: '#64748b' }}>{role.description}</p>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {Object.entries(role.permissions || {}).filter(([, v]) => v).map(([k]) => (
                      <span key={k} className="adm-badge green">{k}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'moderation-rules' && (
            <div style={{ display: 'grid', gap: 14 }}>
              <h2 style={{ margin: 0 }}>Moderation Rules</h2>
              <form
                style={{ display: 'flex', gap: 8 }}
                onSubmit={async (e) => {
                  e.preventDefault()
                  if (!ruleName.trim() || busy) return
                  setBusy(true)
                  try {
                    await apiFetch('/api/admin/settings/moderation-rules', {
                      method: 'POST',
                      body: JSON.stringify({ name: ruleName.trim(), scope: ['posts', 'messages'], rule_type: 'keyword' }),
                    })
                    setRuleName('')
                    await load()
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                <input className="adm-input" style={{ flex: 1 }} placeholder="New automated moderation rule name..." value={ruleName} onChange={(e) => setRuleName(e.target.value)} />
                <button className="adm-btn" disabled={busy || !ruleName.trim()}>Add rule</button>
              </form>
              {(Array.isArray(data) ? data : []).map((rule) => (
                <div key={rule.id} className="adm-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <strong>{rule.name}</strong>
                    <p style={{ margin: '2px 0', color: '#64748b', fontSize: 12 }}>{rule.description} · Scope: {(rule.scope || []).join(', ')}</p>
                  </div>
                  <button
                    type="button"
                    className={`adm-btn ${rule.enabled ? '' : 'secondary'}`}
                    onClick={async () => {
                      await apiFetch(`/api/admin/settings/moderation-rules/${rule.id}`, { method: 'PUT', body: JSON.stringify({ enabled: !rule.enabled }) })
                      await load()
                    }}
                  >
                    {rule.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>
          )}

          {['verification-rules', 'safety', 'notifications', 'platform', 'security'].includes(tab) && data && (
            <div style={{ display: 'grid', gap: 14 }}>
              <h2 style={{ margin: 0 }}>
                {{
                  'verification-rules': 'Verification Rules',
                  safety: 'Safety Settings',
                  notifications: 'Notification Preferences',
                  platform: 'Platform Settings',
                  security: 'Admin Security',
                }[tab]}
              </h2>
              {Object.entries(data).map(([k, v]) => {
                if (typeof v === 'boolean') {
                  return (
                    <label key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid #f1f5f9' }}>
                      <span style={{ textTransform: 'capitalize' }}>{k.replaceAll('_', ' ')}</span>
                      <input type="checkbox" checked={v} onChange={(e) => putSetting({ ...data, [k]: e.target.checked })} />
                    </label>
                  )
                }
                if (Array.isArray(v)) {
                  return (
                    <label key={k} style={{ display: 'grid', gap: 6, padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
                      <span style={{ fontWeight: 600, textTransform: 'capitalize' }}>{k.replaceAll('_', ' ')} (comma separated)</span>
                      <input
                        className="adm-input"
                        value={v.join(', ')}
                        onChange={(e) => setData((prev) => ({
                          ...prev,
                          [k]: e.target.value.split(',').map((item) => item.trim()).filter(Boolean),
                        }))}
                      />
                    </label>
                  )
                }
                if (v && typeof v === 'object') {
                  return (
                    <div key={k} className="adm-card" style={{ display: 'grid', gap: 8 }}>
                      <strong style={{ textTransform: 'capitalize' }}>{k.replaceAll('_', ' ')}</strong>
                      {Object.entries(v).map(([subK, subV]) => (
                        typeof subV === 'boolean' ? (
                          <label key={subK} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                            <span style={{ textTransform: 'capitalize' }}>{subK.replaceAll('_', ' ')}</span>
                            <input
                              type="checkbox"
                              checked={subV}
                              onChange={(e) => setData((prev) => ({
                                ...prev,
                                [k]: { ...prev[k], [subK]: e.target.checked },
                              }))}
                            />
                          </label>
                        ) : (
                          <label key={subK} style={{ display: 'grid', gap: 4, fontSize: 13 }}>
                            <span style={{ textTransform: 'capitalize' }}>{subK.replaceAll('_', ' ')}</span>
                            <input
                              className="adm-input"
                              value={String(subV ?? '')}
                              onChange={(e) => setData((prev) => ({
                                ...prev,
                                [k]: { ...prev[k], [subK]: e.target.value },
                              }))}
                            />
                          </label>
                        )
                      ))}
                    </div>
                  )
                }
                return (
                  <label key={k} style={{ display: 'grid', gap: 6, padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
                    <span style={{ fontWeight: 600, textTransform: 'capitalize' }}>{k.replaceAll('_', ' ')}</span>
                    <input
                      className="adm-input"
                      type={typeof v === 'number' ? 'number' : 'text'}
                      value={v ?? ''}
                      onChange={(e) => setData((prev) => ({
                        ...prev,
                        [k]: typeof v === 'number' ? Number(e.target.value) : e.target.value,
                      }))}
                    />
                  </label>
                )
              })}
              <button type="button" className="adm-btn" style={{ justifySelf: 'start' }} disabled={busy} onClick={() => putSetting(data)}>Save changes</button>
            </div>
          )}

          {tab === 'audit-log' && (
            <div style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0 }}>Admin Audit Log</h2>
                <button type="button" className="adm-btn secondary" onClick={exportAuditCsv}>Export log CSV</button>
              </div>
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead><tr><th>Timestamp</th><th>Actor</th><th>Area</th><th>Action</th><th>Target</th></tr></thead>
                  <tbody>
                    {(data?.data || []).map((row) => (
                      <tr key={row.id}>
                        <td>{new Date(row.created_at).toLocaleString()}</td>
                        <td>@{row.actor?.username || row.actor_id || 'system'}</td>
                        <td><span className="adm-badge">{row.area}</span></td>
                        <td>{row.action}</td>
                        <td>{row.target_type ? `${row.target_type}:${row.target_id}` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'system-status' && data && (
            <div style={{ display: 'grid', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ margin: 0 }}>System Status</h2>
                  <p style={{ margin: '4px 0 0', color: '#64748b' }}>Overall: <strong>{data.overall}</strong></p>
                </div>
                <button
                  type="button"
                  className="adm-btn"
                  disabled={busy}
                  onClick={async () => {
                    await apiFetch('/api/admin/settings/system-status/check', { method: 'POST', body: '{}' })
                    await load()
                    setNotice('Health check completed.')
                  }}
                >
                  Run health check
                </button>
              </div>
              <table className="adm-table">
                <thead><tr><th>Service</th><th>Status</th><th>Response</th><th>30-day Uptime</th></tr></thead>
                <tbody>
                  {(data.services || []).map((s) => (
                    <tr key={s.name}>
                      <td><strong>{s.name}</strong></td>
                      <td><span className={`adm-badge ${s.status === 'operational' ? 'green' : 'amber'}`}>{{ operational: 'Operational', fallback_postgres: 'PostgreSQL Search (Active)', unconfigured: 'Not Configured' }[s.status] || s.status.replaceAll('_', ' ')}</span></td>
                      <td>{s.response_ms != null ? `${s.response_ms} ms` : '—'}</td>
                      <td>{s.uptime_30d}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'danger' && (
            <div style={{ display: 'grid', gap: 16 }}>
              <h2 style={{ margin: 0, color: '#dc2626' }}>Danger Zone</h2>
              <p style={{ color: '#64748b', margin: 0 }}>High-impact actions that affect moderation thresholds or admin console access.</p>
              <div className="adm-card" style={{ borderColor: '#fecaca', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>Reset all moderation rules</strong>
                  <p style={{ margin: '4px 0 0', color: '#64748b', fontSize: 12 }}>Restore all moderation and safety thresholds to defaults.</p>
                </div>
                <button
                  type="button"
                  className="adm-btn danger"
                  disabled={busy}
                  onClick={async () => {
                    if (!window.confirm('Reset all moderation rules to defaults?')) return
                    await apiFetch('/api/admin/settings/danger/reset-rules', { method: 'POST', body: JSON.stringify({ confirm: true }) })
                    setNotice('Moderation rules reset.')
                  }}
                >
                  Reset rules
                </button>
              </div>
              <div className="adm-card" style={{ borderColor: '#fecaca', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>Disable your admin account</strong>
                  <p style={{ margin: '4px 0 0', color: '#64748b', fontSize: 12 }}>Immediately remove your access to the Footfrica admin console.</p>
                </div>
                <button
                  type="button"
                  className="adm-btn danger"
                  disabled={busy}
                  onClick={async () => {
                    if (!window.confirm('Disable your own admin access?')) return
                    await apiFetch('/api/admin/settings/danger/disable-self', { method: 'POST', body: JSON.stringify({ confirm: true }) })
                    clearSession()
                    navigate('/admin/login')
                  }}
                >
                  Disable admin access
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </AdminLayout>
  )
}
