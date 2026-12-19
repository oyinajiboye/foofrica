import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { API_BASE } from '../../lib/api'
import { AdminLayout } from '../components/AdminLayout'

const RESTRICTION_OPTIONS = [
  ['messaging', 'Restrict messaging'],
  ['posting', 'Restrict posting'],
  ['comments', 'Restrict comments'],
  ['highlights_upload', 'Restrict highlights upload'],
  ['opportunity_posting', 'Restrict opportunity posting'],
  ['profile_discovery', 'Restrict profile discovery'],
]

const INFO_ITEMS = ['Profile photo', 'Club history', 'Highlight video', 'Identity proof']

export default function AdminUsersPage({ initialView = 'users' }) {
  const { apiFetch, accessToken } = useAuth()
  const [viewTab, setViewTab] = useState(initialView)
  const [verifications, setVerifications] = useState([])
  const [loadingVerifs, setLoadingVerifs] = useState(initialView === 'verification')
  const [users, setUsers] = useState([])
  const [total, setTotal] = useState(0)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [verifiedFilter, setVerifiedFilter] = useState('')
  const [locationFilter, setLocationFilter] = useState('')
  const [page, setPage] = useState(1)

  const [selectedUser, setSelectedUser] = useState(null)
  const [verifDrawer, setVerifDrawer] = useState(null)
  const [modal, setModal] = useState(null) // { type: 'note'|'restrict'|'suspend'|'info'|'ban', user }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // Modal form states
  const [noteCategory, setNoteCategory] = useState('general')
  const [noteBody, setNoteBody] = useState('')
  const [selectedRestrictions, setSelectedRestrictions] = useState([])
  const [actionReason, setActionReason] = useState('')
  const [suspendHours, setSuspendHours] = useState(24)
  const [requestedItems, setRequestedItems] = useState(['Identity proof'])
  const [banConfirm, setBanConfirm] = useState(false)

  const loadUsers = useCallback(async () => {
    if (!accessToken) return
    setError('')
    const qs = new URLSearchParams({ page: String(page), limit: '25' })
    if (search.trim()) qs.set('search', search.trim())
    if (roleFilter) qs.set('user_type', roleFilter)
    if (verifiedFilter) qs.set('is_verified', verifiedFilter)
    if (locationFilter.trim()) qs.set('location', locationFilter.trim())

    const r = await apiFetch(`/api/admin/users?${qs.toString()}`)
    setUsers(r.data?.data || [])
    setTotal(r.data?.total || 0)
  }, [accessToken, apiFetch, page, search, roleFilter, verifiedFilter, locationFilter])

  const loadVerifications = useCallback(async () => {
    if (!accessToken) return
    setError('')
    setLoadingVerifs(true)
    try {
      const r = await apiFetch('/api/admin/verifications?status=all&limit=50')
      setVerifications(r.data?.data || [])
    } finally {
      setLoadingVerifs(false)
    }
  }, [accessToken, apiFetch])

  useEffect(() => {
    if (!accessToken) return
    const t = setTimeout(() => {
      if (viewTab === 'verification') loadVerifications().catch((e) => setError(e.message))
      else loadUsers().catch((e) => setError(e.message))
    }, 0)
    return () => clearTimeout(t)
  }, [accessToken, viewTab, loadUsers, loadVerifications])

  const openUserDetail = async (id) => {
    setError('')
    try {
      const r = await apiFetch(`/api/admin/users/${id}`)
      setSelectedUser(r.data)
    } catch (e) {
      setError(e.message)
    }
  }

  const openVerificationQueue = async (userId) => {
    setError('')
    try {
      const r = await apiFetch('/api/admin/verifications?status=all&limit=50')
      const match = (r.data?.data || []).find((v) => v.user_id === userId)
      if (match) {
        const det = await apiFetch(`/api/admin/verifications/${match.id}`)
        setVerifDrawer(det.data)
      } else {
        setNotice('No verification submission found for this user.')
      }
    } catch (e) {
      setError(e.message)
    }
  }

  const exportCsv = async () => {
    const res = await fetch(`${API_BASE}/api/admin/users?export=csv&limit=100`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const csv = await res.text()
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'footfrica-users.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const submitModal = async (e) => {
    e.preventDefault()
    if (!modal || busy) return
    setBusy(true); setError(''); setNotice('')
    const uid = modal.user.id
    try {
      if (modal.type === 'note') {
        await apiFetch(`/api/admin/users/${uid}/notes`, { method: 'POST', body: JSON.stringify({ category: noteCategory, body: noteBody }) })
        setNotice('Admin note saved.')
      } else if (modal.type === 'restrict') {
        await apiFetch(`/api/admin/users/${uid}/restrict`, { method: 'POST', body: JSON.stringify({ restrictions: selectedRestrictions, reason: actionReason }) })
        setNotice('Account restrictions applied.')
      } else if (modal.type === 'suspend') {
        await apiFetch(`/api/admin/users/${uid}/suspend`, { method: 'POST', body: JSON.stringify({ reason: actionReason, duration_hours: Number(suspendHours) }) })
        setNotice('Account suspended.')
      } else if (modal.type === 'info') {
        await apiFetch(`/api/admin/users/${uid}/request-info`, { method: 'POST', body: JSON.stringify({ reason: actionReason, requested_items: requestedItems }) })
        setNotice('Information request sent.')
      } else if (modal.type === 'ban') {
        await apiFetch(`/api/admin/users/${uid}/ban`, { method: 'POST', body: JSON.stringify({ reason: actionReason, confirm: banConfirm }) })
        setNotice('Account permanently banned.')
      }
      setModal(null); setNoteBody(''); setActionReason(''); setSelectedRestrictions([]); setBanConfirm(false)
      if (selectedUser?.profile?.id === uid) await openUserDetail(uid)
      await loadUsers()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AdminLayout
      title={viewTab === 'verification' ? 'Verification Queue' : 'Users'}
      subtitle={
        viewTab === 'verification'
          ? 'Review pending player, club, scout, and coach verification requests.'
          : 'Manage people, organizations, access, and profile verification across Footfrica.'
      }
      actions={<button type="button" className="adm-btn secondary" onClick={exportCsv}>Export users CSV</button>}
    >
      {error && <p style={{ color: '#dc2626', margin: 0 }}>{error}</p>}
      {notice && <p style={{ color: '#006400', background: '#eaf4ec', padding: 10, borderRadius: 10, margin: 0 }}>{notice}</p>}

      <div className="adm-tabs">
        <button type="button" className={viewTab === 'users' ? 'active' : ''} onClick={() => setViewTab('users')}>All Users</button>
        <button type="button" className={viewTab === 'verification' ? 'active' : ''} onClick={() => setViewTab('verification')}>Verification Queue</button>
      </div>

      {viewTab === 'verification' ? (
        <section className="adm-card" style={{ padding: 0 }}>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Applicant</th>
                  <th>Role</th>
                  <th>Organization</th>
                  <th>Evidence</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loadingVerifs ? (
                  <tr><td colSpan={6} style={{ color: '#64748b', padding: 24 }}>Loading verification submissions…</td></tr>
                ) : verifications.length ? verifications.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <strong>{v.user?.display_name || 'Applicant'}</strong>
                      <div style={{ color: '#64748b', fontSize: 12 }}>@{v.user?.username || 'user'}</div>
                    </td>
                    <td><span className="adm-badge">{v.role}</span></td>
                    <td>{v.organization || '—'}</td>
                    <td>{v.evidence_url ? <a href={v.evidence_url} target="_blank" rel="noreferrer">View proof</a> : '—'}</td>
                    <td><span className={`adm-badge ${v.status === 'approved' ? 'green' : v.status === 'rejected' ? 'red' : 'amber'}`}>{v.status}</span></td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button type="button" className="adm-btn secondary" onClick={async () => {
                          const det = await apiFetch(`/api/admin/verifications/${v.id}`)
                          setVerifDrawer(det.data)
                        }}>Review</button>
                      </div>
                    </td>
                  </tr>
                )) : (
                  <tr><td colSpan={6} style={{ color: '#64748b', padding: 24 }}>No verification submissions found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
      <>
      <section className="adm-card">
        <div className="adm-toolbar">
          <input className="adm-input" style={{ flex: 1, minWidth: 220 }} placeholder="Search by name, username, club..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} />
          <select className="adm-select" value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value); setPage(1) }}>
            <option value="">All Roles</option>
            {['player', 'club', 'scout', 'coach', 'fan'].map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <select className="adm-select" value={verifiedFilter} onChange={(e) => { setVerifiedFilter(e.target.value); setPage(1) }}>
            <option value="">All Verification</option>
            <option value="true">Verified</option>
            <option value="false">Unverified</option>
          </select>
          <input className="adm-input" placeholder="Location..." value={locationFilter} onChange={(e) => { setLocationFilter(e.target.value); setPage(1) }} />
          <span className="adm-badge">{total} total users</span>
        </div>
      </section>

      <section className="adm-card" style={{ padding: 0 }}>
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Role</th>
                <th>Location</th>
                <th>Joined</th>
                <th>Verification</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.length ? users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <strong>{u.display_name}</strong>
                    <div style={{ color: '#64748b', fontSize: 12 }}>@{u.username}</div>
                  </td>
                  <td><span className="adm-badge">{u.user_type}</span></td>
                  <td>{u.location || '—'}</td>
                  <td>{new Date(u.created_at).toLocaleDateString()}</td>
                  <td>
                    <span className={`adm-badge ${u.is_verified ? 'green' : 'amber'}`}>
                      {u.is_verified ? 'Verified' : 'Unverified'}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button type="button" className="adm-btn secondary" onClick={() => openUserDetail(u.id)}>View</button>
                      <button type="button" className="adm-btn secondary" onClick={() => openVerificationQueue(u.id)}>Verification</button>
                      <button type="button" className="adm-btn secondary" onClick={() => setModal({ type: 'note', user: u })}>Note</button>
                      <button type="button" className="adm-btn secondary" onClick={() => setModal({ type: 'restrict', user: u })}>Restrict</button>
                      <button type="button" className="adm-btn secondary" onClick={() => setModal({ type: 'suspend', user: u })}>Suspend</button>
                    </div>
                  </td>
                </tr>
              )) : (
                <tr><td colSpan={6} style={{ color: '#64748b', padding: 24 }}>No users match your filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div style={{ padding: 14, display: 'flex', justifyContent: 'space-between' }}>
          <button type="button" className="adm-btn secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span>Page {page}</span>
          <button type="button" className="adm-btn secondary" disabled={users.length < 25} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      </section>
      </>
      )}

      {selectedUser && (
        <div className="adm-drawer-backdrop" onClick={() => setSelectedUser(null)}>
          <aside className="adm-drawer" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ margin: 0 }}>{selectedUser.profile.display_name}</h2>
                <small style={{ color: '#64748b' }}>@{selectedUser.profile.username} · {selectedUser.profile.user_type}</small>
              </div>
              <button type="button" className="adm-btn secondary" onClick={() => setSelectedUser(null)}>Close</button>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="adm-btn secondary" onClick={() => setModal({ type: 'note', user: selectedUser.profile })}>Add Note</button>
              <button type="button" className="adm-btn secondary" onClick={() => setModal({ type: 'info', user: selectedUser.profile })}>Request Info</button>
              <button type="button" className="adm-btn secondary" onClick={() => setModal({ type: 'restrict', user: selectedUser.profile })}>Restrict</button>
              <button type="button" className="adm-btn secondary" onClick={() => setModal({ type: 'suspend', user: selectedUser.profile })}>Suspend</button>
              <button type="button" className="adm-btn danger" onClick={() => setModal({ type: 'ban', user: selectedUser.profile })}>Ban</button>
            </div>
            <div className="adm-card">
              <strong>Account Summary</strong>
              <p>Location: {selectedUser.profile.location || 'Not set'}</p>
              <p>Reports received: {selectedUser.reports_received}</p>
              <p>Enabled layers: {(selectedUser.layers || []).map((l) => l.role).join(', ') || selectedUser.profile.user_type}</p>
            </div>
            {selectedUser.role_profiles?.player && (
              <div className="adm-card">
                <strong>Player Snapshot</strong>
                <p>Position: {selectedUser.role_profiles.player.primary_position || '—'}</p>
                <p>Foot: {selectedUser.role_profiles.player.dominant_foot || '—'} · Height: {selectedUser.role_profiles.player.height_cm || '—'} cm</p>
                <p>Availability: {selectedUser.role_profiles.player.availability || '—'}</p>
              </div>
            )}
            <div className="adm-card">
              <strong>Active Restrictions ({selectedUser.restrictions?.length || 0})</strong>
              {(selectedUser.restrictions || []).map((r) => (
                <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
                  <span>{r.restriction_type} — {r.reason}</span>
                  <button type="button" className="adm-btn secondary" onClick={async () => {
                    await apiFetch(`/api/admin/users/${selectedUser.profile.id}/restrict/${r.id}`, { method: 'DELETE' })
                    await openUserDetail(selectedUser.profile.id)
                  }}>Lift</button>
                </div>
              ))}
            </div>
            <div className="adm-card">
              <strong>Internal Admin Notes ({selectedUser.notes?.length || 0})</strong>
              {(selectedUser.notes || []).map((n) => (
                <div key={n.id} style={{ borderTop: '1px solid #f1f5f9', paddingTop: 8, marginTop: 8 }}>
                  <span className="adm-badge">{n.category}</span>
                  <p style={{ margin: '4px 0' }}>{n.body}</p>
                  <small style={{ color: '#64748b' }}>{n.author?.display_name || 'Admin'} · {new Date(n.created_at).toLocaleString()}</small>
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      {verifDrawer && (
        <div className="adm-drawer-backdrop" onClick={() => setVerifDrawer(null)}>
          <aside className="adm-drawer" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0 }}>Verification Review</h2>
              <button type="button" className="adm-btn secondary" onClick={() => setVerifDrawer(null)}>Close</button>
            </div>
            <div className="adm-card">
              <strong>{verifDrawer.user?.display_name}</strong> ({verifDrawer.role})
              <p>Status: <span className="adm-badge amber">{verifDrawer.status}</span></p>
              <p>Evidence: {verifDrawer.evidence_url ? <a href={verifDrawer.evidence_url} target="_blank" rel="noreferrer">{verifDrawer.evidence_url}</a> : 'None provided'}</p>
              <p>Note: {verifDrawer.notes || verifDrawer.note || '—'}</p>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="adm-btn" disabled={busy} onClick={async () => {
                await apiFetch(`/api/admin/verifications/${verifDrawer.id}`, { method: 'PUT', body: JSON.stringify({ decision: 'approved' }) })
                setVerifDrawer(null); await loadUsers(); setNotice('Verification approved.')
              }}>Approve</button>
              <button type="button" className="adm-btn secondary" disabled={busy} onClick={async () => {
                await apiFetch(`/api/admin/verifications/${verifDrawer.id}`, { method: 'PUT', body: JSON.stringify({ decision: 'request_info', requested_items: ['Registration proof'] }) })
                setVerifDrawer(null); setNotice('Info requested.')
              }}>Request Info</button>
              <button type="button" className="adm-btn danger" disabled={busy} onClick={async () => {
                await apiFetch(`/api/admin/verifications/${verifDrawer.id}`, { method: 'PUT', body: JSON.stringify({ decision: 'rejected', note: 'Insufficient proof' }) })
                setVerifDrawer(null); await loadUsers(); setNotice('Verification rejected.')
              }}>Reject</button>
            </div>
          </aside>
        </div>
      )}

      {modal && (
        <div className="adm-modal-backdrop" onClick={() => setModal(null)}>
          <form className="adm-modal" onClick={(e) => e.stopPropagation()} onSubmit={submitModal}>
            <h2 style={{ margin: 0 }}>
              {modal.type === 'note' && 'Add admin note'}
              {modal.type === 'restrict' && 'Restrict this account?'}
              {modal.type === 'suspend' && 'Suspend this account?'}
              {modal.type === 'info' && 'Request more information'}
              {modal.type === 'ban' && 'Ban this account?'}
            </h2>
            <p style={{ margin: 0, color: '#64748b' }}>{modal.user.display_name} (@{modal.user.username})</p>

            {modal.type === 'note' && (
              <>
                <select className="adm-select" value={noteCategory} onChange={(e) => setNoteCategory(e.target.value)}>
                  {['general', 'safety', 'verification', 'moderation', 'billing'].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <textarea className="adm-textarea" required rows={4} placeholder="Write a clear note for the admin team..." value={noteBody} onChange={(e) => setNoteBody(e.target.value)} />
              </>
            )}

            {modal.type === 'restrict' && (
              <>
                {RESTRICTION_OPTIONS.map(([key, label]) => (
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
                <textarea className="adm-textarea" required placeholder="Reason for restriction..." value={actionReason} onChange={(e) => setActionReason(e.target.value)} />
              </>
            )}

            {modal.type === 'suspend' && (
              <>
                <select className="adm-select" value={suspendHours} onChange={(e) => setSuspendHours(e.target.value)}>
                  <option value={24}>24 hours</option>
                  <option value={72}>3 days</option>
                  <option value={168}>7 days</option>
                  <option value={720}>30 days</option>
                </select>
                <textarea className="adm-textarea" required placeholder="Suspension reason..." value={actionReason} onChange={(e) => setActionReason(e.target.value)} />
              </>
            )}

            {modal.type === 'info' && (
              <>
                {INFO_ITEMS.map((item) => (
                  <label key={item} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      checked={requestedItems.includes(item)}
                      onChange={(e) =>
                        setRequestedItems((prev) => (e.target.checked ? [...prev, item] : prev.filter((x) => x !== item)))
                      }
                    />
                    {item}
                  </label>
                ))}
                <textarea className="adm-textarea" required placeholder="Explain what information is missing..." value={actionReason} onChange={(e) => setActionReason(e.target.value)} />
              </>
            )}

            {modal.type === 'ban' && (
              <>
                <p style={{ color: '#dc2626', margin: 0 }}>This action is permanent and prevents the user from accessing Footfrica.</p>
                <textarea className="adm-textarea" required placeholder="Document the reason for this permanent ban..." value={actionReason} onChange={(e) => setActionReason(e.target.value)} />
                <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="checkbox" checked={banConfirm} onChange={(e) => setBanConfirm(e.target.checked)} />
                  I understand this action is permanent.
                </label>
              </>
            )}

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="adm-btn secondary" onClick={() => setModal(null)}>Cancel</button>
              <button
                className={`adm-btn ${modal.type === 'ban' || modal.type === 'suspend' ? 'danger' : ''}`}
                disabled={busy || (modal.type === 'ban' && !banConfirm) || (modal.type === 'restrict' && !selectedRestrictions.length)}
              >
                Confirm
              </button>
            </div>
          </form>
        </div>
      )}
    </AdminLayout>
  )
}
