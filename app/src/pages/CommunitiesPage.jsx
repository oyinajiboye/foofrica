import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import AppHeader, { AppIcon } from '../components/AppHeader'
import { useAuth } from '../context/AuthContext'

const CATEGORIES = ['all', 'league', 'club', 'tactics', 'region', 'general']

export default function CommunitiesPage() {
  const { apiFetch } = useAuth()
  const [tab, setTab] = useState('communities') // communities | match-threads
  const [category, setCategory] = useState('all')
  const [communities, setCommunities] = useState([])
  const [threads, setThreads] = useState([])
  const [activeCommunity, setActiveCommunity] = useState(null)
  const [communityPosts, setCommunityPosts] = useState([])
  const [postText, setPostText] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const [cRes, tRes] = await Promise.all([
        apiFetch(`/api/communities?category=${category}`),
        apiFetch('/api/match-threads'),
      ])
      setCommunities(cRes.data?.data || [])
      setThreads(tRes.data?.data || [])
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [apiFetch, category])

  useEffect(() => {
    const t = setTimeout(() => { load() }, 0)
    return () => clearTimeout(t)
  }, [load])

  const openCommunity = async (comm) => {
    setActiveCommunity(comm)
    const r = await apiFetch(`/api/communities/${comm.id}/posts`).catch(() => ({ data: { data: [] } }))
    setCommunityPosts(r.data?.data || [])
  }

  const toggleJoin = async (comm) => {
    if (busy) return
    setBusy(true); setError('')
    try {
      await apiFetch(`/api/communities/${comm.id}/join`, { method: comm.is_joined ? 'DELETE' : 'POST', body: '{}' })
      await load()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const createCommunity = async (e) => {
    e.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    const f = Object.fromEntries(new FormData(e.currentTarget))
    try {
      await apiFetch('/api/communities', { method: 'POST', body: JSON.stringify(f) })
      setShowCreate(false)
      e.currentTarget.reset()
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const createThread = async (e) => {
    e.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    const f = Object.fromEntries(new FormData(e.currentTarget))
    try {
      await apiFetch('/api/match-threads', {
        method: 'POST',
        body: JSON.stringify({
          home_team: f.home_team,
          away_team: f.away_team,
          competition: f.competition,
          kickoff_at: new Date().toISOString(),
          status: 'live',
          content: f.content || undefined,
        }),
      })
      e.currentTarget.reset()
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ff-workspace">
      <AppHeader />
      <main className="ff-work-main" style={{ padding: '24px 4.2%' }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h1>
              <Link className="design-back" to="/feed" aria-label="Back to feed">
                <AppIcon name="back" />
              </Link>
              Fan Communities & Match Day
            </h1>
            <p style={{ color: '#666' }}>Join football talks, tactical breakdowns, and live match threads across Africa.</p>
          </div>
          <button type="button" onClick={() => setShowCreate((v) => !v)}>
            {showCreate ? 'Close' : '+ Create Community'}
          </button>
        </header>

        {error && <p role="alert" className="ff-error">{error}</p>}

        <nav className="design-tabs">
          <button aria-selected={tab === 'communities'} onClick={() => setTab('communities')}>Communities</button>
          <button aria-selected={tab === 'match-threads'} onClick={() => setTab('match-threads')}>Match Threads ({threads.length})</button>
        </nav>

        {showCreate && (
          <section className="ff-panel" style={{ marginBottom: 20, padding: 20 }}>
            <h2>Create a Football Community</h2>
            <form onSubmit={createCommunity} style={{ display: 'grid', gap: 12, maxWidth: 520 }}>
              <label className="ff-field">Name<input name="name" required minLength={3} maxLength={80} placeholder="e.g. Nigerian Football Tactics" /></label>
              <label className="ff-field">Category
                <select name="category" defaultValue="tactics">
                  {CATEGORIES.filter((c) => c !== 'all').map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="ff-field">Description<textarea name="description" rows={3} placeholder="What will fans and analysts discuss here?" /></label>
              <button disabled={busy} style={{ justifySelf: 'start' }}>Create</button>
            </form>
          </section>
        )}

        {tab === 'communities' ? (
          <div className="design-two-column">
            <div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
                {CATEGORIES.map((c) => (
                  <button key={c} type="button" style={{ textTransform: 'capitalize' }} className={`settings-chip ${category === c ? 'active' : ''}`} onClick={() => setCategory(c)}>
                    {c}
                  </button>
                ))}
              </div>
              <div style={{ display: 'grid', gap: 12 }}>
                {loading ? (
                  <p style={{ color: '#64748b' }}>Loading communities…</p>
                ) : communities.length ? communities.map((c) => (
                  <article key={c.id} className="ff-panel" style={{ padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ cursor: 'pointer', flex: '1 1 220px', minWidth: 0 }} onClick={() => openCommunity(c)}>
                      <strong>{c.name}</strong> <span className="settings-pill" style={{ textTransform: 'capitalize' }}>{c.category}</span>
                      <p style={{ margin: '6px 0', color: '#555' }}>{c.description || 'Football discussion group'}</p>
                      <small style={{ color: '#666' }}>{c.member_count || 1} {(c.member_count || 1) === 1 ? 'member' : 'members'}</small>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" onClick={() => openCommunity(c)}>Open</button>
                      <button type="button" disabled={busy} onClick={() => toggleJoin(c)}>
                        {c.is_joined ? 'Joined' : 'Join'}
                      </button>
                    </div>
                  </article>
                )) : <p>No communities yet. Create the first one!</p>}
              </div>
            </div>

            <aside className="design-side">
              {activeCommunity ? (
                <section className="ff-panel" style={{ padding: 16 }}>
                  <h2>{activeCommunity.name}</h2>
                  <p style={{ color: '#666' }}>{activeCommunity.description}</p>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault()
                      if (!postText.trim() || busy) return
                      setBusy(true)
                      try {
                        await apiFetch('/api/posts', {
                          method: 'POST',
                          body: JSON.stringify({ post_type: 'text', content: postText.trim(), community_id: activeCommunity.id }),
                        })
                        setPostText('')
                        await openCommunity(activeCommunity)
                      } catch (err) {
                        setError(err.message)
                      } finally {
                        setBusy(false)
                      }
                    }}
                    style={{ display: 'grid', gap: 8, marginBottom: 16 }}
                  >
                    <textarea value={postText} onChange={(e) => setPostText(e.target.value)} placeholder={`Post in ${activeCommunity.name}…`} rows={2} style={{ padding: 10, borderRadius: 12, border: '1px solid #e5e5e5' }} />
                    <button disabled={busy || !postText.trim()}>Post</button>
                  </form>
                  {communityPosts.map((p) => (
                    <div key={p.id} style={{ padding: '10px 0', borderTop: '1px solid #eee' }}>
                      <strong>{p.author?.display_name || 'Fan'}</strong>
                      <p style={{ margin: '4px 0' }}>{p.content}</p>
                      <Link to={`/post/${p.id}`} style={{ fontSize: 12 }}>View thread</Link>
                    </div>
                  ))}
                </section>
              ) : (
                <section className="ff-panel" style={{ padding: 16 }}>
                  <h2>Community Guidelines</h2>
                  <p style={{ color: '#666' }}>Share match analysis, respect players and fellow fans, and surface grassroots talent.</p>
                </section>
              )}
            </aside>
          </div>
        ) : (
          <div className="design-two-column">
            <div style={{ display: 'grid', gap: 12 }}>
              {loading ? (
                <p style={{ color: '#64748b' }}>Loading match threads…</p>
              ) : threads.length ? threads.map((t) => (
                <article key={t.id} className="ff-panel" style={{ padding: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{t.home_team} vs {t.away_team}</strong>
                    <span className="settings-pill active" style={{ textTransform: 'capitalize' }}>{t.status}</span>
                  </div>
                  <p style={{ color: '#555', margin: '6px 0' }}>{t.competition}</p>
                  {t.post?.id && <Link to={`/post/${t.post.id}`}>Join live discussion ({t.post.comments_count || 0} {(t.post.comments_count || 0) === 1 ? 'comment' : 'comments'})</Link>}
                </article>
              )) : <p>No match threads yet. Start one on the right!</p>}
            </div>

            <aside className="design-side">
              <section className="ff-panel" style={{ padding: 16 }}>
                <h2>Start a Match Thread</h2>
                <form onSubmit={createThread} style={{ display: 'grid', gap: 10 }}>
                  <label className="ff-field">Home Team<input name="home_team" required placeholder="Nigeria" /></label>
                  <label className="ff-field">Away Team<input name="away_team" required placeholder="Ghana" /></label>
                  <label className="ff-field">Competition<input name="competition" required placeholder="AFCON Qualifiers" /></label>
                  <label className="ff-field">Opening Note<textarea name="content" rows={2} placeholder="Lineups, key battles, predictions..." /></label>
                  <button disabled={busy}>Launch Thread</button>
                </form>
              </section>
            </aside>
          </div>
        )}
      </main>
    </div>
  )
}
