import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import AppHeader, { AppIcon } from '../components/AppHeader'
import { useAuth } from '../context/AuthContext'
import { Form } from './RecruitmentPage'
import { CallModal } from '../components/messages/CallModal'
import '../styles/recruitment.css'

export default function MessagesPage() {
  const { user, apiFetch } = useAuth()
  const [params] = useSearchParams()
  const [query, setQuery] = useState('')
  const [boxFilter, setBoxFilter] = useState('all') // all | unread | requests
  const [preferences, setPreferences] = useState({})
  const [presence, setPresence] = useState([])
  const [sharedMedia, setSharedMedia] = useState([])
  const [sharedPosts, setSharedPosts] = useState([])
  const [invitations, setInvitations] = useState({})
  const [activeCall, setActiveCall] = useState(null)
  const [inviteOpen, setInviteOpen] = useState(false)

  const [conversations, setConversations] = useState([])
  const [active, setActive] = useState(null)
  const [messages, setMessages] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState('')
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(false)

  const loadInbox = useCallback(async () => {
    const r = await apiFetch('/api/messages/conversations?limit=100')
    setConversations(r.data.data || [])
  }, [apiFetch])

  const loadThread = useCallback(async () => {
    if (!active) return
    const r = await apiFetch(`/api/messages/conversations/${active}?page=${page}&limit=50`)
    const msgList = r.data.data || []
    setMessages(msgList)
    setMore(r.data.hasMore)

    const invIds = [...new Set(msgList.filter((m) => m.kind === 'trial_invitation').map((m) => m.payload?.invitation_id || m.payload?.trial_invitation_id).filter(Boolean))]
    const [pref, people, media, postsRes, ...invEntries] = await Promise.all([
      apiFetch(`/api/conversation-controls/${active}/preferences`).catch(() => ({ data: {} })),
      apiFetch(`/api/conversation-controls/${active}/presence`).catch(() => ({ data: [] })),
      apiFetch(`/api/messages/conversations/${active}/media`).catch(() => ({ data: [] })),
      apiFetch(`/api/messages/conversations/${active}/shared-posts`).catch(() => ({ data: [] })),
      ...invIds.map((id) => apiFetch(`/api/messages/invitations/${id}`).then((res) => [id, res.data]).catch(() => [id, null])),
    ])
    setPreferences(pref.data || {})
    setPresence(people.data || [])
    setSharedMedia(media.data?.data || media.data || [])
    setSharedPosts(postsRes.data?.data || postsRes.data || [])
    if (invEntries.length) {
      setInvitations((prev) => ({ ...prev, ...Object.fromEntries(invEntries.filter(([, v]) => v)) }))
    }

    await apiFetch(`/api/conversation-controls/${active}/presence`, { method: 'PUT', body: JSON.stringify({ typing: false }) }).catch(() => {})
  }, [apiFetch, active, page])

  useEffect(() => {
    let running = false
    let cancelled = false
    const refresh = async () => {
      if (running || cancelled || document.hidden) return
      running = true
      try {
        await Promise.all([loadInbox(), loadThread()])
        const liveCalls = await apiFetch('/api/messages/calls').catch(() => ({ data: [] }))
        const incoming = (liveCalls.data || []).find((c) => c.status === 'ringing' || c.status === 'accepted')
        if (incoming && !activeCall) setActiveCall(incoming)
      } catch (e) {
        if (!cancelled) setError(e.message)
      } finally {
        running = false
      }
    }
    refresh()
    const timer = setInterval(refresh, 5000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [loadInbox, loadThread, apiFetch, activeCall])

  const run = async (fn) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await fn()
      await Promise.all([loadInbox(), loadThread()])
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const conv = conversations.find((c) => c.id === active)
  const other = conv?.other_participant

  const send = (e) => {
    e.preventDefault()
    run(async () => {
      await apiFetch(`/api/messages/conversations/${active}`, { method: 'POST', body: JSON.stringify({ content: text }) })
      setText('')
      setPage(1)
    })
  }

  const startCall = (kind) =>
    run(async () => {
      const r = await apiFetch(`/api/messages/conversations/${active}/calls`, { method: 'POST', body: JSON.stringify({ kind }) })
      setActiveCall(r.data)
    })

  const respondInvitation = (invId, status) =>
    run(async () => {
      await apiFetch(`/api/messages/invitations/${invId}`, { method: 'PUT', body: JSON.stringify({ status }) })
    })

  const respondRequest = (status) =>
    run(async () => {
      await apiFetch(`/api/messages/conversations/${active}/request`, { method: 'PUT', body: JSON.stringify({ status }) })
    })

  const filtered = conversations.filter((c) => {
    if (boxFilter === 'unread' && !(c.unread_count > 0)) return false
    if (boxFilter === 'requests' && c.request_status !== 'pending') return false
    return `${c.other_participant?.display_name || ''} ${c.last_message || ''}`.toLowerCase().includes(query.toLowerCase())
  })

  const avatar = (person) => (
    <span className="design-avatar">
      {person?.avatar_url ? <img src={person.avatar_url} alt="" /> : person?.display_name?.split(' ').map((n) => n[0]).slice(0, 2).join('') || '?'}
    </span>
  )

  const canSendInvite = ['club', 'scout', 'coach'].includes(user.user_type) && user.is_verified

  return (
    <div className="ff-workspace">
      <AppHeader />
      {activeCall && <CallModal call={activeCall} onClose={() => setActiveCall(null)} />}
      <main className={`ff-work-main design-messages${active ? ' has-conversation' : ''}`}>
        {error && <p role="alert" className="ff-error">{error}</p>}
        <div className="ff-inbox">
          <aside className="message-inbox">
            <header>
              <h1>Messages</h1>
              <select aria-label="Filter inbox" value={boxFilter} onChange={(e) => setBoxFilter(e.target.value)} style={{ borderRadius: 10, padding: '4px 8px', border: '1px solid #e5e5e5' }}>
                <option value="all">All</option>
                <option value="unread">Unread</option>
                <option value="requests">Requests</option>
              </select>
            </header>
            <label className="message-search">
              <AppIcon name="search" />
              <input aria-label="Search conversations" placeholder="Search conversations" value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>

            <details className="message-new" open={!!params.get('to')}>
              <summary>New message</summary>
              <Form
                busy={busy}
                label="Send message"
                fields={[
                  { name: 'username', label: 'Recipient username', required: true, value: params.get('to') },
                  { name: 'message', label: 'Message', type: 'textarea', required: true },
                ]}
                onSubmit={(f) =>
                  run(async () => {
                    const p = await apiFetch(`/api/profiles/${encodeURIComponent(f.username.replace(/^@/, '').trim())}`)
                    const r = await apiFetch('/api/messages/conversations', { method: 'POST', body: JSON.stringify({ recipient_id: p.data.id, message: f.message }) })
                    setActive(r.data.conversation_id)
                    setPage(1)
                  })
                }
              />
            </details>

            <div className="message-conversations">
              {filtered.length ? (
                filtered.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      setActive(c.id)
                      setMessages([])
                      setPage(1)
                    }}
                    aria-pressed={active === c.id}
                  >
                    {avatar(c.other_participant)}
                    <span className="message-conversation-copy">
                      <strong>{c.pinned ? 'Pinned · ' : ''}{c.other_participant?.display_name || 'Former participant'}</strong>
                      <small>{c.other_participant?.user_type}{c.request_status === 'pending' ? ' · Request' : ''}</small>
                      <span>{c.last_message || 'Start the conversation'}</span>
                    </span>
                    {c.unread_count > 0 && <span className="message-unread">{c.unread_count}</span>}
                  </button>
                ))
              ) : (
                <p className="message-empty">No conversations {query ? 'match your search' : 'yet'}.</p>
              )}
            </div>
          </aside>

          <section className="message-chat">
            {active ? (
              <>
                <header className="message-chat-header">
                  <button className="message-back" aria-label="Back to conversations" onClick={() => setActive(null)}>
                    <AppIcon name="back" />
                  </button>
                  {avatar(other)}
                  <div style={{ minWidth: 0, flex: '1 1 auto' }}>
                    <h2 style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{other?.display_name || 'Conversation'}</h2>
                    <small style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      @{other?.username}
                      <span>{presence.some((p) => p.typing) ? ' · Typing…' : presence.length ? ' · Online' : ''}</span>
                    </small>
                  </div>
                  <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                    {conv?.request_status === 'accepted' && (
                      <>
                        <button type="button" disabled={busy} title="Audio Call" onClick={() => startCall('audio')} style={{ background: '#ffffff', color: '#006400', border: '1px solid #d1d5db', borderRadius: 10, padding: '6px 10px', fontWeight: 600, fontSize: 12 }}>Audio Call</button>
                        <button type="button" disabled={busy} title="Video Call" onClick={() => startCall('video')} style={{ background: '#006400', color: '#ffffff', border: '1px solid #006400', borderRadius: 10, padding: '6px 10px', fontWeight: 600, fontSize: 12 }}>Video Call</button>
                      </>
                    )}
                    <details className="message-controls">
                      <summary aria-label="Conversation options">⋯</summary>
                      <div>
                        <button disabled={busy} onClick={() => run(() => apiFetch(`/api/conversation-controls/${active}/preferences`, { method: 'PUT', body: JSON.stringify({ pinned: !preferences.pinned }) }))}>
                          {preferences.pinned ? 'Unpin conversation' : 'Pin conversation'}
                        </button>
                        <button disabled={busy} onClick={() => run(() => apiFetch(`/api/conversation-controls/${active}/preferences`, { method: 'PUT', body: JSON.stringify({ muted: !preferences.muted }) }))}>
                          {preferences.muted ? 'Unmute conversation' : 'Mute conversation'}
                        </button>
                        <button disabled={busy} onClick={() => run(() => apiFetch(`/api/conversation-controls/${active}/preferences`, { method: 'PUT', body: JSON.stringify({ blocked: !preferences.blocked }) }))}>
                          {preferences.blocked ? 'Unblock conversation' : 'Block conversation'}
                        </button>
                        <Link to="/safety">Report or block</Link>
                        <button
                          disabled={busy}
                          onClick={() => {
                            if (window.confirm('Leave this conversation? You will lose access to its messages.')) {
                              run(async () => {
                                await apiFetch(`/api/messages/conversations/${active}`, { method: 'DELETE' })
                                setActive(null)
                                setMessages([])
                              })
                            }
                          }}
                        >
                          Leave conversation
                        </button>
                      </div>
                    </details>
                  </div>
                </header>

                {conv?.request_status === 'pending' && conv?.requested_by !== user.id && (
                  <div style={{ padding: '12px 16px', background: '#fffbeb', borderBottom: '1px solid #fde68a', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <span><strong>Message request:</strong> Accept to reply and enable calls.</span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" disabled={busy} onClick={() => respondRequest('accepted')}>Accept</button>
                      <button type="button" disabled={busy} style={{ background: '#dc2626', borderColor: '#dc2626' }} onClick={() => respondRequest('declined')}>Decline</button>
                    </div>
                  </div>
                )}

                <div aria-live="polite" className="ff-thread">
                  {messages.map((m) => {
                    const inv = m.kind === 'trial_invitation' ? invitations[m.payload?.invitation_id || m.payload?.trial_invitation_id] : null
                    return (
                      <article key={m.id} className={`message-row${m.sender_id === user.id ? ' own' : ''}`}>
                        {m.sender_id !== user.id && avatar(m.sender || other)}
                        <div>
                          {m.kind === 'trial_invitation' ? (() => {
                            const card = inv || m.payload || {}
                            return (
                            <div className="ff-panel" style={{ padding: 14, minWidth: 260, background: '#fff', color: '#171717' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                                <strong>Trial Invitation</strong>
                                <span className="settings-pill active">{inv?.status || 'pending'}</span>
                              </div>
                              <p style={{ fontWeight: 600, margin: '4px 0' }}>{card.title || 'Trial Invitation'}</p>
                              {card.location && <p style={{ fontSize: 12, color: '#555', margin: '2px 0' }}>📍 {card.location}</p>}
                              {inv?.starts_at && <p style={{ fontSize: 12, color: '#555', margin: '2px 0' }}>📅 {new Date(inv.starts_at).toLocaleString()}</p>}
                              {(inv?.details || m.content) && <p style={{ fontSize: 12, marginTop: 6 }}>{inv?.details || m.content}</p>}
                              {inv?.status === 'pending' && inv?.recipient_id === user.id && (
                                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                                  <button type="button" disabled={busy} onClick={() => respondInvitation(inv.id, 'accepted')}>Accept</button>
                                  <button type="button" disabled={busy} style={{ background: '#64748b', borderColor: '#64748b' }} onClick={() => respondInvitation(inv.id, 'declined')}>Decline</button>
                                </div>
                              )}
                              {inv?.status === 'pending' && inv?.sender_id === user.id && (
                                <button type="button" disabled={busy} style={{ marginTop: 8, background: '#dc2626', borderColor: '#dc2626' }} onClick={() => respondInvitation(inv.id, 'cancelled')}>Cancel Invite</button>
                              )}
                            </div>
                            )
                          })() : (
                            <div className={`ff-message${m.sender_id === user.id ? ' own' : ''}`}>
                              <p className="ff-prewrap">{m.content}</p>
                              {m.attachments?.map((a) => (
                                <button
                                  disabled={busy}
                                  key={a.id}
                                  onClick={() =>
                                    run(async () => {
                                      const r = await apiFetch(`/api/messages/attachments/${a.id}`)
                                      window.location.assign(r.data.url)
                                    })
                                  }
                                >
                                  Download {a.file_name}
                                </button>
                              ))}
                            </div>
                          )}
                          <small>
                            {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            {m.sender_id === user.id && m.read_at ? ' · Read' : ''}
                          </small>
                        </div>
                      </article>
                    )
                  })}
                </div>

                <div className="message-pagination">
                  {more && <button onClick={() => setPage((p) => p + 1)}>Older messages</button>}
                  {page > 1 && <button onClick={() => setPage((p) => p - 1)}>Newer messages</button>}
                </div>

                {inviteOpen && (
                  <div className="ff-panel" style={{ margin: '0 16px 12px', padding: 14 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                      <strong>Send Trial Invitation</strong>
                      <button type="button" onClick={() => setInviteOpen(false)}>×</button>
                    </div>
                    <Form
                      busy={busy}
                      label="Send Invite"
                      fields={[
                        { name: 'title', label: 'Trial Title', required: true },
                        { name: 'location', label: 'Stadium / Venue', required: true },
                        { name: 'starts_at', label: 'Starts At (ISO or YYYY-MM-DDTHH:mmZ)', required: true },
                        { name: 'expires_at', label: 'RSVP Deadline (before start)', required: true },
                        { name: 'details', label: 'Details (bring boots, ID, etc.)', type: 'textarea' },
                      ]}
                      onSubmit={(f) =>
                        run(async () => {
                          await apiFetch('/api/messages/invitations', {
                            method: 'POST',
                            body: JSON.stringify({
                              recipient_id: other.id,
                              title: f.title,
                              location: f.location,
                              starts_at: new Date(f.starts_at).toISOString(),
                              expires_at: new Date(f.expires_at).toISOString(),
                              details: f.details || '',
                            }),
                          })
                          setInviteOpen(false)
                        })
                      }
                    />
                  </div>
                )}

                <footer className="message-compose">
                  <div className="message-quick">
                    <span>Quick:</span>
                    <button type="button" onClick={() => setText(`${window.location.origin}/profile/${user.username}`)}>
                      <AppIcon name="user" size={14} /> Share Profile
                    </button>
                    <Link to="/upload-highlight"><AppIcon name="video" size={14} /> Share Highlight</Link>
                    {canSendInvite && <button type="button" onClick={() => setInviteOpen((v) => !v)}>⚽ Send Trial Invite</button>}
                    <Link to="/opportunities">☆ View Trials</Link>
                  </div>
                  <form onSubmit={send}>
                    <label className="message-attach" title="Attach PDF or photo (5 MB)">
                      ＋
                      <input
                        aria-label="Attach PDF or photo (5 MB)"
                        disabled={busy}
                        type="file"
                        accept="application/pdf,image/jpeg,image/png,image/webp"
                        onChange={(event) => {
                          const file = event.target.files?.[0]
                          event.target.value = ''
                          if (file) {
                            run(async () => {
                              if (file.size > 5 * 1024 * 1024) throw new Error('File must be 5 MB or smaller.')
                              const body = new FormData()
                              body.append('file', file)
                              await apiFetch(`/api/messages/conversations/${active}/attachments`, { method: 'POST', body })
                            })
                          }
                        }}
                      />
                    </label>
                    <textarea
                      aria-label="Message"
                      placeholder="Write a message…"
                      required
                      maxLength={2000}
                      style={{ resize: 'none' }}
                      value={text}
                      onChange={(event) => {
                        setText(event.target.value)
                        if (active) apiFetch(`/api/conversation-controls/${active}/presence`, { method: 'PUT', body: JSON.stringify({ typing: true }) }).catch(() => {})
                      }}
                    />
                    <button disabled={busy || !text.trim()} aria-label="Send message">
                      <AppIcon name="send" />
                    </button>
                  </form>
                </footer>
              </>
            ) : (
              <div className="message-empty-state">
                <AppIcon name="message" size={40} />
                <h2>Your football conversations</h2>
                <p>Select a conversation or start a new message.</p>
              </div>
            )}
          </section>

          <aside className="design-side message-details">
            {other && (
              <section className="ff-panel">
                <div className="message-profile-cover" />
                {avatar(other)}
                <h2>{other.display_name}</h2>
                <p>@{other.username}</p>
                <p>{other.user_type}{other.location ? ` · ${other.location}` : ''}</p>
                <Link className="message-profile-link" to={`/profile/${other.username}`}>
                  View {other.user_type === 'club' ? 'Club Page' : 'Profile'}
                </Link>
              </section>
            )}
            {active && (sharedMedia.length > 0 || sharedPosts.length > 0) && (
              <section className="ff-panel">
                <h2>Shared in this chat</h2>
                {sharedMedia.slice(0, 4).map((m) => (
                  <p key={m.id} style={{ fontSize: 12 }}>📎 {m.file_name}</p>
                ))}
                {sharedPosts.slice(0, 3).map((p) => (
                  <p key={p.id} style={{ fontSize: 12 }}><Link to={`/post/${p.id}`}>Shared post</Link></p>
                ))}
              </section>
            )}
            <section className="ff-panel">
              <h2>Football Actions</h2>
              <p><Link to="/players">Find Players</Link></p>
              <p><Link to="/opportunities">☆ See Trials</Link></p>
              <p><Link to="/safety">Report, Block or Mute</Link></p>
            </section>
            <section className="message-safety">
              Only share personal documents with <strong>verified clubs, scouts, or coaches.</strong>
            </section>
          </aside>
        </div>
      </main>
    </div>
  )
}
