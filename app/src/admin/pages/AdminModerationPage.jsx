import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { API_BASE } from '../../lib/api'
import { AdminLayout } from '../components/AdminLayout'

export default function AdminModerationPage() {
  const { apiFetch, accessToken } = useAuth()
  const [status, setStatus] = useState('pending')
  const [search, setSearch] = useState('')
  const [cases, setCases] = useState([])
  const [selected, setSelected] = useState(null)
  const [modal, setModal] = useState(null) // { action: 'dismiss'|'remove_content'|'suspend_user'|'escalate' }
  const [reason, setReason] = useState('Policy violation confirmed')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    if (!accessToken) return
    setError('')
    const qs = new URLSearchParams({ status, limit: '30' })
    if (search.trim()) qs.set('search', search.trim())
    const r = await apiFetch(`/api/admin/moderation/cases?${qs.toString()}`)
    const rows = r.data?.data || []
    setCases(rows)
    if (rows.length && !selected) setSelected(rows[0])
  }, [accessToken, apiFetch, status, search, selected])

  useEffect(() => {
    const t = setTimeout(() => { load().catch((e) => setError(e.message)) }, 0)
    return () => clearTimeout(t)
  }, [load])

  const runAction = async (e) => {
    e.preventDefault()
    if (!selected || !modal || busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      await apiFetch(`/api/admin/moderation/cases/${selected.id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action: modal.action, reason }),
      })
      setModal(null)
      setSelected(null)
      setNotice(`Case action (${modal.action}) completed.`)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const exportCsv = async () => {
    const res = await fetch(`${API_BASE}/api/admin/moderation/cases?status=${status}&export=csv`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const csv = await res.text()
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'footfrica-moderation-cases.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <AdminLayout
      title="Content Moderation"
      subtitle="Review reported content, resolve safety issues, and enforce community guidelines."
      actions={
        <>
          <button type="button" className="adm-btn secondary" onClick={exportCsv}>Export reports</button>
          <Link className="adm-btn secondary" to="/admin/settings?tab=moderation-rules">Moderation settings</Link>
        </>
      }
    >
      {error && <p style={{ color: '#dc2626', margin: 0 }}>{error}</p>}
      {notice && <p style={{ color: '#006400', background: '#eaf4ec', padding: 10, borderRadius: 10, margin: 0 }}>{notice}</p>}

      <section className="adm-kpi-grid">
        <article className="adm-card"><div className="adm-kpi-label">Open Cases</div><div className="adm-kpi-val">{cases.length}</div></article>
        <article className="adm-card"><div className="adm-kpi-label">Pending Review</div><div className="adm-kpi-val">{cases.filter((c) => c.status === 'pending').length}</div></article>
        <article className="adm-card"><div className="adm-kpi-label">Approved / Actioned</div><div className="adm-kpi-val">{cases.filter((c) => c.status === 'approved').length}</div></article>
        <article className="adm-card"><div className="adm-kpi-label">Dismissed</div><div className="adm-kpi-val">{cases.filter((c) => c.status === 'dismissed').length}</div></article>
      </section>

      <div className="adm-tabs">
        {['pending', 'approved', 'dismissed', 'all'].map((s) => (
          <button key={s} className={status === s ? 'active' : ''} onClick={() => { setStatus(s); setSelected(null) }}>
            {s === 'all' ? 'All Cases' : s}
          </button>
        ))}
        <input className="adm-input" style={{ marginLeft: 'auto' }} placeholder="Search reason..." value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="adm-split">
        <section className="adm-card" style={{ padding: 0 }}>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Reason</th>
                  <th>Reported User</th>
                  <th>Status</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {cases.length ? cases.map((c) => (
                  <tr key={c.id} style={{ cursor: 'pointer', background: selected?.id === c.id ? '#eaf4ec' : undefined }} onClick={() => setSelected(c)}>
                    <td><strong>{c.reason}</strong></td>
                    <td>@{c.reported_user?.username || 'unknown'}</td>
                    <td><span className={`adm-badge ${c.status === 'pending' ? 'amber' : 'green'}`}>{c.status}</span></td>
                    <td>{new Date(c.created_at).toLocaleDateString()}</td>
                  </tr>
                )) : (
                  <tr><td colSpan={4} style={{ padding: 24, color: '#64748b' }}>No cases in this queue.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="adm-card">
          {selected ? (
            <div style={{ display: 'grid', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="adm-badge red">SELECTED CASE</span>
                <span className="adm-badge">{selected.status}</span>
              </div>
              <h2 style={{ margin: 0 }}>{selected.reason}</h2>
              <div style={{ padding: 14, background: '#f8fafc', borderRadius: 12, border: '1px solid #e2e8f0' }}>
                <strong>Report Details</strong>
                <p style={{ margin: '6px 0' }}>Reported user: @{selected.reported_user?.username || 'unknown'}</p>
                <p style={{ margin: '6px 0' }}>Reporter: @{selected.reporter?.username || 'unknown'}</p>
                <p style={{ margin: '6px 0' }}>Post ID: {selected.post_id || 'Profile / Direct report'}</p>
                <p style={{ margin: '6px 0', color: '#64748b' }}>{selected.details || 'No additional notes provided.'}</p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="adm-btn secondary" onClick={() => setModal({ action: 'dismiss', label: 'Dismiss this report?' })}>Dismiss</button>
                <button type="button" className="adm-btn danger" onClick={() => setModal({ action: 'remove_content', label: 'Remove this content?' })}>Remove Content</button>
                <button type="button" className="adm-btn danger" onClick={() => setModal({ action: 'suspend_user', label: 'Suspend this user?' })}>Suspend User</button>
                <button type="button" className="adm-btn" onClick={() => setModal({ action: 'escalate', label: 'Escalate case?' })}>Escalate to Safety</button>
              </div>
            </div>
          ) : (
            <p style={{ color: '#64748b' }}>Select a moderation case to inspect and take action.</p>
          )}
        </section>
      </div>

      {modal && (
        <div className="adm-modal-backdrop" onClick={() => setModal(null)}>
          <form className="adm-modal" onClick={(e) => e.stopPropagation()} onSubmit={runAction}>
            <h2 style={{ margin: 0 }}>{modal.label}</h2>
            <textarea className="adm-textarea" required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Internal reason..." />
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="adm-btn secondary" onClick={() => setModal(null)}>Cancel</button>
              <button className={`adm-btn ${modal.action === 'dismiss' ? 'secondary' : 'danger'}`} disabled={busy}>Confirm</button>
            </div>
          </form>
        </div>
      )}
    </AdminLayout>
  )
}
