import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { API_BASE } from '../../lib/api'
import { AdminLayout } from '../components/AdminLayout'

export default function AdminHighlightsPage() {
  const { apiFetch, accessToken } = useAuth()
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  const [videos, setVideos] = useState([])
  const [selected, setSelected] = useState(null)
  const [editMeta, setEditMeta] = useState(null)
  const [modal, setModal] = useState(null) // { action: 'approve'|'request_info'|'remove'|'flag'|'escalate', video }
  const [reason, setReason] = useState('')
  const [severity, setSeverity] = useState('medium')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    if (!accessToken) return
    setError('')
    const qs = new URLSearchParams({ tab, limit: '30' })
    if (search.trim()) qs.set('search', search.trim())
    const r = await apiFetch(`/api/admin/highlights?${qs.toString()}`)
    const rows = r.data?.data || []
    setVideos(rows)
    if (rows.length && !selected) setSelected(rows[0])
  }, [accessToken, apiFetch, tab, search, selected])

  useEffect(() => {
    const t = setTimeout(() => { load().catch((e) => setError(e.message)) }, 0)
    return () => clearTimeout(t)
  }, [load])

  const saveMetadata = async (e) => {
    e.preventDefault()
    if (!editMeta || busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      await apiFetch(`/api/admin/highlights/${editMeta.id}/metadata`, {
        method: 'PUT',
        body: JSON.stringify({
          title: editMeta.title,
          description: editMeta.description || '',
          match_type: editMeta.match_type || '',
          position_played: editMeta.position_played || '',
        }),
      })
      setEditMeta(null)
      setNotice('Highlight metadata updated.')
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const submitAction = async (e) => {
    e.preventDefault()
    if (!modal || busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      await apiFetch(`/api/admin/highlights/${modal.video.id}/action`, {
        method: 'POST',
        body: JSON.stringify({
          action: modal.action,
          reason: reason || undefined,
          severity,
          mark_metadata_reviewed: modal.action === 'approve',
        }),
      })
      setModal(null)
      setReason('')
      setNotice(`Highlight ${modal.action} recorded.`)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const exportCsv = async () => {
    const res = await fetch(`${API_BASE}/api/admin/highlights?tab=${tab}&export=csv`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const csv = await res.text()
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'footfrica-highlights-review.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <AdminLayout
      title="Highlights Review"
      subtitle="Review uploaded football highlight videos, resolve flags, and verify metadata."
      actions={<button type="button" className="adm-btn secondary" onClick={exportCsv}>Export list CSV</button>}
    >
      {error && <p style={{ color: '#dc2626', margin: 0 }}>{error}</p>}
      {notice && <p style={{ color: '#006400', background: '#eaf4ec', padding: 10, borderRadius: 10, margin: 0 }}>{notice}</p>}

      <div className="adm-tabs">
        {['all', 'flagged', 'reported', 'removed', 'approved', 'processing'].map((t) => (
          <button key={t} className={tab === t ? 'active' : ''} onClick={() => { setTab(t); setSelected(null) }}>
            {t === 'all' ? 'All Highlights' : t}
          </button>
        ))}
        <input className="adm-input" style={{ marginLeft: 'auto' }} placeholder="Search highlights..." value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="adm-split">
        <section className="adm-card" style={{ padding: 0 }}>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Highlight</th>
                  <th>Uploader</th>
                  <th>Position</th>
                  <th>Review Status</th>
                </tr>
              </thead>
              <tbody>
                {videos.length ? videos.map((v) => (
                  <tr key={v.id} style={{ cursor: 'pointer', background: selected?.id === v.id ? '#eaf4ec' : undefined }} onClick={() => setSelected(v)}>
                    <td><strong>{v.title || 'Untitled highlight'}</strong></td>
                    <td>@{v.uploader?.username || 'player'}</td>
                    <td>{v.position_played || '—'}</td>
                    <td><span className="adm-badge amber">{v.review?.status || v.status}</span></td>
                  </tr>
                )) : (
                  <tr><td colSpan={4} style={{ padding: 24, color: '#64748b' }}>No highlights in this tab.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="adm-card">
          {selected ? (
            <div style={{ display: 'grid', gap: 12 }}>
              <h2 style={{ margin: 0 }}>{selected.title || 'Highlight Review'}</h2>
              <p style={{ margin: 0, color: '#64748b' }}>
                @{selected.uploader?.username} · {selected.match_type || 'Match'} · {selected.position_played || 'Position unset'}
              </p>
              {selected.cloudflare_playback_url && (
                <iframe title={selected.title || 'Highlight'} src={selected.cloudflare_playback_url} style={{ width: '100%', height: 240, borderRadius: 12, border: 0, background: '#0f172a' }} />
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="adm-btn secondary" onClick={() => setEditMeta({ ...selected })}>Edit Metadata</button>
                <button type="button" className="adm-btn" onClick={() => setModal({ action: 'approve', video: selected })}>Approve</button>
                <button type="button" className="adm-btn secondary" onClick={() => setModal({ action: 'request_info', video: selected })}>Request Info</button>
                <button type="button" className="adm-btn secondary" onClick={() => setModal({ action: 'flag', video: selected })}>Flag</button>
                <button type="button" className="adm-btn danger" onClick={() => setModal({ action: 'escalate', video: selected })}>Escalate</button>
                <button type="button" className="adm-btn danger" onClick={() => setModal({ action: 'remove', video: selected })}>Remove</button>
              </div>
            </div>
          ) : (
            <p style={{ color: '#64748b' }}>Select a highlight to review.</p>
          )}
        </section>
      </div>

      {editMeta && (
        <div className="adm-modal-backdrop" onClick={() => setEditMeta(null)}>
          <form className="adm-modal" onClick={(e) => e.stopPropagation()} onSubmit={saveMetadata}>
            <h2 style={{ margin: 0 }}>Edit Highlight Metadata</h2>
            <input className="adm-input" required value={editMeta.title || ''} onChange={(e) => setEditMeta({ ...editMeta, title: e.target.value })} placeholder="Title" />
            <input className="adm-input" value={editMeta.match_type || ''} onChange={(e) => setEditMeta({ ...editMeta, match_type: e.target.value })} placeholder="Match type (league, friendly, training)" />
            <input className="adm-input" value={editMeta.position_played || ''} onChange={(e) => setEditMeta({ ...editMeta, position_played: e.target.value })} placeholder="Position played (e.g. LW)" />
            <textarea className="adm-textarea" rows={3} value={editMeta.description || ''} onChange={(e) => setEditMeta({ ...editMeta, description: e.target.value })} placeholder="Caption" />
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="adm-btn secondary" onClick={() => setEditMeta(null)}>Cancel</button>
              <button className="adm-btn" disabled={busy}>Save metadata</button>
            </div>
          </form>
        </div>
      )}

      {modal && (
        <div className="adm-modal-backdrop" onClick={() => setModal(null)}>
          <form className="adm-modal" onClick={(e) => e.stopPropagation()} onSubmit={submitAction}>
            <h2 style={{ margin: 0, textTransform: 'capitalize' }}>{modal.action.replace('_', ' ')} highlight</h2>
            <select className="adm-select" value={severity} onChange={(e) => setSeverity(e.target.value)}>
              {['low', 'medium', 'high', 'urgent'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <textarea className="adm-textarea" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason / note..." />
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="adm-btn secondary" onClick={() => setModal(null)}>Cancel</button>
              <button className={`adm-btn ${modal.action === 'remove' || modal.action === 'escalate' ? 'danger' : ''}`} disabled={busy}>Confirm</button>
            </div>
          </form>
        </div>
      )}
    </AdminLayout>
  )
}
