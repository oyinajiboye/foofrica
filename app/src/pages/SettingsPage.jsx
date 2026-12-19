import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import AppHeader, { AppIcon } from '../components/AppHeader'
import { useAuth } from '../context/AuthContext'
import { Form } from './RecruitmentPage'
import { AccountSection } from '../components/settings/AccountSection'
import { ProfileLayersSection } from '../components/settings/ProfileLayersSection'
import { NotificationsMatrixSection } from '../components/settings/NotificationsMatrixSection'
import { SecuritySection } from '../components/settings/SecuritySection'
import { BillingAndSupportSections } from '../components/settings/BillingAndSupportSections'

const SECTIONS = [
  ['account', 'Account'],
  ['profile', 'Profile'],
  ['privacy', 'Privacy & Visibility'],
  ['messaging', 'Messaging'],
  ['notifications', 'Notifications'],
  ['verification', 'Verification'],
  ['discovery', 'Discovery Preferences'],
  ['content', 'Content Preferences'],
  ['security', 'Security'],
  ['blocked', 'Blocked & Muted'],
  ['data', 'Data & Downloads'],
  ['billing', 'Billing & Premium'],
  ['help', 'Help & Support'],
  ['deactivate', 'Deactivate Account'],
]

const INTEREST_TOPICS = [
  'African talent', 'Tactical analysis', 'Match debates', 'Trials & opportunities',
  'Player highlights', 'Club updates', 'Grassroots football', 'Nigerian football', 'Scouting reports',
]

