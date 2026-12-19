import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

const ROLES = [
  ['player', 'Player Profile', 'Add position, club history, stats, and highlights.'],
  ['coach', 'Coach Profile', 'Add coaching credentials, certifications, and mentorship.'],
  ['scout', 'Scout / Agent Profile', 'Add scouting regions, positions of interest, and agency info.'],
  ['club', 'Club / Academy Admin', 'Manage an official club or academy page on Footfrica.'],
  ['fan', 'Fan Profile', 'Customize your supporter identity and football interests.'],
]

export function ProfileLayersSection({ onNotice, onError }) {
  const { user, apiFetch, saveSession, accessToken } = useAuth()
  const [layers, setLayers] = useState([{ role: user.user_type, is_verified: !!user.is_verified }])
  const [activeRole, setActiveRole] = useState(user.user_type)
  const [busy, setBusy] = useState(false)

  const loadLayers = async () => {
    try {
      const r = await apiFetch('/api/settings/layers')
      const rows = r.data?.layers || []
      setLayers(rows.length ? rows : [{ role: user.user_type, is_verified: !!user.is_verified }])
      if (r.data?.active_role) setActiveRole(r.data.active_role)
    } catch {
      // Fallback to single active role if endpoint unavailable
      setLayers([{ role: user.user_type, is_verified: !!user.is_verified }])
    }
  }

  useEffect(() => {
    const t = setTimeout(() => { loadLayers() }, 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiFetch])

  const act = async (fn, msg) => {
    if (busy) return
    setBusy(true); onError(''); onNotice('')
    try {
      await fn()
      await loadLayers()
      const me = await apiFetch('/api/auth/me')
      if (me.data) saveSession(accessToken, me.data)
      onNotice(msg)
    } catch (e) {
      onError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <section className="ff-panel">
        <h3>Your football profile</h3>
        <p style={{ color: '#666', marginBottom: 12 }}>Update your photo, bio, football details, and availability.</p>
        <Link to="/profile?tab=About&edit=true">Edit profile</Link>
      </section>

      <section className="ff-panel" style={{ marginTop: 16 }}>
        <h3>Profile Layers</h3>
        <p style={{ color: '#666', marginBottom: 16 }}>
          Your Footfrica account supports multiple football roles. Enable layers and switch your active role anytime without losing verification.
        </p>
        <div className="settings-layers-list">
          {ROLES.map(([role, title, desc]) => {
            const enabled = layers.find((l) => l.role === role)
            const isActive = activeRole === role
            return (
              <div key={role} className="settings-layer-row">
                <div>
                  <strong>{title}</strong>
                  {isActive && <span className="settings-pill active">Active</span>}
                  {enabled?.is_verified && <span className="settings-pill verified">Verified</span>}
                  {!enabled && <span className="settings-pill">Not set up</span>}
                  <small style={{ display: 'block', color: '#666', marginTop: 4 }}>{desc}</small>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {!enabled ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => act(() => apiFetch('/api/settings/layers', { method: 'POST', body: JSON.stringify({ role }) }), `${title} added.`)}
                    >
                      Set up
                    </button>
                  ) : (
                    <>
                      {!isActive && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => act(() => apiFetch(`/api/settings/layers/${role}/active`, { method: 'PUT', body: '{}' }), `Switched active role to ${role}.`)}
                        >
                          Switch active
                        </button>
                      )}
                      {!isActive && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => act(() => apiFetch(`/api/settings/layers/${role}`, { method: 'DELETE' }), `${title} removed.`)}
                        >
                          Remove
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </section>
    </>
  )
}
