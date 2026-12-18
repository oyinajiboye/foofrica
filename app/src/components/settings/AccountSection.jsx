import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

const LANGUAGES = [
  ['en', 'English'],
  ['fr', 'Français'],
  ['pt', 'Português'],
  ['ar', 'العربية'],
  ['sw', 'Kiswahili'],
]

const TIMEZONES = [
  'Africa/Lagos',
  'Africa/Accra',
  'Africa/Nairobi',
  'Africa/Johannesburg',
  'Africa/Cairo',
  'Europe/London',
  'UTC',
]

export function AccountSection({ settings, onRefreshSettings, onNotice, onError }) {
  const { user, apiFetch, saveSession, accessToken } = useAuth()
  const [busy, setBusy] = useState(false)
  const [account, setAccount] = useState(null)
  const [phoneInput, setPhoneInput] = useState('')
  const [otpInput, setOtpInput] = useState('')
  const [otpSent, setOtpSent] = useState(false)

  useEffect(() => {
    apiFetch('/api/settings/account').then((r) => {
      setAccount(r.data)
      if (r.data?.phone) setPhoneInput(r.data.phone)
    }).catch(() => {})
  }, [apiFetch])

  const saveAccount = async (event) => {
    event.preventDefault()
    if (busy) return
    setBusy(true); onError(''); onNotice('')
    const f = Object.fromEntries(new FormData(event.currentTarget))
    let next = { ...user }
    try {
      if (f.display_name !== user.display_name) {
        await apiFetch('/api/profiles/me', { method: 'PUT', body: JSON.stringify({ display_name: f.display_name }) })
        next.display_name = f.display_name
      }
      if (f.username !== user.username) {
        await apiFetch('/api/settings/account/username', { method: 'PUT', body: JSON.stringify({ new_username: f.username }) })
        next.username = f.username
      }
      await apiFetch('/api/settings/account/profile', {
        method: 'PUT',
        body: JSON.stringify({
          location: f.location || undefined,
          website_url: f.website_url || undefined,
          country: f.country || undefined,
          city: f.city || undefined,
        }),
      })
      if (f.language || f.timezone) {
        await apiFetch('/api/settings', {
          method: 'PUT',
          body: JSON.stringify({
            ...(f.language ? { language: f.language } : {}),
            ...(f.timezone ? { timezone: f.timezone } : {}),
          }),
        })
        await onRefreshSettings?.()
      }
      next = { ...next, location: f.location, website_url: f.website_url, country: f.country, city: f.city }
      saveSession(accessToken, next)
      onNotice('Account changes saved.')
    } catch (e) {
      onError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const sendPhoneOtp = async () => {
    if (!phoneInput.trim() || busy) return
    setBusy(true); onError(''); onNotice('')
    try {
      await apiFetch('/api/settings/account/phone', { method: 'PUT', body: JSON.stringify({ phone: phoneInput.trim() }) })
      setOtpSent(true)
      onNotice('Verification code sent to your phone.')
    } catch (e) {
      onError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const verifyPhoneOtp = async () => {
    if (!otpInput.trim() || busy) return
    setBusy(true); onError(''); onNotice('')
    try {
      const r = await apiFetch('/api/settings/account/phone/verify', {
        method: 'POST',
        body: JSON.stringify({ phone: phoneInput.trim(), token: otpInput.trim() }),
      })
      if (r.data?.access_token) saveSession(r.data.access_token, user, r.data.refresh_token)
      setOtpSent(false); setOtpInput('')
      onNotice('Phone number verified.')
    } catch (e) {
      onError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const linkProvider = async (provider) => {
    if (busy) return
    setBusy(true); onError('')
    try {
      const r = await apiFetch(`/api/settings/account/identities/${provider}`, { method: 'POST', body: '{}' })
      if (r.data?.verifier) sessionStorage.setItem('ff_oauth_verifier', r.data.verifier)
      if (r.data?.url) window.location.assign(r.data.url)
    } catch (e) {
      onError(e.message)
      setBusy(false)
    }
  }

  const unlinkProvider = async (identityId) => {
    if (busy) return
    setBusy(true); onError(''); onNotice('')
    try {
      await apiFetch(`/api/settings/account/identities/${identityId}`, { method: 'DELETE' })
      setAccount((prev) => prev ? { ...prev, identities: (prev.identities || []).filter((i) => i.id !== identityId) } : prev)
      onNotice('Connected account unlinked.')
    } catch (e) {
      onError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const identities = account?.identities || []

  return (
    <>
      <section className="ff-panel">
        <form className="settings-account-form" key={`${user.display_name}-${user.username}-${settings?.language}`} onSubmit={saveAccount}>
          <label className="ff-field">Full name<input name="display_name" required minLength={2} maxLength={60} defaultValue={user.display_name} /></label>
          <label className="ff-field">Username<input name="username" required minLength={3} maxLength={30} pattern="[a-z0-9_]+" defaultValue={user.username} /></label>
          <label className="ff-field">Country<input name="country" defaultValue={user.country || ''} placeholder="e.g. Nigeria" /></label>
          <label className="ff-field">City<input name="city" defaultValue={user.city || ''} placeholder="e.g. Lagos" /></label>
          <label className="ff-field">Language
            <select name="language" defaultValue={settings?.language || 'en'}>
              {LANGUAGES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select>
          </label>
          <label className="ff-field">Time zone
            <select name="timezone" defaultValue={settings?.timezone || 'Africa/Lagos'}>
              {TIMEZONES.map((tz) => <option key={tz} value={tz}>{tz}</option>)}
            </select>
          </label>
          <label className="ff-field">Location<input name="location" defaultValue={user.location || ''} placeholder="Lagos, Nigeria" /></label>
          <label className="ff-field">Website<input name="website_url" type="url" defaultValue={user.website_url || ''} placeholder="https://..." /></label>
          <div className="settings-account-footer">
            <p>Manage your football details and profile layers in <Link to="?section=profile">Profile</Link>.</p>
            <button disabled={busy}>Save changes</button>
            <button type="reset" disabled={busy}>Cancel</button>
          </div>
        </form>
      </section>

      <section className="ff-panel" style={{ marginTop: 16 }}>
        <h3>Phone Verification</h3>
        <div className="settings-inline-row">
          <label className="ff-field" style={{ flex: 1 }}>
            Phone number (E.164)
            <input value={phoneInput} onChange={(e) => setPhoneInput(e.target.value)} placeholder="+2348012345678" />
          </label>
          <button type="button" disabled={busy || !phoneInput.trim()} onClick={sendPhoneOtp}>Send OTP</button>
        </div>
        {otpSent && (
          <div className="settings-inline-row" style={{ marginTop: 10 }}>
            <label className="ff-field" style={{ flex: 1 }}>
              Enter 6-digit OTP
              <input value={otpInput} onChange={(e) => setOtpInput(e.target.value)} placeholder="123456" maxLength={10} />
            </label>
            <button type="button" disabled={busy || !otpInput.trim()} onClick={verifyPhoneOtp}>Verify phone</button>
          </div>
        )}
      </section>

      <section className="ff-panel" style={{ marginTop: 16 }}>
        <h3>Connected Accounts</h3>
        <p style={{ color: '#666', marginBottom: 12 }}>Link Google or Apple for faster sign-in.</p>
        {['google', 'apple'].map((provider) => {
          const linked = identities.find((i) => i.provider === provider)
          return (
            <div key={provider} className="settings-layer-row">
              <div>
                <strong style={{ textTransform: 'capitalize' }}>{provider}</strong>
                <small style={{ display: 'block', color: '#666' }}>{linked ? 'Connected' : 'Not connected'}</small>
              </div>
              {linked ? (
                <button type="button" disabled={busy} onClick={() => unlinkProvider(linked.id)}>Disconnect</button>
              ) : (
                <button type="button" disabled={busy} onClick={() => linkProvider(provider)}>Connect</button>
              )}
            </div>
          )
        })}
      </section>

      <details id="settings-Change-email" className="ff-panel" style={{ marginTop: 16 }}>
        <summary>Change email ({account?.email || user.email || 'not set'})</summary>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (busy) return
            setBusy(true); onError(''); onNotice('')
            const f = Object.fromEntries(new FormData(e.currentTarget))
            try {
              await apiFetch('/api/settings/account/email', { method: 'PUT', body: JSON.stringify(f) })
              onNotice('Confirmation email sent to the new address.')
            } catch (err) {
              onError(err.message)
            } finally {
              setBusy(false)
            }
          }}
        >
          <label className="ff-field">New email<input name="new_email" type="email" required /></label>
          <label className="ff-field">Current password<input name="password" type="password" required /></label>
          <button disabled={busy}>Update email</button>
        </form>
      </details>
    </>
  )
}