export default function SettingsPage() {
  const { user, apiFetch, clearSession, saveSession, accessToken } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const section = SECTIONS.some(([key]) => key === params.get('section')) ? params.get('section') : 'account'

  const [settings, setSettings] = useState(null)
  const [blocks, setBlocks] = useState([])
  const [mutedWord, setMutedWord] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const loadSettings = useCallback(async () => {
    try {
      const r = await apiFetch('/api/settings')
      setSettings(r.data)
    } catch (e) {
      setError(e.message)
    }
  }, [apiFetch])

  useEffect(() => {
    const t = setTimeout(() => { loadSettings() }, 0)
    return () => clearTimeout(t)
  }, [loadSettings])

  useEffect(() => {
    if (section === 'blocked') {
      apiFetch('/api/blocks').then((r) => setBlocks(r.data || [])).catch(() => {})
    }
  }, [apiFetch, section])

  const save = async (path, body, method = 'PUT') => {
    if (busy) return false
    setBusy(true); setError(''); setNotice('')
    try {
      await apiFetch(path, { method, body: JSON.stringify(body) })
      setNotice('Saved.')
      return true
    } catch (e) {
      setError(e.message)
      return false
    } finally {
      setBusy(false)
    }
  }

  const toggles = (keys) =>
    keys.map(([key, label]) => (
      <label key={key} className="ff-field settings-toggle">
        <span>
          {label}
          <input
            type="checkbox"
            checked={!!settings?.[key]}
            disabled={busy || !settings}
            onChange={async (event) => {
              const value = event.target.checked
              if (await save('/api/settings', { [key]: value })) {
                setSettings((current) => ({ ...current, [key]: value }))
              }
            }}
          />
        </span>
      </label>
    ))

  const toggleInterest = async (topic) => {
    const current = user.interests || []
    const next = current.includes(topic) ? current.filter((t) => t !== topic) : [...current, topic]
    if (await save('/api/profiles/me', { interests: next })) {
      saveSession(accessToken, { ...user, interests: next })
    }
  }

  const addMutedWord = async (e) => {
    e.preventDefault()
    const clean = mutedWord.trim().toLowerCase()
    if (!clean || !settings) return
    const next = [...new Set([...(settings.muted_words || []), clean])]
    if (await save('/api/settings', { muted_words: next })) {
      setSettings((s) => ({ ...s, muted_words: next }))
      setMutedWord('')
    }
  }

  const removeMutedWord = async (word) => {
    if (!settings) return
    const next = (settings.muted_words || []).filter((w) => w !== word)
    if (await save('/api/settings', { muted_words: next })) {
      setSettings((s) => ({ ...s, muted_words: next }))
    }
  }

  const downloadDataset = async (dataset) => {
    if (busy) return
    setBusy(true); setError('')
    try {
      const records = []
      let page = 1
      let more = true
      while (more) {
        const r = await apiFetch(`/api/account-data/export/${dataset}?page=${page++}`)
        records.push(...(r.data?.records || []))
        more = !!r.data?.hasMore
      }
      const url = URL.createObjectURL(
        new Blob([JSON.stringify({ dataset, exported_at: new Date().toISOString(), records }, null, 2)], { type: 'application/json' })
      )
      const a = document.createElement('a')
      a.href = url
      a.download = `footfrica-${dataset}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice(`Downloaded ${dataset}.`)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ff-workspace">
      <AppHeader />
      <header className="design-page-heading">
        <h1>
          <Link className="design-back" to="/feed" aria-label="Back to feed">
            <AppIcon name="back" />
          </Link>
          Settings
        </h1>
        <p>Manage your Footfrica account, privacy, notifications, and football visibility.</p>
      </header>

      <div className="design-settings">
        <aside>
          <nav className="ff-panel design-settings-nav" aria-label="Settings sections">
            {SECTIONS.map(([key, label]) => (
              <Link key={key} to={`?section=${key}`} aria-current={section === key ? 'page' : undefined}>
                <AppIcon name={{ account: 'user', profile: 'user', privacy: 'user', messaging: 'message', notifications: 'bell', discovery: 'search', content: 'video' }[key] || 'user'} size={16} />
                {label}
              </Link>
            ))}
          </nav>
          <section className="ff-panel design-settings-profile">
            <span className="design-avatar">{user.display_name?.slice(0, 1)}</span>
            <strong>{user.display_name}</strong>
            <p>@{user.username}</p>
            <p>{user.is_verified ? 'Verified account' : 'Verification pending'}</p>
            <Link to="/profile">View profile</Link>
          </section>
        </aside>

        <main className="ff-work-main">
          <h2>{SECTIONS.find(([key]) => key === section)?.[1]}</h2>
          {error && <p role="alert" className="ff-error">{error}</p>}
          {notice && <p role="status" className="settings-notice">{notice}</p>}

          {section === 'account' && (
            <AccountSection settings={settings} onRefreshSettings={loadSettings} onNotice={setNotice} onError={setError} />
          )}

          {section === 'profile' && <ProfileLayersSection onNotice={setNotice} onError={setError} />}

          {section === 'privacy' && settings && (
            <section className="ff-panel">
              <h3>Profile visibility</h3>
              <Form
                busy={busy}
                fields={[{ name: 'profile_visibility', label: 'Who can see your profile?', options: [{ value: 'public', label: 'Public — Anyone' }, { value: 'members', label: 'Members only' }, { value: 'private', label: 'Private — Only me' }], value: settings.profile_visibility }]}
                onSubmit={(f) => save('/api/settings', f)}
              />
              <h3 style={{ marginTop: 20 }}>Player Discovery Visibility</h3>
              {toggles([
                ['show_in_search', 'Show my profile in player search'],
                ['show_to_recruiters', 'Show my profile to scouts and clubs'],
                ['show_in_highlights', 'Show my profile in Highlights discovery'],
                ['show_location', 'Show my location on profile'],
                ['show_age', 'Show my age'],
                ['show_height_weight', 'Show my height and weight'],
                ['show_stats', 'Show my stats'],
                ['show_club_history', 'Show my club history'],
                ['show_online_status', 'Show online status'],
              ])}
              <h3 style={{ marginTop: 20 }}>Activity Visibility</h3>
              {toggles([
                ['show_follows', 'Show when I follow someone'],
                ['show_likes', 'Show when I like posts'],
                ['show_reposts', 'Show my reposts'],
                ['show_saved_highlights', 'Show my saved highlights'],
              ])}
            </section>
          )}

          {section === 'messaging' && settings && (
            <section className="ff-panel">
              <h3>Who can message me</h3>
              <Form
                busy={busy}
                fields={[{ name: 'who_can_dm', label: 'Accept messages from', options: [{ value: 'everyone', label: 'Everyone' }, { value: 'followers', label: 'Followers' }, { value: 'following', label: 'People you follow' }, { value: 'verified', label: 'Verified scouts & clubs' }, { value: 'nobody', label: 'Nobody' }], value: settings.who_can_dm }]}
                onSubmit={(f) => save('/api/settings', f)}
              />
              <h3 style={{ marginTop: 20 }}>Message Request Settings</h3>
              {toggles([
                ['message_requests', 'Allow message requests'],
                ['require_message_approval', 'Require approval before new conversations'],
                ['allow_trial_invites', 'Allow clubs to send trial invitations'],
                ['allow_highlight_requests', 'Allow scouts to request highlights'],
                ['allow_coach_feedback', 'Allow coaches to send feedback'],
                ['auto_accept_verified', 'Automatically accept verified accounts'],
              ])}
              <h3 style={{ marginTop: 20 }}>Safety Controls</h3>
              {toggles([
                ['filter_suspicious_messages', 'Filter suspicious messages'],
                ['hide_unsafe_links', 'Hide messages with unsafe links'],
                ['unknown_senders_to_requests', 'Auto-move unknown senders to requests'],
              ])}
              <div style={{ display: 'flex', gap: 16, marginTop: 12 }}>
                <Link to="/messages">Message requests</Link>
                <Link to="?section=blocked">Blocked users</Link>
              </div>
            </section>
          )}

          {section === 'notifications' && <NotificationsMatrixSection onNotice={setNotice} onError={setError} />}

          {section === 'verification' && (
            <section className="ff-panel">
              <h3>Profile verification</h3>
              <p style={{ color: '#666' }}>
                {user.is_verified ? 'Your active profile layer is verified.' : 'Verify your football identity to build trust with players, clubs, and scouts.'}
              </p>
              <ul style={{ color: '#555', lineHeight: 1.8 }}>
                <li>Confirmation from a verified club or academy</li>
                <li>Endorsement from a verified coach</li>
                <li>Official identity or organization proof (reviewed privately)</li>
              </ul>
              <Link to="/verification">Manage verification</Link>
            </section>
          )}

          {section === 'discovery' && settings && (
            <section className="ff-panel">
              <h3>Feed Interests</h3>
              <div className="settings-chip-grid" style={{ marginBottom: 20 }}>
                {INTEREST_TOPICS.map((topic) => {
                  const active = (user.interests || []).includes(topic)
                  return (
                    <button
                      key={topic}
                      type="button"
                      className={`settings-chip ${active ? 'active' : ''}`}
                      disabled={busy}
                      onClick={() => toggleInterest(topic)}
                    >
                      {topic}
                    </button>
                  )
                })}
              </div>

              <h3>Location Preferences</h3>
              {toggles([
                ['prioritize_local', 'Prioritise local football content'],
                ['show_country_content', 'Show content from my country'],
                ['show_africa_content', 'Show content from across Africa'],
                ['show_global_content', 'Show global football content'],
              ])}

              <h3 style={{ marginTop: 20 }}>Player Discovery Filters</h3>
              <Form
                busy={busy}
                label="Save preferences"
                fields={[
                  { name: 'discovery_countries', label: 'Countries (comma separated)', value: (settings.discovery_countries || []).join(', ') },
                  { name: 'discovery_positions', label: 'Positions (comma separated)', value: (settings.discovery_positions || []).join(', ') },
                  { name: 'discovery_min_age', label: 'Minimum age', type: 'number', min: 14, max: 50, value: settings.discovery_min_age },
                  { name: 'discovery_max_age', label: 'Maximum age', type: 'number', min: 14, max: 50, value: settings.discovery_max_age },
                ]}
                onSubmit={(f) =>
                  save('/api/settings', {
                    discovery_countries: f.discovery_countries.split(',').map((v) => v.trim()).filter(Boolean),
                    discovery_positions: f.discovery_positions.split(',').map((v) => v.trim().toUpperCase()).filter(Boolean),
                    discovery_min_age: f.discovery_min_age ? Number(f.discovery_min_age) : null,
                    discovery_max_age: f.discovery_max_age ? Number(f.discovery_max_age) : null,
                  })
                }
              />
              {toggles([
                ['discovery_verified_only', 'Verified players only'],
                ['discovery_active_only', 'Active players only (posted in last 30 days)'],
                ['discovery_highlights_only', 'Players with highlights only'],
              ])}
              <p style={{ marginTop: 12 }}><Link to="/alerts">Manage opportunity alerts</Link></p>
            </section>
          )}

          {section === 'content' && settings && (
            <section className="ff-panel">
              <h3>Video Settings</h3>
              {toggles([
                ['autoplay', 'Autoplay videos'],
                ['low_data_mode', 'Low data mode'],
              ])}
              <Form
                busy={busy}
                label="Save video quality"
                fields={[{ name: 'video_quality', label: 'Default video quality', options: [{ value: 'auto', label: 'Auto (Recommended)' }, { value: '360p', label: '360p (Data saver)' }, { value: '480p', label: '480p' }, { value: '720p', label: '720p HD' }, { value: '1080p', label: '1080p Full HD' }], value: settings.video_quality || 'auto' }]}
                onSubmit={(f) => save('/api/settings', f)}
              />

              <h3 style={{ marginTop: 20 }}>Content Types</h3>
              {toggles([
                ['show_tactical_analysis', 'Show tactical analysis content'],
                ['show_match_debates', 'Show match debates'],
                ['show_fan_polls', 'Show fan polls'],
                ['show_trial_opportunities', 'Show trial opportunities'],
                ['hide_sensitive_content', 'Hide sensitive or reported content'],
              ])}

              <h3 style={{ marginTop: 20 }}>Muted Words & Hashtags</h3>
              <form onSubmit={addMutedWord} style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <input
                  value={mutedWord}
                  onChange={(e) => setMutedWord(e.target.value)}
                  placeholder="Add word or #hashtag..."
                  style={{ flex: 1, padding: 10, borderRadius: 12, border: '1px solid #e5e5e5' }}
                />
                <button disabled={busy || !mutedWord.trim()}>Add</button>
              </form>
              <div className="settings-chip-grid">
                {(settings.muted_words || []).map((w) => (
                  <button key={w} type="button" className="settings-chip" onClick={() => removeMutedWord(w)}>
                    {w} ×
                  </button>
                ))}
              </div>
            </section>
          )}

          {section === 'security' && <SecuritySection onNotice={setNotice} onError={setError} />}

          {section === 'blocked' && (
            <section className="ff-panel">
              <h3>Blocked & muted accounts</h3>
              <p style={{ color: '#666', marginBottom: 12 }}>Manage accounts you have blocked or muted across Footfrica.</p>
              {blocks.length ? blocks.map((b) => (
                <div key={b.blocked_id || b.id} className="settings-layer-row">
                  <span>@{b.blocked?.username || b.blocked_id}</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      await save(`/api/blocks/${b.blocked_id || b.id}`, {}, 'DELETE')
                      setBlocks((prev) => prev.filter((item) => (item.blocked_id || item.id) !== (b.blocked_id || b.id)))
                    }}
                  >
                    Unblock
                  </button>
                </div>
              )) : <p style={{ color: '#666' }}>No blocked accounts.</p>}
              <p style={{ marginTop: 12 }}><Link to="/safety">Open Safety Centre</Link></p>
            </section>
          )}

          {section === 'data' && (
            <section className="ff-panel">
              <h3>Download Your Data</h3>
              <p style={{ color: '#666', marginBottom: 12 }}>Export your Footfrica records in structured JSON format.</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 20 }}>
                {['account', 'profile', 'posts', 'comments', 'messages', 'conversation_messages', 'applications', 'notifications', 'security', 'role_history'].map((dataset) => (
                  <button key={dataset} type="button" disabled={busy} onClick={() => downloadDataset(dataset)}>
                    Download {dataset.replaceAll('_', ' ')}
                  </button>
                ))}
              </div>
              <p><Link to="/cv">Download profile CV (PDF)</Link></p>
              <h3 style={{ marginTop: 20 }}>Clear History</h3>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" disabled={busy} onClick={() => save('/api/account-data/history/search', {}, 'DELETE')}>Clear search history</button>
                <button type="button" disabled={busy} onClick={() => save('/api/account-data/history/watch', {}, 'DELETE')}>Clear watch history</button>
              </div>
            </section>
          )}

          {(section === 'billing' || section === 'help') && (
            <BillingAndSupportSections section={section} onNotice={setNotice} onError={setError} />
          )}

          {section === 'deactivate' && (
            <section id="settings-Account-controls" className="ff-panel">
              <h3>Account controls</h3>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => {})
                  clearSession()
                  navigate('/login')
                }}
              >
                Sign out
              </button>
              <details style={{ marginTop: 16 }}>
                <summary>Deactivate account</summary>
                <p>Your account will be disabled. You will need administrator assistance to reactivate it.</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (window.confirm('Disable your account? Reactivation requires administrator assistance.') && (await save('/api/settings/deactivate', {}, 'POST'))) {
                      clearSession()
                      navigate('/login')
                    }
                  }}
                >
                  Deactivate account
                </button>
              </details>
              <details style={{ marginTop: 16 }}>
                <summary>Permanently delete account</summary>
                <p>This permanently deletes your account and associated records.</p>
                <Form
                  busy={busy}
                  label="Delete account permanently"
                  fields={[{ name: 'password', label: 'Current password', type: 'password', required: true }]}
                  onSubmit={async (f) => {
                    if (window.confirm('Permanently delete your account and records?') && (await save('/api/settings/account', f, 'DELETE'))) {
                      clearSession()
                      navigate('/')
                    }
                  }}
                />
              </details>
            </section>
          )}
        </main>
      </div>
    </div>
  )
}
