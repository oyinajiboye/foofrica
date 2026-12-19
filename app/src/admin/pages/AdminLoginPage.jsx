import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import '../styles/admin.css'

export default function AdminLoginPage() {
  const { apiFetch, saveSession } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      })
      const data = res.data || res
      if (!data?.profile?.is_admin) {
        throw new Error('This account does not have Footfrica admin privileges.')
      }
      saveSession(data.access_token, data.profile, data.refresh_token)
      navigate('/admin')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="adm-login-page">
      <div style={{ width: 'min(440px, 100%)', display: 'grid', gap: 20 }}>
        <div style={{ textAlign: 'center' }}>
          <img src="/logo-landscape-color.png" alt="Footfrica" style={{ height: 52 }} />
        </div>
        <div className="adm-login-card">
          <div>
            <h1 style={{ margin: 0, fontSize: 26 }}>Welcome back</h1>
            <p style={{ margin: '6px 0 0', color: '#64748b' }}>Sign in to access the Footfrica admin dashboard.</p>
          </div>
          {error && <p role="alert" style={{ color: '#dc2626', background: '#fef2f2', padding: 10, borderRadius: 10, margin: 0 }}>{error}</p>}
          <form onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
            <label style={{ display: 'grid', gap: 6, fontWeight: 500 }}>
              Email address
              <input
                className="adm-input"
                type="email"
                required
                placeholder="admin@footfrica.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label style={{ display: 'grid', gap: 6, fontWeight: 500 }}>
              <span style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Password</span>
                <Link to="/forgot-password" style={{ color: '#006400', textDecoration: 'none', fontSize: 13 }}>Forgot password?</Link>
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="adm-input"
                  style={{ flex: 1 }}
                  type={showPass ? 'text' : 'password'}
                  required
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button type="button" className="adm-btn secondary" onClick={() => setShowPass((v) => !v)}>
                  {showPass ? 'Hide' : 'Show'}
                </button>
              </div>
            </label>
            <button className="adm-btn" style={{ justifyContent: 'center', padding: '12px 16px' }} disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        </div>
        <p style={{ textAlign: 'center', color: '#94a3b8', fontSize: 13, margin: 0 }}>
          Authorized Footfrica team members only.
        </p>
      </div>
    </div>
  )
}
