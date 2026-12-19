import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { API_BASE } from '../../lib/api'
import { AdminLayout } from '../components/AdminLayout'

const MSG_RESTRICTIONS = [
  ['messaging', 'Block new outgoing messages'],
  ['messages_to_players', 'Block messages to players'],
  ['messages_to_minors', 'Block messages to under-18 players'],
  ['trial_invites', 'Disable trial invite messages'],
  ['external_links', 'Disable external links'],
  ['force_requests', 'Move new messages to requests'],
  ['require_verification', 'Require verification before messaging'],
]

export default function AdminMessagesPage() {
  const { apiFetch, accessToken } = useAuth()
  const [tab, setTab] = useState('all')
  const [cases, setCases] = useState([])
  const [transcript, setTranscript] = useState(null)
  const [onlyFlagged, setOnlyFlagged] = useState(false)
  const [restrictModal, setRestrictModal] = useState(null)
  const [selectedRestrictions, setSelectedRestrictions] = useState([])
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    if (!accessToken) return
    setError('')
    const r = await apiFetch(`/api/admin/messages/cases?tab=${tab}&limit=30`)
    setCases(r.data?.data || [])
  }, [accessToken, apiFetch, tab])

  useEffect(() => {
    const t = setTimeout(() => { load().catch((e) => setError(e.message)) }, 0)
    return () => clearTimeout(t)
  }, [load])

  const openTranscript = async (id) => {
    setError('')
    try {
      const r = await apiFetch(`/api/admin/messages/cases/${id}/conversation`)
      setTranscript(r.data)
    } catch (e) {
      setError(e.message)
    }
  }

  const exportTranscript = async (caseId) => {
    const res = await fetch(`${API_BASE}/api/admin/messages/cases/${caseId}/conversation?export=csv`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const csv = await res.text()
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `footfrica-transcript-${caseId}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const applyRestriction = async (e) => {
    e.preventDefault()
    if (!restrictModal || !selectedRestrictions.length || busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      await apiFetch(`/api/admin/messages/cases/${restrictModal.id}/restrict-sender`, {
        method: 'POST',
        body: JSON.stringify({ restrictions: selectedRestrictions, reason }),
      })
      setRestrictModal(null); setSelectedRestrictions([]); setReason('')
      setNotice('Sender messaging restrictions applied.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const visibleMessages = (transcript?.messages || []).filter((m) => !onlyFlagged || (m.risk_signals && m.risk_signals.length > 0))

  return (
    <AdminLayout
      title="Messages Review"
      subtitle="Read-only safety review of reported conversations and suspicious trial outreach."
    >
      {error && <p style={{ color: '#dc2626', margin: 0 }}>{error}</p>}
      {notice && <p style={{ color: '#006400', background: '#eaf4ec', padding: 10, borderRadius: 10, margin: 0 }}>{notice}</p>}

      <div className="adm-tabs">
        {['all', 'pending', 'urgent', 'trial_alerts', 'harassment', 'resolved'].map((t) => (
          <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
            {t.replace('_', ' ')}
          </button>
        ))}
      </div>

      <section className="adm-card" style={{ padding: 0 }}>
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>Case</th>
                <th>Sender</th>
                <th>Reason</th>
                <th>Severity</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {cases.length ? cases.map((c) => (
                <tr key={c.id}>
                  <td><strong>{c.case_code}</strong></td>
                  <td>@{c.subject?.username || '—'}</td>
                  <td>{c.reason}</td>
                  <td><span className="adm-badge red">{c.severity}</span></td>
                  <td>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="adm-btn secondary" onClick={() => openTranscript(c.id)}>View full conversation</button>
                      <button type="button" className="adm-btn danger" onClick={() => setRestrictModal(c)}>Restrict sender</button>
                    </div>
                  </td>
                </tr>
              )) : (
                <tr><td colSpan={5} style={{ padding: 24, color: '#64748b' }}>No reported message cases in this tab.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {transcript && (
        <div className="adm-drawer-backdrop" onClick={() => setTranscript(null)}>
          <aside className="adm-drawer" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <span className="adm-badge red">READ-ONLY SAFETY REVIEW</span>
                <h2 style={{ margin: '6px 0 0' }}>Full Conversation ({transcript.case?.case_code})</h2>
              </div>
              <button type="button" className="adm-btn secondary" onClick={() => setTranscript(null)}>Close</button>
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="checkbox" checked={onlyFlagged} onChange={(e) => setOnlyFlagged(e.target.checked)} />
                Show only flagged
              </label>
              <button type="button" className="adm-btn secondary" style={{ marginLeft: 'auto' }} onClick={() => exportTranscript(transcript.case.id)}>
                Export transcript
              </button>
            </div>
            <div style={{ display: 'grid', gap: 10 }}>
              {visibleMessages.map((m) => (
                <div key={m.id} className="adm-card" style={{ borderColor: m.risk_signals?.length ? '#fca5a5' : undefined }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#64748b' }}>
                    <strong>{m.sender?.display_name || m.sender_id}</strong>
                    <span>{new Date(m.created_at).toLocaleString()}</span>
                  </div>
                  <p style={{ margin: '6px 0' }}>{m.content}</p>
                  {(m.risk_signals || []).map((s) => (
                    <span key={s.code} className="adm-badge red" style={{ marginRight: 6 }}>{s.label}</span>
                  ))}
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      {restrictModal && (
        <div className="adm-modal-backdrop" onClick={() => setRestrictModal(null)}>
          <form className="adm-modal" onClick={(e) => e.stopPropagation()} onSubmit={applyRestriction}>
            <h2 style={{ margin: 0 }}>Restrict sender messaging?</h2>
            {MSG_RESTRICTIONS.map(([key, label]) => (
              <label key={key} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="checkbox"
                  checked={selectedRestrictions.includes(key)}
                  onChange={(e) =>
                    setSelectedRestrictions((prev) => (e.target.checked ? [...prev, key] : prev.filter((x) => x !== key)))
                  }
                />
                {label}
              </label>
            ))}
            <textarea className="adm-textarea" required rows={3} placeholder="Reason is required for this action..." value={reason} onChange={(e) => setReason(e.target.value)} />
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="adm-btn secondary" onClick={() => setRestrictModal(null)}>Cancel</button>
              <button className="adm-btn danger" disabled={busy || !selectedRestrictions.length}>Apply Restriction</button>
            </div>
          </form>
        </div>
      )}
    </AdminLayout>
  )
}
