import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { API_BASE } from '../../lib/api'
import { AdminLayout } from '../components/AdminLayout'

export default function AdminAnalyticsPage() {
  const { apiFetch, accessToken } = useAuth()
  const [range, setRange] = useState('30d')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!accessToken) return
    setError('')
    setLoading(true)
    try {
      const r = await apiFetch(`/api/admin/analytics?range=${range}`)
      setData(r.data)
    } finally {
      setLoading(false)
    }
  }, [accessToken, apiFetch, range])

  useEffect(() => {
    if (!accessToken) return
    let cancelled = false
    const t = setTimeout(() => {
      setError('')
      setLoading(true)
      apiFetch(`/api/admin/analytics?range=${range}`)
        .then((r) => { if (!cancelled) setData(r.data) })
        .catch((e) => { if (!cancelled) setError(e.message) })
        .finally(() => { if (!cancelled) setLoading(false) })
    }, 0)
    return () => { cancelled = true; clearTimeout(t) }
  }, [accessToken, apiFetch, range])

  const exportCsv = async () => {
    const res = await fetch(`${API_BASE}/api/admin/analytics?range=${range}&export=csv`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const csv = await res.text()
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `footfrica-analytics-${range}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const k = data?.kpis || {}
  const kpiCards = [
    ['Total Users', k.total_users ?? 0],
    ['Monthly Active Users', k.monthly_active_users ?? 0],
    ['Daily Active Users', k.daily_active_users ?? 0],
    ['Player Profiles', k.player_profiles ?? 0],
    ['Highlights Uploaded', k.highlights_uploaded ?? 0],
    ['Open Opportunities', k.opportunities_created ?? 0],
    ['Applications Submitted', k.applications_submitted ?? 0],
    ['Active Reports', k.active_reports ?? 0],
  ]

  const maxVal = Math.max(1, k.total_users || 1, k.highlights_uploaded || 1, k.applications_submitted || 1)
  const funnelBars = [
    ['Total Users', k.total_users ?? 0, '#006400'],
    ['MAU', k.monthly_active_users ?? 0, '#059669'],
    ['Players', k.player_profiles ?? 0, '#10b981'],
    ['Highlights', k.highlights_uploaded ?? 0, '#f2c500'],
    ['Applications', k.applications_submitted ?? 0, '#0f172a'],
  ]

  return (
    <AdminLayout
      title="Analytics"
      subtitle="Track Footfrica growth, engagement, talent discovery, and recruitment funnel."
      actions={
        <>
          <span className="adm-badge green">Live data</span>
          <button type="button" className="adm-btn secondary" onClick={exportCsv}>Download CSV</button>
        </>
      }
    >
      {error && <p style={{ color: '#dc2626' }}>{error}</p>}
      {loading && !data && <p style={{ color: '#64748b' }}>Loading analytics…</p>}

      <div className="adm-tabs">
        {[['today', 'Today'], ['7d', '7 days'], ['30d', '30 days'], ['90d', '90 days']].map(([key, label]) => (
          <button key={key} className={range === key ? 'active' : ''} onClick={() => setRange(key)}>
            {label}
          </button>
        ))}
      </div>

      <section className="adm-kpi-grid">
        {kpiCards.map(([label, val]) => (
          <article key={label} className="adm-card">
            <div className="adm-kpi-label">{label}</div>
            <div className="adm-kpi-val">{loading && !data ? '—' : val}</div>
          </article>
        ))}
      </section>

      <section className="adm-card">
        <h2 style={{ margin: '0 0 16px', fontSize: 17 }}>Platform Discovery & Engagement Funnel</h2>
        <div style={{ display: 'grid', gap: 12 }}>
          {funnelBars.map(([label, val, color]) => (
            <div key={label} style={{ display: 'grid', gridTemplateColumns: '140px 1fr 70px', gap: 12, alignItems: 'center' }}>
              <span style={{ fontWeight: 500 }}>{label}</span>
              <div style={{ background: '#f1f5f9', borderRadius: 999, height: 14, overflow: 'hidden' }}>
                <div style={{ width: `${Math.min(100, Math.round((val / maxVal) * 100))}%`, background: color, height: '100%' }} />
              </div>
              <strong style={{ textAlign: 'right' }}>{val}</strong>
            </div>
          ))}
        </div>
      </section>
    </AdminLayout>
  )
}
