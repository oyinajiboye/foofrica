import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { AdminLayout } from '../components/AdminLayout'

export default function AdminOverviewPage() {
  const { apiFetch, accessToken } = useAuth()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!accessToken) return
    let cancelled = false
    setError('')
    apiFetch('/api/admin/overview')
      .then((r) => { if (!cancelled) setData(r.data) })
      .catch((e) => { if (!cancelled) setError(e.message) })
    return () => { cancelled = true }
  }, [apiFetch, accessToken])

  const kpis = data?.kpis || {}
  const cards = [
    ['Total Users', kpis.total_users ?? 0, 'Registered accounts', ''],
    ['New Users Today', kpis.new_users_today ?? 0, 'Since midnight UTC', 'green'],
    ['Player Profiles', kpis.player_profiles ?? 0, 'Active players', ''],
    ['Clubs / Academies', kpis.clubs_academies ?? 0, 'Organizations', ''],
    ['Pending Verifications', kpis.pending_verifications ?? 0, 'Awaiting review', 'amber'],
    ['Reported Content', kpis.reported_content ?? 0, 'Requires moderation', 'red'],
    ['Videos Today', kpis.videos_today ?? 0, `${kpis.pending_highlights ?? 0} pending review`, ''],
    ['Active Safety Cases', kpis.active_reports ?? 0, 'Trust & safety queue', 'red'],
  ]

  return (
    <AdminLayout
      title="Admin Dashboard"
      subtitle="Monitor platform activity, reviews, reports, and verifications across Footfrica."
      actions={<span className="adm-badge">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>}
    >
      {error && <p style={{ color: '#dc2626' }}>{error}</p>}
      <section className="adm-kpi-grid">
        {cards.map(([label, val, sub, tone]) => (
          <article key={label} className="adm-card">
            <div className="adm-kpi-label">{label}</div>
            <div className="adm-kpi-val">{val}</div>
            <div className={`adm-kpi-sub ${tone ? `adm-badge ${tone}` : ''}`}>{sub}</div>
          </article>
        ))}
      </section>

      <div className="adm-split">
        <section className="adm-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 17 }}>Verification Queue</h2>
              <p style={{ margin: '2px 0 0', color: '#64748b', fontSize: 13 }}>Profiles and organizations waiting for review</p>
            </div>
            <Link className="adm-btn secondary" to="/admin/verification">View all</Link>
          </div>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type</th>
                  <th>Location</th>
                  <th>Submitted</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {(data?.verification_queue || []).length ? (
                  data.verification_queue.map((item) => (
                    <tr key={item.id}>
                      <td><strong>{item.user?.display_name || 'Applicant'}</strong></td>
                      <td><span className="adm-badge">{item.role}</span></td>
                      <td>{item.user?.location || '—'}</td>
                      <td>{new Date(item.created_at).toLocaleDateString()}</td>
                      <td><span className="adm-badge amber">{item.status}</span></td>
                    </tr>
                  ))
                ) : (
                  <tr><td colSpan={5} style={{ color: '#64748b' }}>No pending verification requests.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="adm-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 17 }}>Recent Reports</h2>
              <p style={{ margin: '2px 0 0', color: '#64748b', fontSize: 13 }}>Latest content and safety reports</p>
            </div>
            <Link className="adm-btn secondary" to="/admin/moderation">Open queue</Link>
          </div>
          <div style={{ display: 'grid', gap: 10 }}>
            {(data?.recent_reports || []).length ? (
              data.recent_reports.map((r) => (
                <div key={r.id} style={{ padding: 12, border: '1px solid #e2e8f0', borderRadius: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>{r.reason}</strong>
                    <span className="adm-badge red">{r.status}</span>
                  </div>
                  <small style={{ color: '#64748b' }}>
                    Reported: @{r.reported_user?.username || 'unknown'} · {new Date(r.created_at).toLocaleString()}
                  </small>
                </div>
              ))
            ) : (
              <p style={{ color: '#64748b' }}>No pending reports.</p>
            )}
          </div>
        </section>
      </div>
    </AdminLayout>
  )
}
