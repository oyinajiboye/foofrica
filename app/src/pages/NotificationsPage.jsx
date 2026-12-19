import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import AppHeader, { AppIcon } from '../components/AppHeader'
import { useAuth } from '../context/AuthContext'
import '../styles/recruitment.css'

const labels = {
  like: 'liked your post',
  comment: 'commented on your post',
  repost: 'reposted your post',
  follow: 'followed you',
  message: 'sent you a message',
  message_request: 'sent a message request',
  mention: 'mentioned you',
  endorsement: 'endorsed your skills',
  verification: 'updated your verification',
  shortlist: 'added you to a shortlist',
  scout_view: 'viewed your player profile',
  club_view: 'viewed your profile',
  highlight_like: 'liked your highlight',
  highlight_comment: 'commented on your highlight',
  highlight_milestone: 'celebrated a highlight milestone',
  highlight_save: 'saved your highlight',
  trial_invitation: 'invited you to a trial',
  trial_reply: 'replied to your trial invitation',
  opportunity: 'published a matching opportunity',
  application: 'updated an application',
  squad: 'updated squad membership',
  match_thread: 'started a match thread',
  poll_result: 'closed a poll you voted in',
  trending_discussion: 'sparked a trending discussion',
  call: 'called you',
  login_alert: 'detected a new sign-in',
  account_change: 'updated account settings',
}

const target = (n) =>
  n.type === 'opportunity'
    ? '/opportunities'
    : n.type === 'application'
      ? '/applications'
      : n.type === 'squad'
        ? '/squad'
        : ['message', 'message_request', 'trial_invitation', 'trial_reply', 'call'].includes(n.type)
          ? '/messages'
          : n.type === 'verification'
            ? '/verification'
            : n.entity_type === 'post'
              ? `/post/${n.entity_id}`
              : n.actor?.username
                ? `/profile/${n.actor.username}`
                : '/profile'

