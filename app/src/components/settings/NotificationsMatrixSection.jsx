import { useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'

const EVENT_GROUPS = [
  ['Social Activity', [
    ['like', 'Likes'],
    ['comment', 'Comments'],
    ['repost', 'Reposts'],
    ['mention', 'Mentions'],
    ['follow', 'New followers'],
  ]],
  ['Highlights', [
    ['highlight_like', 'Highlight likes'],
    ['highlight_comment', 'Highlight comments'],
    ['highlight_milestone', 'View milestones'],
    ['highlight_save', 'Saved highlights'],
  ]],
  ['Scout & Club Activity', [
    ['scout_view', 'Scout viewed my profile'],
    ['shortlist', 'Added to shortlist'],
    ['club_view', 'Club viewed my profile'],
    ['trial_invitation', 'Trial invitation'],
    ['opportunity', 'Matching opportunities'],
    ['application', 'Application updates'],
    ['squad', 'Squad changes'],
    ['endorsement', 'Endorsements'],
  ]],
  ['Messages & Calls', [
    ['message', 'New messages'],
    ['message_request', 'Message requests'],
    ['trial_reply', 'Trial invitation replies'],
    ['call', 'Audio / Video calls'],
  ]],
  ['Communities', [
    ['match_thread', 'Match threads'],
    ['poll_result', 'Poll results'],
    ['trending_discussion', 'Trending discussions'],
  ]],
  ['Verification & Security', [
    ['verification', 'Verification updates'],
    ['login_alert', 'Login alerts'],
    ['account_change', 'Account changes'],
  ]],
]

export function NotificationsMatrixSection({ onNotice, onError }) {
  const { apiFetch } = useAuth()
  const [matrix, setMatrix] = useState({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    apiFetch('/api/notifications/preferences')
      .then((r) => {
        const rows = r.data?.preferences || r.data || []
        const map = {}
        for (const row of rows) map[row.event] = { in_app: !!row.in_app, email: !!row.email, push: !!row.push }
        setMatrix(map)
      })
      .catch(() => {})
  }, [apiFetch])

  const getRow = (event) => matrix[event] || { in_app: true, email: false, push: true }

  const toggle = (event, channel) => {
    const current = getRow(event)
    setMatrix((prev) => ({ ...prev, [event]: { ...current, [channel]: !current[channel] } }))
  }

  const saveMatrix = async () => {
    if (busy) return
    setBusy(true); onError(''); onNotice('')
    try {
      const preferences = EVENT_GROUPS.flatMap(([, items]) =>
        items.map(([event]) => ({ event, ...getRow(event) }))
      )
      await apiFetch('/api/notifications/preferences', {
        method: 'PUT',
        body: JSON.stringify({ preferences }),
      })
      onNotice('Notification preferences saved.')
    } catch (e) {
      onError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="ff-panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <p style={{ color: '#666', margin: 0 }}>Choose which football updates you want to receive across In-app, Email, and Push.</p>
        <button type="button" disabled={busy} onClick={saveMatrix}>Save preferences</button>
      </div>
      {EVENT_GROUPS.map(([groupName, items]) => (
        <div key={groupName} style={{ marginBottom: 20 }}>
          <h3 style={{ marginBottom: 8 }}>{groupName}</h3>
          <table className="settings-matrix-table">
            <thead>
              <tr>
                <th>Notification</th>
                <th>In-app</th>
                <th>Email</th>
                <th>Push</th>
              </tr>
            </thead>
            <tbody>
              {items.map(([event, label]) => {
                const row = getRow(event)
                return (
                  <tr key={event}>
                    <td>{label}</td>
                    {['in_app', 'email', 'push'].map((ch) => (
                      <td key={ch}>
                        <input
                          type="checkbox"
                          aria-label={`${label} ${ch}`}
                          checked={row[ch]}
                          onChange={() => toggle(event, ch)}
                        />
                      </td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ))}
    </section>
  )
}
