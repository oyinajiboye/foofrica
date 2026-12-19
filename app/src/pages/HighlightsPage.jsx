import AppHeader, { AppIcon } from '../components/AppHeader'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import StreamPlayer from '../components/StreamPlayer'
import '../styles/recruitment.css'

export default function HighlightsPage() {
  const { apiFetch, user } = useAuth()
  const [params] = useSearchParams()
  const requestedPost = params.get('post')
  const [index, setIndex] = useState(0)
  const [posts, setPosts] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [comments, setComments] = useState([])
  const [text, setText] = useState('')
  const [reply, setReply] = useState(null)
  const [saved, setSaved] = useState(false)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let done = false
    apiFetch('/api/feed/highlights?limit=50').then(r => { if (!done) { const rows=r.data || []; setPosts(rows); setIndex(Math.max(0,rows.findIndex(item=>item.id===requestedPost))) } }).catch(e => { if (!done) setError(e.message) }).finally(() => { if (!done) setLoading(false) })
    return () => { done = true }
  }, [apiFetch, requestedPost])
  const post = posts[index]
  const postId = post?.id
  useEffect(() => {
    if (!postId) return
    let done = false
    apiFetch(`/api/bookmarks/check/${postId}`).then(r => { if (!done) setSaved(Boolean(r.data?.saved ?? r.data?.is_bookmarked)) }).catch(() => {})
    return () => { done = true }
  }, [apiFetch, postId])
  useEffect(() => {
    if (!commentsOpen || !postId) return
    let done = false
    apiFetch(`/api/posts/${postId}/comments?limit=50`).then(r => { if (!done) setComments(r.data?.data || []) }).catch(e => { if (!done) setError(e.message) })
    return () => { done = true }
  }, [apiFetch, commentsOpen, postId])
  const run = async action => {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try { await action() } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const update = fields => setPosts(current => current.map(item => item.id === post.id ? { ...item, ...fields } : item))
  const move = next => { setIndex(next); setComments([]); setText(''); setReply(null); setSaved(false); setError(''); setNotice('') }
  const react = (endpoint, flag, count) => run(async () => {
    await apiFetch(`/api/posts/${post.id}/${endpoint}`, { method: post[flag] ? 'DELETE' : 'POST', body: '{}' })
    update({ [flag]: !post[flag], [count]: Math.max(0, (post[count] || 0) + (post[flag] ? -1 : 1)) })
  })
  return <div className='ff-workspace'><AppHeader/>{error && <p role='alert' className='ff-error'>{error}</p>}{notice && <p role='status' className='highlight-notice'>{notice}</p>}
    {loading ? (
      <main className='ff-work-main' style={{ padding: '32px 4.2%' }}>
        <section className='ff-panel' style={{ padding: 32, textAlign: 'center', maxWidth: 520, margin: '40px auto' }}>
          <h1 style={{ marginTop: 0 }}>Highlights</h1>
          <p style={{ color: '#64748b', marginBottom: 0 }}>Loading highlights…</p>
        </section>
      </main>
    ) : post ? <main className={'design-highlight' + (commentsOpen ? ' comments-open' : '')}>
      <aside className='design-highlight-caption'><div className='highlight-author-row'><span className='design-avatar'>{post.author?.avatar_url ? <img src={post.author.avatar_url} alt=''/> : post.author?.display_name?.slice(0,1)}</span><div><h2>{post.author?.display_name || 'Football highlight'}</h2><small>@{post.author?.username} · {post.author?.user_type}</small></div>{post.author?.id !== user.id && <button disabled={busy} onClick={()=>run(async()=>{await apiFetch(`/api/follows/${post.author.id}`,{method:post.author.is_following?'DELETE':'POST',body:'{}'});update({author:{...post.author,is_following:!post.author.is_following}})})}>{post.author?.is_following?'Following':'Follow'}</button>}</div><p>{post.content}</p><p>{post.author?.location}</p><p className='highlight-tags'>{post.tags?.map(t=>'#'+t).join(' ')}</p><div className='highlight-profile-actions'><Link to={`/profile/${post.author?.username}`}>View Profile</Link>{user.user_type==='scout' && <Link to='/scouts/watchlist'>Add to Shortlist</Link>}<button aria-label='Copy highlight link' onClick={()=>run(async()=>{await navigator.clipboard.writeText(`${window.location.origin}/post/${post.id}`);setNotice('Highlight link copied.')})}><AppIcon name='send'/></button></div></aside>
      <section className='design-highlight-video' aria-label='Selected highlight'><StreamPlayer key={post.id} video={post.video}/><div className='highlight-video-tags'>{post.tags?.slice(0,2).map(tag=><span key={tag}>{tag}</span>)}</div></section>
      <aside className='highlight-navigation'><button disabled={index===0 || busy} onClick={()=>move(index-1)} aria-label='Previous highlight'>⌃</button><button disabled={index===posts.length-1 || busy} onClick={()=>move(index+1)} aria-label='Next highlight'>⌄</button>{posts[index+1] && <button className='highlight-up-next' onClick={()=>move(index+1)}><small>Up Next</small>{posts[index+1].video?.thumbnail_url && <img src={posts[index+1].video.thumbnail_url} alt=''/>}<span>{posts[index+1].author?.display_name}</span></button>}</aside>
      <aside className='design-highlight-actions'><div><button disabled={busy} aria-label='Like highlight' aria-pressed={!!post.is_liked} onClick={()=>react('like','is_liked','likes_count')}><AppIcon name='heart' size={26}/></button><small>{post.likes_count || 0}</small></div><div><button aria-label='Comments' aria-expanded={commentsOpen} onClick={()=>setCommentsOpen(value=>!value)}><AppIcon name='message' size={26}/></button><small>{post.comments_count || 0}</small></div><div><button disabled={busy} aria-label='Repost highlight' aria-pressed={!!post.is_reposted} onClick={()=>react('repost','is_reposted','reposts_count')}><AppIcon name='repost' size={26}/></button><small>{post.reposts_count || 0}</small></div><div><button disabled={busy} aria-label='Save highlight' aria-pressed={saved} className='highlight-save' onClick={()=>run(async()=>{await apiFetch(`/api/bookmarks/${post.id}`,{method:saved?'DELETE':'POST',body:'{}'});setSaved(!saved)})}><AppIcon name='bookmark' size={26}/></button></div><details className='highlight-more'><summary aria-label='More highlight actions'>⋮</summary><div><Link to='/safety'>Report</Link><Link to={`/post/${post.id}`}>Open post</Link></div></details><Link className='design-avatar' to={`/profile/${post.author?.username}`} aria-label='View author profile'>{post.author?.avatar_url ? <img src={post.author.avatar_url} alt=''/> : <AppIcon name='user'/>}</Link></aside>
      {commentsOpen && <section className='highlight-comments'><header><h2>Comments ({post.comments_count || 0})</h2><button aria-label='Close comments' onClick={()=>setCommentsOpen(false)}>×</button></header><div className='highlight-comments-list'>{comments.length ? comments.map(comment=><article key={comment.id}><strong>{comment.author?.display_name || 'Football community member'}</strong><p>{comment.content}</p><button onClick={()=>setReply(comment)}>Reply</button></article>) : <p>No comments yet. Start the conversation.</p>}</div><form onSubmit={event=>{event.preventDefault();run(async()=>{const r=await apiFetch(`/api/posts/${post.id}/comments`,{method:'POST',body:JSON.stringify({content:text.trim(),...(reply?{parent_id:reply.id}:{})})});setComments(current=>[...current,{...r.data,author:r.data?.author||user}]);update({comments_count:(post.comments_count||0)+1});setText('');setReply(null)})}}>{reply && <p>Replying to {reply.author?.display_name}<button type='button' onClick={()=>setReply(null)}>Cancel</button></p>}<textarea aria-label='Your comment' placeholder='Leave a comment…' required maxLength={500} value={text} onChange={event=>setText(event.target.value)}/><button disabled={busy || !text.trim()} aria-label='Send comment'><AppIcon name='send'/></button></form></section>}
    </main> : (
      <main className='ff-work-main' style={{ padding: '32px 4.2%' }}>
        <section className='ff-panel' style={{ padding: 36, textAlign: 'center', maxWidth: 520, margin: '40px auto' }}>
          <h1 style={{ marginTop: 0 }}>Highlights</h1>
          <p style={{ color: '#64748b', marginBottom: 18 }}>No highlights yet. Share match clips, training drills, or skill reels.</p>
          <Link to='/upload-highlight' style={{ display: 'inline-block', background: '#006400', color: '#fff', padding: '10px 18px', borderRadius: 12, fontWeight: 600, textDecoration: 'none' }}>Upload a highlight</Link>
        </section>
      </main>
    )}
  </div>
}