export default function NotificationsPage() {
  const { apiFetch } = useAuth()
  const [filter, setFilter] = useState('All')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [data, setData] = useState({ data: [] })
  const [analytics, setAnalytics] = useState(null)
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    const [r, sum] = await Promise.all([
      apiFetch(`/api/notifications?page=${page}&limit=30`),
      apiFetch('/api/notifications/analytics').catch(() => ({ data: null })),
    ])
    setData(r.data)
    if (sum.data) setAnalytics(sum.data)
    setLoading(false)
  }, [apiFetch, page])

  useEffect(() => {
    let running = false
    let done = false
    const refresh = async () => {
      if (running || done || document.hidden) return
      running = true
      try {
        await load()
      } catch (e) {
        if (!done) setError(e.message)
      } finally {
        running = false
      }
    }
    refresh()
    const timer = setInterval(refresh, 15000)
    return () => {
      done = true
      clearInterval(timer)
    }
  }, [load])

  const act = async (path, method) => {
    setBusy(true)
    setError('')
    try {
      await apiFetch(path, { method, body: method === 'PUT' ? '{}' : undefined })
      await load()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const groups = {
    All: null,
    Mentions: ['mention'],
    Posts: ['like', 'comment', 'repost', 'match_thread', 'poll_result', 'trending_discussion'],
    Highlights: ['highlight_like', 'highlight_comment', 'highlight_milestone', 'highlight_save'],
    Opportunities: ['opportunity', 'application', 'squad', 'trial_invitation', 'trial_reply', 'scout_view', 'club_view', 'shortlist'],
    Messages: ['message', 'message_request', 'call'],
    System: ['verification', 'login_alert', 'account_change'],
  }

  const visible = (data.data || []).filter((n) => (!unreadOnly || !n.read_at) && (!groups[filter] || groups[filter].includes(n.type)))

  const dayLabel = (date) => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const day = new Date(date)
    day.setHours(0, 0, 0, 0)
    const days = Math.round((today - day) / 86400000)
    return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? 'This week' : 'Earlier'
  }

  const actionLabel = (type) => {
    if (type === 'trial_invitation') return 'View Invite'
    if (type === 'scout_view') return 'View Scout'
    if (type === 'message' || type === 'message_request') return 'Open Message'
    if (type === 'comment' || type === 'highlight_comment') return 'View Comment'
    if (type === 'follow') return 'View Profile'
    return 'View Update'
  }

  return (
    <div className="ff-workspace">
      <AppHeader />
      <main className="ff-work-main design-notifications">
        <header className="notification-heading">
          <div>
            <h1>
              <Link className="design-back" to="/feed" aria-label="Back to feed">
                <AppIcon name="back" />
              </Link>
              Notifications
            </h1>
            <p>Stay updated on your football activity, opportunities, and conversations.</p>
            <div className="notification-summary">
              <span>{analytics?.unread ?? data.unread_count ?? 0} unread</span>
              <span>{(data.data || []).filter((n) => groups.Opportunities.includes(n.type)).length} opportunities</span>
              <span>{analytics?.last_seven_days ?? (data.data || []).length} last 7 days</span>
            </div>
          </div>
          <div>
            <button disabled={busy} onClick={() => act('/api/notifications/read-all', 'PUT')}>
              Mark all as read
            </button>
            <Link to="/settings?section=notifications">Settings</Link>
          </div>
        </header>

        {error && <p role="alert" className="ff-error">{error}</p>}

        <div className="design-two-column">
          <section className="ff-panel design-notification-list">
            <div className="notification-filterbar">
              <nav className="design-tabs" aria-label="Notification filters">
                {Object.keys(groups).map((t) => (
                  <button key={t} aria-pressed={filter === t} onClick={() => setFilter(t)}>
                    {t}
                  </button>
                ))}
              </nav>
              <label>
                <input type="checkbox" checked={unreadOnly} onChange={(event) => setUnreadOnly(event.target.checked)} /> Unread only
              </label>
            </div>

            {loading ? (
              <p style={{ padding: 24 }}>Loading notifications…</p>
            ) : visible.length ? (
              visible.map((n, index) => (
                <div key={n.id}>
                  {(index === 0 || dayLabel(visible[index - 1].created_at) !== dayLabel(n.created_at)) && (
                    <h2 className="notification-day">{dayLabel(n.created_at)}</h2>
                  )}
                  <article className={`design-notification ${!n.read_at ? 'unread' : ''}`}>
                    <span className="design-avatar">
                      {n.actor?.avatar_url ? <img src={n.actor.avatar_url} alt="" /> : (n.actor?.display_name || 'F').slice(0, 1)}
                    </span>
                    <div className="notification-copy">
                      <Link className="notification-description" to={target(n)} onClick={() => act(`/api/notifications/${n.id}/read`, 'PUT')}>
                        <strong>{n.actor?.display_name || 'Footfrica'}</strong> {labels[n.type] || 'sent an update'}
                      </Link>
                      <p>{new Date(n.created_at).toLocaleString()}</p>
                      <Link className="notification-view" to={target(n)} onClick={() => act(`/api/notifications/${n.id}/read`, 'PUT')}>
                        {actionLabel(n.type)}
                      </Link>
                    </div>
                    <button className="notification-delete" aria-label="Delete notification" disabled={busy} onClick={() => act(`/api/notifications/${n.id}`, 'DELETE')}>
                      ×
                    </button>
                  </article>
                </div>
              ))
            ) : (
              <p style={{ padding: 24 }}>No notifications in this category on this page.</p>
            )}

            <div className="notification-pagination">
              <button disabled={page === 1 || busy} onClick={() => setPage((p) => p - 1)}>Previous</button>
              <button disabled={!data.hasMore || busy} onClick={() => setPage((p) => p + 1)}>Next</button>
            </div>
          </section>

          <aside className="design-side">
            <section className="ff-panel">
              <h2>Activity Summary</h2>
              <dl>
                <dt>Unread notifications</dt>
                <dd>{analytics?.unread ?? data.unread_count ?? 0}</dd>
                <dt>Last 7 days</dt>
                <dd>{analytics?.last_seven_days ?? (data.data || []).length}</dd>
                <dt>Opportunities on page</dt>
                <dd>{(data.data || []).filter((n) => groups.Opportunities.includes(n.type)).length}</dd>
              </dl>
            </section>
            <section className="ff-panel">
              <h2>Filter by activity</h2>
              {Object.keys(groups).map((label) => (
                <label className="notification-activity" key={label}>
                  <input type="radio" name="notification-activity" checked={filter === label} onChange={() => setFilter(label)} />
                  {label}
                </label>
              ))}
            </section>
            <section className="ff-panel notification-settings-card">
              <h2>Notification Settings</h2>
              <p>Choose which football updates you want to receive.</p>
              <Link to="/settings?section=notifications">Manage Settings</Link>
            </section>
          </aside>
        </div>
      </main>
    </div>
  )
}
