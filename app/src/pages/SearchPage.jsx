import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import AppHeader from '../components/AppHeader'
import { useAuth } from '../context/AuthContext'
import '../styles/search.css'

const categories = ['All', 'Players', 'Clubs', 'Highlights', 'Posts', 'Coaches', 'Scouts', 'Fans', 'Topics']
const quickSearches = ['U20 strikers', 'Verified goalkeepers', 'Lagos league highlights', 'African talent', 'Open trials this week']
const positions = ['GK', 'CB', 'LB', 'RB', 'CDM', 'CM', 'CAM', 'LW', 'RW', 'ST', 'CF']

function getRows(response) {
  const data = response?.data
  return Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : []
}

function SearchResult({ item, category }) {
  const post = Boolean(item.author)
  const person = post ? item.author : item
  const role = (person.user_type || category || '').toLowerCase()
  const name = person.display_name || person.username || 'Football community member'
  const initial = name.slice(0, 1).toUpperCase()
  const profilePath = person.username ? `/profile/${person.username}` : '/profile'

  if (post) return <article className="srch-player-card srch-post-card">
    <div className="srch-player-info">
      {person.avatar_url ? <img className="srch-player-avatar" src={person.avatar_url} alt="" /> : <span className="srch-player-avatar">{initial}</span>}
      <div className="srch-player-details">
        <div className="srch-player-name-row"><strong className="srch-player-name">{name}</strong>{person.is_verified && <span className="srch-verified">✓ Verified</span>}<span className="srch-role-tag" style={{ marginLeft: 6, textTransform: 'capitalize' }}>{role}</span></div>
        <p className="srch-post-copy">{item.content || 'Shared a football update.'}</p>
        <div className="srch-player-actions"><Link className="srch-btn-outline" to={profilePath}>View profile</Link><Link className="srch-btn-outline" to={`/post/${item.id}`}>View post</Link></div>
      </div>
    </div>
  </article>

  const player = role === 'player'
  const details = item.player_profile || item.player || {}
  const location = item.location || item.city || details.nationality || 'Africa'
  return <article className="srch-player-card">
    <div className="srch-player-info">
      {person.avatar_url ? <img className="srch-player-avatar" src={person.avatar_url} alt="" /> : <span className="srch-player-avatar">{initial}</span>}
      <div className="srch-player-details">
        <div className="srch-player-name-row"><h2 className="srch-player-name">{name}</h2>{person.is_verified && <span className="srch-verified">✓ Verified</span>}<span className="srch-role-tag" style={{ marginLeft: 6, textTransform: 'capitalize' }}>{role}</span></div>
        <div className="srch-player-sub-meta"><span>@{person.username || 'member'}</span>{player && details.primary_position && <><b>·</b><strong>{details.primary_position}</strong></>}<b>·</b><span>{location}</span>{details.dominant_foot && <><b>·</b><span>{details.dominant_foot} foot</span></>}</div>
        {person.bio && <p className="srch-result-bio">{person.bio}</p>}
        {player && <div className="srch-player-status-row"><span>● {details.availability?.replaceAll('_', ' ') || 'Profile'}</span>{item.follower_count > 0 && <span>{item.follower_count} followers</span>}</div>}
        <div className="srch-player-actions"><Link className="srch-btn-primary" to={profilePath}>View profile</Link><Link className="srch-btn-outline" to={`/messages?to=${encodeURIComponent(person.username || '')}`}>Message</Link>{player && <Link className="srch-btn-outline" to={`/profile/${person.username}?tab=Highlights`}>Watch highlights</Link>}</div>
      </div>
    </div>
    {player && <div className="srch-player-stats-mini" style={{ gap: 6 }}><strong>{details.appearances ?? '—'}</strong> <span>apps</span> <strong>{details.goals ?? '—'}</strong> <span>goals</span> <strong>{details.assists ?? '—'}</strong> <span>assists</span></div>}
  </article>
}

