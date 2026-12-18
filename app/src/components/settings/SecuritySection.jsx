import { useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'

export function SecuritySection({ onNotice, onError }) {
  const { apiFetch, saveSession, user } = useAuth()
  const [busy, setBusy] = useState(false)
  const [sessions, setSessions] = useState([])
  const [events, setEvents] = useState([])
  const [factors, setFactors] = useState([])
  const [enrollData, setEnrollData] = useState(null)
  const [verifyCode, setVerifyCode] = useState('')

  const loadSecurity = async () => {
    try {
      const [s, e, a] = await Promise.all([
        apiFetch('/api/settings/security/sessions'),
        apiFetch('/api/settings/security/events'),
        apiFetch('/api/settings/account'),
      ])
      setSessions(s.data || [])
      setEvents(e.data?.data || e.data || [])
      setFactors(a.data?.mfa_factors || [])
    } catch {
      // ignore if offline
    }
  }

  useEffect(() => {
    const t = setTimeout(() => { loadSecurity() }, 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiFetch])

  const startMfa = async () => {
    if (busy) return
    setBusy(true); onError('')
    try {
      const r = await apiFetch('/api/settings/security/mfa', { method: 'POST', body: JSON.stringify({ friendly_name: 'Footfrica Authenticator' }) })
      setEnrollData(r.data)
    } catch (e) {
      onError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const confirmMfa = async (e) => {
    e.preventDefault()
    if (!enrollData?.id || busy) return
    setBusy(true); onError(''); onNotice('')
    try {
      const ch = await apiFetch(`/api/settings/security/mfa/${enrollData.id}/challenge`, { method: 'POST', body: '{}' })
      const ver = await apiFetch(`/api/settings/security/mfa/${enrollData.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({ challenge_id: ch.data.id, code: verifyCode.trim() }),
      })
      if (ver.data?.access_token) saveSession(ver.data.access_token, user, ver.data.refresh_token)
      setEnrollData(null); setVerifyCode('')
      await loadSecurity()
      onNotice('Two-factor authentication enabled.')
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const revokeSession = async (id) => {
    if (busy) return
    setBusy(true); onError('')
    try {
      await apiFetch(`/api/settings/security/sessions/${id}`, { method: 'DELETE' })
      await loadSecurity()
    } catch (e) {
      onError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const revokeAllOther = async () => {
    if (busy) return
    setBusy(true); onError(''); onNotice('')
    try {
      await apiFetch('/api/settings/security/sessions', { method: 'DELETE' })
      await loadSecurity()
      onNotice('Signed out of other devices.')
    } catch (e) {
      onError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <section className="ff-panel">
        <h3>Password</h3>
        <form
          className="settings-account-form"
          onSubmit={async (e) => {
            e.preventDefault()
            if (busy) return
            setBusy(true); onError(''); onNotice('')
            const f = Object.fromEntries(new FormData(e.currentTarget))
            try {
              await apiFetch('/api/settings/account/password', { method: 'PUT', body: JSON.stringify(f) })
              e.currentTarget.reset()
              onNotice('Password updated.')
            } catch (err) {
              onError(err.message)
            } finally {
              setBusy(false)
            }
          }}
        >
          <label className="ff-field">Current password<input name="current_password" type="password" required /></label>
          <label className="ff-field">New password (8+ chars)<input name="new_password" type="password" minLength={8} required /></label>
          <button disabled={busy}>Update password</button>
        </form>
      </section>

      <section className="ff-panel" style={{ marginTop: 16 }}>
        <h3>Two-Factor Authentication (2FA)</h3>
        <p style={{ color: '#666', marginBottom: 12 }}>Add an extra layer of security with an authenticator app.</p>
        {factors.length > 0 ? (
          <div>
            {factors.map((f) => (
              <div key={f.id} className="settings-layer-row">
                <div><strong>{f.friendly_name || 'Authenticator App'}</strong> <small>({f.status})</small></div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true); onError('')
                    try {
                      await apiFetch(`/api/settings/security/mfa/${f.id}`, { method: 'DELETE' })
                      await loadSecurity()
                      onNotice('2FA factor removed.')
                    } catch (err) {
                      onError(err.message)
                    } finally {
                      setBusy(false)
                    }
                  }}
                >
                  Disable
                </button>
              </div>
            ))}
          </div>
        ) : enrollData ? (
          <form onSubmit={confirmMfa} style={{ display: 'grid', gap: 12, maxWidth: 420 }}>
            {enrollData.totp?.qr_code && <img src={enrollData.totp.qr_code} alt="Scan QR code in authenticator app" style={{ width: 180, height: 180 }} />}
            {enrollData.totp?.secret && <p>Manual secret: <code>{enrollData.totp.secret}</code></p>}
            <label className="ff-field">6-digit verification code<input value={verifyCode} onChange={(e) => setVerifyCode(e.target.value)} maxLength={6} required /></label>
            <div style={{ display: 'flex', gap: 8 }}>
              <button disabled={busy}>Verify & Enable</button>
              <button type="button" onClick={() => setEnrollData(null)}>Cancel</button>
            </div>
          </form>
        ) : (
          <button type="button" disabled={busy} onClick={startMfa}>Set up 2FA</button>
        )}
      </section>

      <section className="ff-panel" style={{ marginTop: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3>Active Sessions</h3>
          <button type="button" disabled={busy} onClick={revokeAllOther}>Sign out other devices</button>
        </div>
        {sessions.length ? sessions.map((s) => (
          <div key={s.id} className="settings-layer-row">
            <div>
              <strong>{s.device || 'Unknown device'}</strong>
              <small style={{ display: 'block', color: '#666' }}>
                {s.is_current ? 'Current session · Active now' : `Last active ${new Date(s.last_seen_at).toLocaleString()}`}
              </small>
            </div>
            {!s.is_current && <button type="button" disabled={busy} onClick={() => revokeSession(s.id)}>Remove</button>}
          </div>
        )) : <p style={{ color: '#666' }}>No active sessions recorded yet.</p>}
      </section>

      <section className="ff-panel" style={{ marginTop: 16 }}>
        <h3>Recent Security Activity</h3>
        {events.length ? events.slice(0, 10).map((ev) => (
          <div key={ev.id} className="settings-layer-row">
            <span>{ev.event} {ev.device ? `· ${ev.device}` : ''}</span>
            <small style={{ color: '#666' }}>{new Date(ev.created_at).toLocaleString()}</small>
          </div>
        )) : <p style={{ color: '#666' }}>No recent security events.</p>}
      </section>
    </>
  )
}
