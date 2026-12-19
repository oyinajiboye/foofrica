import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { API_BASE } from '../../lib/api'
import { AdminLayout } from '../components/AdminLayout'

export default function AdminSafetyPage() {
  const { apiFetch, accessToken } = useAuth()
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  const [cases, setCases] = useState([])
  const [selected, setSelected] = useState(null)
  const [drawer, setDrawer] = useState(null) // 'history' | 'messages' | 'related' | null
  const [modal, setModal] = useState(null) // 'severity' | 'status' | 'note' | null
  const [nextValue, setNextValue] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    if (!accessToken) return
    setError('')
    const qs = new URLSearchParams({ tab, limit: '30' })
    if (search.trim()) qs.set('search', search.trim())
    const r = await apiFetch(`/api/admin/safety/cases?${qs.toString()}`)
    setCases(r.data?.data || [])
  }, [accessToken, apiFetch, tab, search])

  useEffect(() => {
    const t = setTimeout(() => { load().catch((e) => setError(e.message)) }, 0)
    return () => clearTimeout(t)
  }, [load])

  const openCase = async (id) => {
    setError('')
    try {
      const r = await apiFetch(`/api/admin/safety/cases/${id}`)
      setSelected(r.data)
    } catch (e) {
      setError(e.message)
    }
  }

  const submitModal = async (e) => {
    e.preventDefault()
    if (!selected || !modal || busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      if (modal === 'severity') {
        await apiFetch(`/api/admin/safety/cases/${selected.id}/severity`, { method: 'PUT', body: JSON.stringify({ severity: nextValue || 'high', reason }) })
      } else if (modal === 'status') {
        await apiFetch(`/api/admin/safety/cases/${selected.id}/status`, { method: 'PUT', body: JSON.stringify({ status: nextValue || 'in_review', reason }) })
      } else if (modal === 'note') {
        await apiFetch(`/api/admin/safety/cases/${selected.id}/notes`, { method: 'POST', body: JSON.stringify({ category: 'safety', body: reason }) })
      }
      setModal(null); setReason(''); setNotice('Safety case updated.')
      await openCase(selected.id)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const exportCsv = async () => {
    const res = await fetch(`${API_BASE}/api/admin/safety/cases?tab=${tab}&export=csv`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const csv = await res.text()
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'footfrica-safety-cases.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <AdminLayout
      title="Reports & Safety"
      subtitle="Investigate reports, manage platform risk, and protect underage and grassroots players."
      actions={
        <>
          <button type="button" className="adm-btn secondary" onClick={exportCsv}>Export cases CSV</button>
          <Link className="adm-btn secondary" to="/admin/settings?tab=safety">Safety rules</Link>
        </>
      }
    >
      {error && <p style={{ color: '#dc2626', margin: 0 }}>{error}</p>}
      {notice && <p style={{ color: '#006400', background: '#eaf4ec', padding: 10, borderRadius: 10, margin: 0 }}>{notice}</p>}

      <div className="adm-tabs">
        {['all', 'pending', 'urgent', 'escalated', 'trial_safety', 'resolved'].map((t) => (
          <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
            {t.replace('_', ' ')}
          </button>
        ))}
        <input className="adm-input" style={{ marginLeft: 'auto' }} placeholder="Search safety cases..." value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="adm-split">
        <section className="adm-card" style={{ padding: 0 }}>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Case</th>
                  <th>Subject</th>
                  <th>Severity</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {cases.length ? cases.map((c) => (
                  <tr key={c.id} style={{ cursor: 'pointer', background: selected?.id === c.id ? '#eaf4ec' : undefined }} onClick={() => openCase(c.id)}>
                    <td><strong>{c.case_code}</strong><div style={{ fontSize: 12, color: '#64748b' }}>{c.reason}</div></td>
                    <td>@{c.subject?.username || '—'}</td>
                    <td><span className={`adm-badge ${c.severity === 'urgent' || c.severity === 'high' ? 'red' : 'amber'}`}>{c.severity}</span></td>
                    <td><span className="adm-badge">{c.status}</span></td>
                  </tr>
                )) : (
                  <tr><td colSpan={4} style={{ padding: 24, color: '#64748b' }}>No safety cases in this view.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="adm-card">
          {selected ? (
            <div style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{selected.case_code} · {selected.reason}</strong>
                <span className="adm-badge red">{selected.severity}</span>
              </div>
              <p style={{ margin: 0, color: '#64748b' }}>Subject: {selected.subject?.display_name || 'Unknown'} (@{selected.subject?.username || '—'})</p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="adm-btn secondary" onClick={() => { setNextValue(selected.severity); setModal('severity') }}>Change Severity</button>
                <button type="button" className="adm-btn secondary" onClick={() => { setNextValue(selected.status); setModal('status') }}>Change Status</button>
                <button type="button" className="adm-btn secondary" onClick={() => setModal('note')}>Add Safety Note</button>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', borderTop: '1px solid #e2e8f0', paddingTop: 12 }}>
                <button type="button" className="adm-btn secondary" onClick={() => setDrawer('history')}>Report History ({selected.report_history?.length || 0})</button>
                <button type="button" className="adm-btn secondary" onClick={() => setDrawer('messages')}>Message Activity ({selected.message_activity?.length || 0})</button>
                <button type="button" className="adm-btn secondary" onClick={() => setDrawer('related')}>Related Cases ({selected.related_cases?.length || 0})</button>
              </div>
            </div>
          ) : (
            <p style={{ color: '#64748b' }}>Select a safety case to inspect report history, message signals, and related cases.</p>
          )}
        </section>
      </div>

      {drawer && selected && (
        <div className="adm-drawer-backdrop" onClick={() => setDrawer(null)}>
          <aside className="adm-drawer" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0 }}>
                {drawer === 'history' && 'Report History'}
                {drawer === 'messages' && 'Message Activity (Flagged Only)'}
                {drawer === 'related' && 'Related Cases'}
              </h2>
              <button type="button" className="adm-btn secondary" onClick={() => setDrawer(null)}>Close</button>
            </div>

            {drawer === 'history' && (selected.report_history || []).map((r) => (
              <div key={r.id} className="adm-card">
                <strong>{r.reason}</strong> <span className="adm-badge">{r.status}</span>
                <p style={{ margin: '4px 0', color: '#64748b', fontSize: 12 }}>{new Date(r.created_at).toLocaleString()}</p>
              </div>
            ))}

            {drawer === 'messages' && (selected.message_activity || []).map((m) => (
              <div key={m.id} className="adm-card">
                <p style={{ margin: 0 }}>{m.content}</p>
                {(m.risk_signals || []).map((s) => (
                  <div key={s.code} style={{ marginTop: 6 }}><span className="adm-badge red">{s.label}</span></div>
                ))}
              </div>
            ))}

            {drawer === 'related' && (selected.related_cases || []).map((c) => (
              <div key={c.id} className="adm-card">
                <strong>{c.case_code}</strong> · {c.reason} <span className="adm-badge">{c.status}</span>
              </div>
            ))}
          </aside>
        </div>
      )}

      {modal && (
        <div className="adm-modal-backdrop" onClick={() => setModal(null)}>
          <form className="adm-modal" onClick={(e) => e.stopPropagation()} onSubmit={submitModal}>
            <h2 style={{ margin: 0 }}>{modal === 'severity' ? 'Change Severity' : modal === 'status' ? 'Change Case Status' : 'Add Safety Note'}</h2>
            {modal === 'severity' && (
              <select className="adm-select" value={nextValue} onChange={(e) => setNextValue(e.target.value)}>
                {['low', 'medium', 'high', 'urgent'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            )}
            {modal === 'status' && (
              <select className="adm-select" value={nextValue} onChange={(e) => setNextValue(e.target.value)}>
                {['pending', 'in_review', 'escalated', 'resolved', 'dismissed'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            )}
            <textarea className="adm-textarea" required rows={3} placeholder="Reason / internal note..." value={reason} onChange={(e) => setReason(e.target.value)} />
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="adm-btn secondary" onClick={() => setModal(null)}>Cancel</button>
              <button className="adm-btn" disabled={busy}>Save</button>
            </div>
          </form>
        </div>
      )}
    </AdminLayout>
  )
}