export default function SearchPage() {
  const { apiFetch } = useAuth()
  const [params, setParams] = useSearchParams()
  const query = params.get('q') || ''
  const [draft, setDraft] = useState(null)
  const [category, setCategory] = useState('All')
  const [filters, setFilters] = useState({ position: '', nationality: '', min_age: '', max_age: '', dominant_foot: '' })
  const [results, setResults] = useState([])
  const [trending, setTrending] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)

  useEffect(() => {
    apiFetch('/api/search/trending-hashtags').then(r => setTrending(getRows(r).slice(0, 5))).catch(() => setTrending([]))
  }, [apiFetch])

  useEffect(() => {
    const term = query.trim()
    if (!term) return undefined
    let cancelled = false
    const timer = window.setTimeout(async () => {
      setLoading(true)
      setError('')
      try {
        const searchParams = new URLSearchParams({ q: term, page: String(page), limit: '20' })
        if (category === 'Players') {
          Object.entries(filters).forEach(([key, value]) => value && searchParams.set(key, value))
        }
        let next = []
        let more = false
        if (category === 'Players') {
          const r = await apiFetch(`/api/search/players?${searchParams}`)
          next = getRows(r); more = Boolean(r.data?.hasMore)
        } else if (['Clubs', 'Coaches', 'Scouts'].includes(category)) {
          const role = { Clubs: 'club', Coaches: 'coach', Scouts: 'scout' }[category]
          const r = await apiFetch(`/api/directory?role=${role}&q=${encodeURIComponent(term)}&page=${page}&limit=20`)
          next = getRows(r); more = Boolean(r.data?.hasMore)
        } else if (category === 'Fans') {
          const r = await apiFetch(`/api/search/profiles?q=${encodeURIComponent(term)}&limit=50`)
          next = getRows(r).filter(item => item.user_type === 'fan')
        } else if (category === 'Posts' || category === 'Highlights' || category === 'Topics') {
          const r = await apiFetch(`/api/search/posts?${searchParams}`)
          next = getRows(r).filter(item => category !== 'Highlights' || item.video || item.video_id || item.post_type === 'video')
          more = Boolean(r.data?.hasMore)
        } else {
          const [profiles, posts] = await Promise.allSettled([
            apiFetch(`/api/search/profiles?q=${encodeURIComponent(term)}&limit=20`),
            apiFetch(`/api/search/posts?${searchParams}`),
          ])
          const profileRows = profiles.status === 'fulfilled' ? getRows(profiles.value) : []
          const postRows = posts.status === 'fulfilled' ? getRows(posts.value) : []
          next = [...profileRows, ...postRows]
          more = Boolean(posts.status === 'fulfilled' && posts.value.data?.hasMore)
          if (!next.length && profiles.status === 'rejected' && posts.status === 'rejected') throw new Error('Search is temporarily unavailable. Please try again.')
        }
        if (!cancelled) { setResults(next); setHasMore(more) }
      } catch (err) {
        if (!cancelled) { setResults([]); setHasMore(false); setError(err.message || 'Search failed. Please try again.') }
      } finally { if (!cancelled) setLoading(false) }
    }, 250)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [apiFetch, category, filters, page, query])

  const activeFilters = useMemo(() => Object.entries(filters).filter(([, value]) => value), [filters])
  const submit = event => {
    event.preventDefault()
    const term = (draft ?? query).trim()
    const next = new URLSearchParams(params)
    if (term) next.set('q', term)
    else next.delete('q')
    setDraft(null)
    setParams(next)
    setPage(1)
  }
  const runQuickSearch = term => { setDraft(null); setParams({ q: term }); setPage(1) }
  const updateFilter = (key, value) => { setFilters(current => ({ ...current, [key]: value })); setPage(1) }
  const clearFilters = () => setFilters({ position: '', nationality: '', min_age: '', max_age: '', dominant_foot: '' })

  return <div className="srch-shell">
    <AppHeader />
    <header className="srch-header"><div className="srch-header__inner">
      <div className="srch-title-row"><h1 className="srch-title">Search</h1></div>
      <p className="srch-subtitle">Find players, clubs, highlights, posts, and football conversations across Africa.</p>
      <form className="srch-query-form" role="search" onSubmit={submit}><input aria-label="Search Footfrica" value={draft ?? query} onChange={e => setDraft(e.target.value)} placeholder="Search players, clubs, topics…"/><button type="submit" className="srch-btn-primary">Search</button></form>
      <div className="srch-quick-tags" aria-label="Suggested searches">{quickSearches.map(tag => <button key={tag} type="button" className="srch-quick-tag" onClick={() => runQuickSearch(tag)}>{tag}</button>)}</div>
    </div></header>
    <nav className="srch-tabs-bar" aria-label="Search categories"><div className="srch-tabs-bar__inner">{categories.map(tab => <button key={tab} type="button" className={`srch-cat-tab ${category === tab ? 'active' : ''}`} aria-pressed={category === tab} onClick={() => { setCategory(tab); setPage(1) }}>{tab}</button>)}</div></nav>

    <main className="srch-grid">
      <aside className="srch-filters-col"><section className="srch-filter-card">
        <div className="srch-filter-card__header"><h2 className="srch-filter-card__title">⌕ Filters</h2><button type="button" className="srch-filter-clear" onClick={clearFilters}>Clear all</button></div>
        <fieldset className="srch-filter-group"><legend className="srch-filter-label">Position</legend><div className="srch-pills-wrap">{positions.map(position => <button key={position} type="button" aria-pressed={filters.position === position} className={`srch-pill-opt ${filters.position === position ? 'active' : ''}`} onClick={() => updateFilter('position', filters.position === position ? '' : position)}>{position}</button>)}</div></fieldset>
        <label className="srch-filter-group srch-filter-label">Nationality<input className="srch-input-sm" value={filters.nationality} onChange={e => updateFilter('nationality', e.target.value)} placeholder="e.g. Nigeria" /></label>
        <div className="srch-filter-group"><span className="srch-filter-label">Age range</span><div className="srch-age-inputs"><input className="srch-input-sm" aria-label="Minimum age" type="number" min="16" max="50" value={filters.min_age} onChange={e => updateFilter('min_age', e.target.value)} placeholder="Min"/><input className="srch-input-sm" aria-label="Maximum age" type="number" min="16" max="50" value={filters.max_age} onChange={e => updateFilter('max_age', e.target.value)} placeholder="Max"/></div></div>
        <fieldset className="srch-filter-group"><legend className="srch-filter-label">Dominant foot</legend><div className="srch-pills-wrap">{['left', 'right', 'both'].map(foot => <button key={foot} type="button" aria-pressed={filters.dominant_foot === foot} className={`srch-pill-opt ${filters.dominant_foot === foot ? 'active' : ''}`} onClick={() => updateFilter('dominant_foot', filters.dominant_foot === foot ? '' : foot)}>{foot[0].toUpperCase() + foot.slice(1)}</button>)}</div></fieldset>
        <p className="srch-filter-note">Player filters apply when the Players tab is selected.</p>
      </section></aside>

      <section className="srch-main-col" aria-live="polite">
        <div className="srch-results-meta"><div><p className="srch-results-count">{query.trim() ? `${results.length} ${results.length === 1 ? 'result' : 'results'} for “${query.trim()}”` : 'Start with a name, position, club, or topic'}</p>{activeFilters.length > 0 && <div className="srch-active-filters-row">{activeFilters.map(([key, value]) => <button type="button" key={key} className="srch-filter-badge" onClick={() => updateFilter(key, '')}>{key.replaceAll('_', ' ')}: {value} ×</button>)}</div>}</div></div>
        {error && <p className="srch-error" role="alert">{error}</p>}
        {!query.trim() && !loading && !error && <div className="srch-empty"><h2>What are you looking for?</h2><p>Search the football community by name, role, position, club, or conversation topic.</p></div>}
        {loading && <p className="srch-loading" role="status">Searching Footfrica…</p>}
        {!loading && query.trim() && !error && results.length === 0 && <div className="srch-empty"><h2>No results found</h2><p>Try a broader search or remove one of the player filters.</p></div>}
        {!loading && results.map((item, index) => <SearchResult key={item.id || `${item.username}-${index}`} item={item} category={category} />)}
        {hasMore && <button className="srch-load-more" type="button" disabled={loading} onClick={() => setPage(current => current + 1)}>Load more</button>}
      </section>

      <aside className="srch-sidebar"><section className="srch-widget"><h2 className="srch-widget__title">↗ Trending searches</h2><div className="srch-trending-list">{(trending.length ? trending.map(item => item.hashtag || item.tag || item.name || String(item)) : ['U20 strikers in Lagos', 'Verified goalkeepers', 'Lagos league highlights', 'African talent', 'Open trials this week']).map((term, index) => <button key={`${term}-${index}`} type="button" className="srch-trending-item" onClick={() => runQuickSearch(String(term).replace(/^#/, ''))}><span>{index + 1}</span><strong>{String(term).startsWith('#') ? term : `#${term}`}</strong><span>→</span></button>)}</div></section><section className="srch-tips-box"><h2 className="srch-tips-title">Search smarter</h2><ul className="srch-tips-list"><li>Try a position and city, like “LW Lagos”.</li><li>Use the Players tab to narrow by age, nationality, and foot.</li><li>Search a hashtag to find football conversations.</li></ul></section></aside>
    </main>
  </div>
}
