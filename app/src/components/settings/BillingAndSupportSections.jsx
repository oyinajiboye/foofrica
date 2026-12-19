import { useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'

export function BillingAndSupportSections({ section, onNotice, onError }) {
  const { apiFetch } = useAuth()
  const [plans, setPlans] = useState([])
  const [billing, setBilling] = useState(null)
  const [tickets, setTickets] = useState([])
  const [selectedTicket, setSelectedTicket] = useState(null)
  const [replyText, setReplyText] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (section === 'billing') {
      Promise.all([apiFetch('/api/billing/plans'), apiFetch('/api/billing')])
        .then(([p, b]) => {
          setPlans(p.data?.plans || p.data || [])
          setBilling(b.data)
        })
        .catch(() => {})
    }
    if (section === 'help') {
      apiFetch('/api/support/tickets').then((r) => setTickets(r.data?.data || r.data || [])).catch(() => {})
    }
  }, [apiFetch, section])

  if (section === 'billing') {
    const startCheckout = async (plan) => {
      if (busy) return
      setBusy(true); onError('')
      try {
        const requestId = crypto.randomUUID()
        const r = await apiFetch('/api/billing/checkout', { method: 'POST', body: JSON.stringify({ plan, request_id: requestId }) })
        if (r.data?.url) window.location.assign(r.data.url)
      } catch (e) {
        onError(e.message)
      } finally {
        setBusy(false)
      }
    }

    const openPortal = async () => {
      if (busy) return
      setBusy(true); onError('')
      try {
        const r = await apiFetch('/api/billing/portal', { method: 'POST', body: '{}' })
        if (r.data?.url) window.location.assign(r.data.url)
      } catch (e) {
        onError(e.message)
      } finally {
        setBusy(false)
      }
    }

    return (
      <section className="ff-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <h3>Current Plan: {billing?.subscription?.plan || 'Free'}</h3>
            <p style={{ color: '#666', margin: 0 }}>Upgrade your Footfrica experience with tailored tools for your role.</p>
          </div>
          {billing?.subscription && <button type="button" disabled={busy} onClick={openPortal}>Manage billing</button>}
        </div>
        <div className="settings-plans-grid">
          {[
            ['player_pro', 'Player Boost', 'Increase visibility to scouts and clubs'],
            ['scout_pro', 'Scout Pro', 'Advanced search and shortlist tools'],
            ['club_pro', 'Club Pro', 'Club management and trial tools'],
            ['fan_plus', 'Fan Premium', 'Exclusive community and analysis content'],
          ].map(([key, title, desc]) => {
            const live = plans.find((p) => p.plan === key && p.configured !== false)
            return (
              <div key={key} className="settings-plan-card">
                <strong>{title}</strong>
                <p>{desc}</p>
                {live ? (
                  <button type="button" disabled={busy} onClick={() => startCheckout(key)}>
                    Subscribe {live.amount ? `(${live.currency?.toUpperCase()} ${live.amount / 100}/${live.interval})` : ''}
                  </button>
                ) : (
                  <span className="settings-pill">Coming soon</span>
                )}
              </div>
            )
          })}
        </div>
      </section>
    )
  }

  return (
    <section className="ff-panel">
      <h3>Contact Support</h3>
      <form
        style={{ display: 'grid', gap: 12, marginBottom: 20 }}
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy) return
          setBusy(true); onError(''); onNotice('')
          const f = Object.fromEntries(new FormData(e.currentTarget))
          try {
            const r = await apiFetch('/api/support/tickets', { method: 'POST', body: JSON.stringify(f) })
            setTickets((prev) => [r.data, ...prev])
            e.currentTarget.reset()
            onNotice('Support ticket submitted.')
          } catch (err) {
            onError(err.message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <label className="ff-field">Category
          <select name="category" defaultValue="account">
            <option value="account">Account</option>
            <option value="billing">Billing</option>
            <option value="bug">Report a problem</option>
            <option value="safety">Safety</option>
            <option value="feedback">Feedback</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="ff-field">Subject<input name="subject" required minLength={3} maxLength={160} placeholder="How can we help?" /></label>
        <label className="ff-field">Message<textarea name="message" required minLength={5} rows={3} placeholder="Describe your issue..." /></label>
        <button disabled={busy} style={{ justifySelf: 'start' }}>Submit ticket</button>
      </form>

      <h3>Your Support Tickets</h3>
      {tickets.length ? tickets.map((t) => (
        <div key={t.id} className="settings-layer-row">
          <div>
            <strong>{t.subject}</strong> <span className="settings-pill">{t.status}</span>
            <small style={{ display: 'block', color: '#666' }}>{t.category} · {new Date(t.created_at).toLocaleDateString()}</small>
          </div>
          <button
            type="button"
            onClick={async () => {
              const r = await apiFetch(`/api/support/tickets/${t.id}`)
              setSelectedTicket(r.data)
            }}
          >
            View
          </button>
        </div>
      )) : <p style={{ color: '#666' }}>No support tickets yet.</p>}

      {selectedTicket && (
        <div className="ff-panel" style={{ marginTop: 16, background: '#f8fafc' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <strong>{selectedTicket.subject}</strong>
            <button type="button" onClick={() => setSelectedTicket(null)}>Close</button>
          </div>
          <div style={{ margin: '12px 0', display: 'grid', gap: 8 }}>
            {(selectedTicket.replies || []).map((rep) => (
              <div key={rep.id} style={{ padding: 8, background: '#fff', borderRadius: 8, border: '1px solid #e5e5e5' }}>
                <p style={{ margin: 0 }}>{rep.body}</p>
                <small style={{ color: '#666' }}>{new Date(rep.created_at).toLocaleString()}</small>
              </div>
            ))}
          </div>
          <form
            style={{ display: 'flex', gap: 8 }}
            onSubmit={async (e) => {
              e.preventDefault()
              if (!replyText.trim() || busy) return
              setBusy(true)
              try {
                const r = await apiFetch(`/api/support/tickets/${selectedTicket.id}/replies`, { method: 'POST', body: JSON.stringify({ body: replyText.trim() }) })
                setSelectedTicket((prev) => ({ ...prev, replies: [...(prev.replies || []), r.data] }))
                setReplyText('')
              } catch (err) {
                onError(err.message)
              } finally {
                setBusy(false)
              }
            }}
          >
            <input value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Write a reply..." style={{ flex: 1, padding: 10, borderRadius: 12, border: '1px solid #e5e5e5' }} />
            <button disabled={busy || !replyText.trim()}>Reply</button>
          </form>
        </div>
      )}
    </section>
  )
}
