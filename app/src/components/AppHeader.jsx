import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import '../styles/design-system.css'

export function AppIcon({ name, size = 20 }) {
  const paths = {
    search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
    home: <><path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-8h6v8"/></>,
    video: <><rect x="3" y="5" width="13" height="14" rx="3"/><path d="m16 10 5-3v10l-5-3"/></>,
    message: <path d="M21 11a9 9 0 0 1-12 8l-6 2 2-6A9 9 0 1 1 21 11Z"/>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
    user: <><circle cx="12" cy="7" r="3"/><path d="M5 21v-3a7 7 0 0 1 14 0v3"/></>,
    heart: <path d="M20 5c-3-3-6-1-8 1-2-2-5-4-8-1-4 4 1 9 8 15 7-6 12-11 8-15Z"/>,
    bookmark: <path d="M6 3h12v18l-6-4-6 4Z"/>,
    repost: <><path d="m3 7 4-4 4 4M7 3v14h5m9 0-4 4-4-4m4 4V7h-5"/></>,
    send: <><path d="m3 3 18 9-18 9 4-9Z"/><path d="M7 12h14"/></>,
    back: <path d="m14 5-7 7 7 7"/>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.user}</svg>
}

let cachedUnread = 0

export default function AppHeader() {
  const navigate = useNavigate()
  const { user, apiFetch, clearSession } = useAuth()
  const [open, setOpen] = useState(false)
  const [unread, setUnread] = useState(cachedUnread)
  const account = useRef(null)
  useEffect(() => {
    const close = event => { if (!account.current?.contains(event.target)) setOpen(false) }
    const escape = event => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    apiFetch('/api/notifications/unread-count').then(r => {
      const next = r.data?.count || 0
      cachedUnread = next
      setUnread(next)
    }).catch(() => {})
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape) }
  }, [apiFetch])
  return <header className="design-header">
    <Link to="/feed" aria-label="Footfrica home"><img src="/logo-landscape-color.png" alt="Footfrica"/></Link>
    <form role="search" onSubmit={event => { event.preventDefault(); navigate('/search?q=' + encodeURIComponent(new FormData(event.currentTarget).get('q').trim())) }}><AppIcon name="search"/><input name="q" aria-label="Search football" placeholder="Search players, clubs, topics…"/></form>
    <nav aria-label="Main navigation">{[['feed', 'Home', 'home'], ['highlights', 'Highlights', 'video'], ['communities', 'Communities', 'user'], ['messages', 'Messages', 'message']].map(([path, label, icon]) => <NavLink key={path} to={'/' + path} aria-label={label}><AppIcon name={icon}/><span>{label}</span></NavLink>)}<NavLink to="/notifications" aria-label="Notifications" style={{ position: 'relative' }}><AppIcon name="bell" size={24}/>{unread > 0 && <span style={{ position: 'absolute', top: -4, right: -6, background: '#dc2626', color: '#fff', borderRadius: 999, fontSize: 10, padding: '1px 5px', fontWeight: 700 }}>{unread > 99 ? '99+' : unread}</span>}</NavLink></nav>
    <div className="design-account" ref={account}><button className="design-avatar" aria-label="Account menu" aria-expanded={open} onClick={() => setOpen(value => !value)}>{user?.avatar_url ? <img src={user.avatar_url} alt=""/> : <AppIcon name="user"/>}</button>{open && <div className="design-account-menu"><Link to="/profile"><strong>{user?.display_name || 'Your profile'}</strong><small>@{user?.username}</small></Link>{user?.is_admin && <Link to="/admin">Admin Console</Link>}<Link to="/settings">Settings</Link><Link to="/settings?section=help">Help & Support</Link><button onClick={async () => { await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => {}); clearSession(); navigate('/') }}>Log out</button></div>}</div>
  </header>
}
