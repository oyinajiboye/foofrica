import AppHeader from '../components/AppHeader'
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Form } from './RecruitmentPage';
import '../styles/recruitment.css';
export default function ProfilePage() {
  const {
    username,
    id
  } = useParams();
  const {
    user,
    apiFetch,
    saveSession
  } = useAuth();
  const [params, setParams] = useSearchParams();
  const tabs = ['Overview','Highlights','Posts','Stats','Career','Endorsements','About'];
  const tab = tabs.includes(params.get('tab')) ? params.get('tab') : 'Overview';
  const [videos,setVideos] = useState([]);
  const [activityKind, setActivityKind] = useState('likes');
  const [activityItems, setActivityItems] = useState([]);
  const identifier = id || (username && username !== 'me' ? username : user.username);
  const [profile, setProfile] = useState(null),
    [posts, setPosts] = useState([]),
    [career, setCareer] = useState([]),
    [stats, setStats] = useState([]),
    [endorsements, setEndorsements] = useState([]),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/profiles/${identifier}`);
      const pid = r.data.id;
      const [p, c, s, e, v] = await Promise.all([
        apiFetch(`/api/profiles/${pid}/posts`).catch(() => ({ data: [] })),
        apiFetch(`/api/profiles/${pid}/career`).catch(() => ({ data: [] })),
        apiFetch(`/api/profiles/${pid}/stats`).catch(() => ({ data: [] })),
        apiFetch(`/api/profiles/${pid}/endorsements`).catch(() => ({ data: [] })),
        apiFetch(`/api/profiles/${pid}/videos`).catch(() => ({ data: [] })),
      ]);
      setProfile(r.data);
      setPosts(p.data?.data || p.data || []);
      setCareer(c.data || []);
      setStats(s.data || []);
      setEndorsements(e.data || []);
      setVideos(v.data?.data || v.data || []);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [apiFetch, identifier]);
  useEffect(() => {
    const timer = setTimeout(() => { setProfile(null); load(); }, 0);
    return () => clearTimeout(timer);
  }, [load]);
  useEffect(() => {
    if (profile?.id && profile.id !== user.id) apiFetch(`/api/recruitment/profile-views/${profile.id}`, {
      method: 'POST',
      body: '{}'
    }).catch(() => {});
  }, [profile?.id, user.id, apiFetch]);
  useEffect(() => {
    if (!profile?.id) return
    apiFetch(`/api/profiles/${profile.id}/activity/${activityKind}`)
      .then((r) => setActivityItems(r.data?.data || r.data || []))
      .catch(() => setActivityItems([]))
  }, [apiFetch, profile?.id, activityKind])
  const completionPct = profile ? Math.min(100, [profile.display_name, profile.bio, profile.avatar_url, profile.location, profile.player_profile?.primary_position || profile.club_profile?.club_name || profile.scout_profile?.organization || profile.coach_profile?.license_level || profile.fan_profile?.favorite_club_name, videos.length > 0 || posts.length > 0].filter(Boolean).length * 17) : 0;
  const fanLevel = (pts) => pts >= 2000 ? 'Top Contributor' : pts >= 500 ? 'Established Voice' : pts >= 100 ? 'Rising Pundit' : 'Rookie Fan';
  const own = profile?.id === user.id;
  const run = async fn => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn();
      await load();
      setNotice('Saved.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const put = (path, body, method = 'PUT') => apiFetch(path, {
    method,
    body: JSON.stringify(body)
  });
  const photo = (event, kind) => {
    const file = event.target.files?.[0];
    if (!file) return;
    run(async () => {
      const body = new FormData();
      body.append('file', file);
      const r = await apiFetch(`/api/uploads/${kind}`, {
        method: 'POST',
        body
      });
      saveSession(localStorage.getItem('ff_token'), {
        ...user,
        ...r.data
      });
    });
  };
  return <div className='ff-workspace'><AppHeader/><main className='ff-work-main design-profile' style={{
      maxWidth: 1100,
      margin: 'auto'
    }}><div className='design-profile-body' data-tab={tab}>{error && <p role='alert' className='ff-error'>{error}</p>}{notice && <p role='status'>{notice}</p>}{!profile && !error && <p>Loading profile…</p>}{profile && <>
 <div className='design-profile-cover'>{profile.cover_url && <img src={profile.cover_url} alt='' style={{width:'100%',height:'100%',objectFit:'cover'}}/>}</div><section className='design-profile-summary'><div className='design-profile-avatar'>{profile.avatar_url ? <img src={profile.avatar_url} alt='' style={{width:'100%',height:'100%',borderRadius:'50%',objectFit:'cover'}}/> : profile.display_name?.split(' ').map(n=>n[0]).slice(0,2).join('')}</div><div className='design-profile-title'><div><h1>{profile.display_name}{profile.is_verified ? ' ✓' : ''}</h1><p>@{profile.username} · {profile.user_type} · {profile.location}</p>{profile.player_profile?.availability==='open_to_trials' && <p style={{color:'#00b746'}}>● Open to trials</p>}</div><div className='design-profile-metrics'>{[[profile.follower_count||0,'Followers'],[profile.following_count||0,'Following'],[stats.reduce((n,s)=>n+(s.appearances||0),0),'Appearances'],[stats.reduce((n,s)=>n+(s.goals||0),0),'Goals'],[stats.reduce((n,s)=>n+(s.assists||0),0),'Assists'],[endorsements.length,'Endorsements']].map(([value,label])=><div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div></div>{own ? <><Link to='/cv'>Football CV</Link> · <Link to='/analytics'>Profile analytics</Link> · <Link to='/verification'>Verification</Link> · <Link to='/squad'>Squad membership</Link></> : <><button disabled={busy} onClick={() => run(() => put(`/api/follows/${profile.id}`, {}, profile.is_following ? 'DELETE' : 'POST'))}>{profile.is_following ? 'Unfollow' : 'Follow'}</button><Link to={`/messages?to=${profile.username}`}>Send a message</Link> · <Link to='/safety'>Report or block</Link></>}</section>
 <nav className='design-tabs' aria-label='Profile sections'>{tabs.map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setParams({tab:t})}>{t}</button>)}</nav>
 {own && <section className='design-completion'><div><strong>Complete your {profile.user_type} profile ({completionPct}%)</strong><p>Add your football details so the community can discover you.</p><progress max={100} value={completionPct} style={{width:'100%',height:8,accentColor:'#006400'}}/></div><button onClick={()=>setParams({tab:'About',edit:'true'})}>Add missing details</button></section>}
 {profile.user_type==='fan' && profile.fan_profile && <section className='ff-panel' style={{marginBottom:12}}><strong>Fan Reputation: {fanLevel(profile.fan_profile.reputation_points||0)}</strong> ({profile.fan_profile.reputation_points||0} pts)</section>}
 <section hidden={!['Overview','About'].includes(tab)} className='ff-panel design-profile-about'><h2>About</h2><p>{profile.bio || 'No bio added yet.'}</p>{profile.player_profile && <dl>{[['Primary position',profile.player_profile.primary_position],['Secondary position',profile.player_profile.secondary_positions?.join(', ')],['Dominant foot',profile.player_profile.dominant_foot],['Jersey number',profile.player_profile.jersey_number],['Playing style',profile.player_profile.playing_style_tags?.join(' · ')],['Availability',profile.player_profile.availability?.replaceAll('_',' ')]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value || 'Not provided'}</dd></div>)}</dl>}</section>
 <section hidden={tab!=='Highlights'}><h2>Highlights</h2><div className='design-profile-highlights'>{videos.map(video=><Link key={video.id} to={video.post_id?`/post/${video.post_id}`:'/highlights'}>{video.thumbnail_url && <img src={video.thumbnail_url} alt=''/>}<p>{video.title || 'Football highlight'}</p></Link>)}</div>{!videos.length && <p>No highlights yet.</p>}{own && <Link to='/upload-highlight'>Upload a highlight</Link>}</section>
 {own && <details hidden={tab!=='About'} open={params.get('edit')==='true'} id='profile-Overview' className='ff-panel'><summary>Edit profile</summary><Form busy={busy} fields={[{
            name: 'display_name',
            label: 'Display name',
            required: true,
            value: profile.display_name
          }, {
            name: 'bio',
            label: 'Bio',
            type: 'textarea',
            max: 300,
            value: profile.bio
          }]} onSubmit={f => run(async () => {
            const r = await put('/api/profiles/me', f);
            saveSession(localStorage.getItem('ff_token'), {
              ...user,
              ...r.data
            });
          })} /><label className='ff-field'>Profile photo<input type='file' accept='image/jpeg,image/png,image/webp,image/gif' onChange={e => photo(e, 'avatar')} /></label><label className='ff-field'>Cover photo<input type='file' accept='image/jpeg,image/png,image/webp,image/gif' onChange={e => photo(e, 'cover')} /></label>
 {profile.user_type === 'player' && <Form busy={busy} label='Save player details' fields={[{
            name: 'full_name',
            label: 'Full name',
            value: profile.player_profile?.full_name || profile.display_name
          }, {
            name: 'date_of_birth',
            label: 'Date of birth',
            type: 'date',
            value: profile.player_profile?.date_of_birth
          }, {
            name: 'nationality',
            label: 'Nationality',
            value: profile.player_profile?.nationality
          }, {
            name: 'primary_position',
            label: 'Position',
            options: ['', 'GK', 'CB', 'LB', 'RB', 'CDM', 'CM', 'CAM', 'LW', 'RW', 'ST', 'CF'],
            value: profile.player_profile?.primary_position
          }, {
            name: 'dominant_foot',
            label: 'Dominant foot',
            options: ['', 'left', 'right', 'both'],
            value: profile.player_profile?.dominant_foot
          }, {
            name: 'height_cm',
            label: 'Height (cm)',
            type: 'number',
            min: 140,
            max: 220,
            value: profile.player_profile?.height_cm
          }]} onSubmit={f => run(() => put('/api/profiles/me/player', Object.fromEntries(Object.entries(f).filter(([, v]) => v).map(([k, v]) => [k, k === 'height_cm' ? Number(v) : v]))))} />}
 {profile.user_type === 'club' && <Form busy={busy} label='Save club details' fields={[{
            name: 'club_name',
            label: 'Club name',
            required: true,
            value: profile.club_profile?.club_name
          }, {
            name: 'country',
            label: 'Country',
            value: profile.club_profile?.country
          }, {
            name: 'city',
            label: 'City',
            value: profile.club_profile?.city
          }, {
            name: 'league',
            label: 'League',
            value: profile.club_profile?.league
          }]} onSubmit={f => run(() => put('/api/profiles/me/club', f))} />}
 {profile.user_type === 'scout' && <Form busy={busy} label='Save scout details' fields={[{
            name: 'organization',
            label: 'Organisation',
            value: profile.scout_profile?.organization
          }, {
            name: 'license_number',
            label: 'Licence number',
            value: profile.scout_profile?.license_number
          }]} onSubmit={f => run(() => put('/api/profiles/me/scout', f))} />}
 {profile.user_type === 'coach' && <Form busy={busy} label='Save coaching details' fields={[{
            name: 'license_level',
            label: 'Coaching qualification',
            value: profile.coach_profile?.license_level
          }]} onSubmit={f => run(() => put('/api/profiles/me/coach', f))} />}
 {profile.user_type === 'fan' && <Form busy={busy} label='Save fan details' fields={[{
            name: 'favorite_club_name',
            label: 'Favourite club',
            value: profile.fan_profile?.favorite_club_name
          }]} onSubmit={f => run(() => put('/api/profiles/me/fan', f))} />}
 </details>}
 {profile.user_type === 'player' && <><section hidden={tab!=='About'} className='ff-panel'><h2>Availability</h2><p>{profile.player_profile?.availability?.replaceAll('_',' ') || 'Not specified'}</p><p>{profile.player_profile?.preferred_location}</p>{own && <Form busy={busy} label='Save availability' fields={[{name:'availability',label:'Availability',options:['not_specified','open_to_trials','open_to_transfer','unavailable'],value:profile.player_profile?.availability},{name:'preferred_location',label:'Preferred location',value:profile.player_profile?.preferred_location},{name:'available_from',label:'Available from',type:'date',value:profile.player_profile?.available_from},{name:'willing_to_relocate',label:'Willing to relocate',options:['no','yes'],value:profile.player_profile?.willing_to_relocate?'yes':'no'}]} onSubmit={f=>run(()=>put('/api/profiles/me/player',{...f,available_from:f.available_from||null,willing_to_relocate:f.willing_to_relocate==='yes'}))}/>}</section><section hidden={tab!=='About'} className='ff-panel'><h2>Player details</h2><p>{profile.player_profile?.primary_position || 'Position not provided'} · {profile.player_profile?.dominant_foot || 'Dominant foot not provided'} · {profile.player_profile?.nationality}</p></section><section hidden={!['Overview','Career'].includes(tab)} id='profile-Career-history' className='ff-panel'><h2>Career history</h2>{career.length ? career.map(c => <div key={c.id}><p>{c.club_name} · {c.role} · {c.start_date}–{c.end_date || 'Present'}</p>{own && <button disabled={busy} onClick={() => run(() => apiFetch(`/api/profiles/${profile.id}/career/${c.id}`, {
                method: 'DELETE'
              }))}>Remove entry</button>}</div>) : <p>No career entries yet.</p>}{own && <details><summary>Add career entry</summary><Form busy={busy} fields={[{
                name: 'club_name',
                label: 'Club',
                required: true
              }, {
                name: 'role',
                label: 'Role'
              }, {
                name: 'start_date',
                label: 'Start date',
                type: 'date',
                required: true
              }, {
                name: 'end_date',
                label: 'End date (blank for current)',
                type: 'date'
              }]} onSubmit={f => run(() => put(`/api/profiles/${user.id}/career`, {
                ...f,
                end_date: f.end_date || undefined,
                is_current: !f.end_date
              }, 'POST'))} /></details>}</section><section hidden={tab!=='Stats'} id='profile-Season-statistics' className='ff-panel'><h2>Season statistics</h2>{stats.length ? <><div className='profile-stat-summary'>{[['Appearances','appearances'],['Goals','goals'],['Assists','assists']].map(([label,key])=><div key={key}><strong>{stats.reduce((total,season)=>total+(season[key]||0),0)}</strong><span>{label}</span></div>)}</div><div className='profile-season-table'><table><caption>Season overview</caption><thead><tr>{['Season','Club','Appearances','Goals','Assists'].map(label=><th key={label} scope='col'>{label}</th>)}</tr></thead><tbody>{stats.map(season=><tr key={season.id}><td>{season.season}</td><td>{season.club_name}</td><td>{season.appearances}</td><td>{season.goals}</td><td>{season.assists}</td></tr>)}</tbody></table></div><h3>Goals & assists by season</h3><div className='profile-season-chart'>{stats.map(season=><div key={season.id}><strong>{season.season}</strong><label>Goals <meter min='0' max={Math.max(1,...stats.map(s=>Math.max(s.goals||0,s.assists||0)))} value={season.goals||0}/>{season.goals||0}</label><label>Assists <meter min='0' max={Math.max(1,...stats.map(s=>Math.max(s.goals||0,s.assists||0)))} value={season.assists||0}/>{season.assists||0}</label></div>)}</div></> : <p>No statistics yet.</p>}{own && <details><summary>Add or update season statistics</summary><Form busy={busy} fields={[{
                name: 'season',
                label: 'Season (e.g. 2026-27)',
                required: true
              }, {
                name: 'club_name',
                label: 'Club',
                required: true
              }, ...['appearances', 'goals', 'assists'].map(name => ({
                name,
                label: name,
                type: 'number',
                min: 0,
                value: 0
              }))]} onSubmit={f => run(() => put(`/api/profiles/${user.id}/stats`, {
                ...f,
                appearances: Number(f.appearances),
                goals: Number(f.goals),
                assists: Number(f.assists)
              }))} /></details>}</section></>}
 <section hidden={tab!=='Endorsements'} id='profile-Endorsements' className='ff-panel'><h2>Endorsements</h2>{endorsements.length ? <><div className='profile-skill-list'>{[...new Set(endorsements.map(e=>e.skill))].map(skill=><div key={skill}><strong>{skill}</strong><meter min='0' max={endorsements.length} value={endorsements.filter(e=>e.skill===skill).length}/><span>{endorsements.filter(e=>e.skill===skill).length}</span></div>)}</div><h3>Recent endorsements</h3>{endorsements.map(e=><article className='profile-endorsement' key={e.id}><span className='design-avatar'>{e.endorser?.display_name?.slice(0,1)}</span><div><strong>{e.endorser?.display_name || 'Football community member'}</strong><p>Endorsed {e.skill}</p></div></article>)}</> : <p>No endorsements yet.</p>}{!own && profile.user_type === 'player' && ['coach', 'scout'].includes(user.user_type) && <Form busy={busy} label='Endorse skill' fields={[{
            name: 'skill',
            label: 'Skill',
            options: ['pace', 'shooting', 'passing', 'dribbling', 'defending', 'tackling', 'leadership', 'communication', 'vision', 'positioning']
          }]} onSubmit={f => run(() => put(`/api/profiles/${profile.id}/endorse`, f, 'POST'))} />}</section>
 <section hidden={!['Overview','Posts'].includes(tab)} id='profile-Posts'><h2>{tab==='Overview'?'Recent activity':'Posts'}</h2>{posts.length ? posts.map(p => <article className='ff-panel' key={p.id}><p>{p.content}</p>{p.image_urls?.map(url => <img src={url} key={url} alt='Post' style={{
              maxWidth: 250,
              maxHeight: 250
            }} />)}<Link to={`/post/${p.id}`}>View post and comments</Link></article>) : <p>No posts yet.</p>}
  <div style={{marginTop:16}} className='ff-panel'>
    <div style={{display:'flex',gap:8,alignItems:'center',marginBottom:10}}>
      <strong style={{marginRight:'auto'}}>Community Activity</strong>
      {['likes','reposts','saved'].map(k=><button key={k} type='button' className={`settings-chip ${activityKind===k?'active':''}`} onClick={()=>setActivityKind(k)}>{k}</button>)}
    </div>
    {activityItems.length ? activityItems.slice(0,5).map(item=><p key={item.id} style={{fontSize:13}}><Link to={`/post/${item.post_id||item.id}`}>{item.content||'View post'}</Link></p>) : <p style={{color:'#666',fontSize:13}}>No public {activityKind} activity.</p>}
  </div>
 </section>
 </>}</div>{profile && <aside className='design-side'><section className='ff-panel'><h2>{profile.user_type === 'player' ? 'Player snapshot' : 'Profile snapshot'}</h2><dl><dt>Role</dt><dd>{profile.user_type}</dd><dt>Location</dt><dd>{profile.location || 'Not provided'}</dd><dt>Followers</dt><dd>{profile.follower_count || 0}</dd>{profile.player_profile && <><dt>Position</dt><dd>{profile.player_profile.primary_position || 'Not provided'}</dd><dt>Dominant foot</dt><dd>{profile.player_profile.dominant_foot || 'Not provided'}</dd><dt>Height</dt><dd>{profile.player_profile.height_cm ? profile.player_profile.height_cm+' cm' : 'Not provided'}</dd><dt>Weight</dt><dd>{profile.player_profile.weight_kg ? profile.player_profile.weight_kg+' kg' : 'Not provided'}</dd><dt>Nationality</dt><dd>{profile.player_profile.nationality || 'Not provided'}</dd></>}</dl></section><section className='ff-panel'><h2>Discover football talent</h2><p>Explore players, clubs and opportunities across the football community.</p><Link to='/players'>Find players</Link><p><Link to='/opportunities'>Explore opportunities</Link></p></section>{profile.player_profile && <section className='ff-panel'><h2>Availability</h2><p style={{color:'#006400'}}>{profile.player_profile.availability?.replaceAll('_',' ') || 'Not specified'}</p><dl><dt>Preferred location</dt><dd>{profile.player_profile.preferred_location || 'Not provided'}</dd><dt>Willing to relocate</dt><dd>{profile.player_profile.willing_to_relocate?'Yes':'No'}</dd><dt>Available from</dt><dd>{profile.player_profile.available_from || 'Not provided'}</dd></dl></section>}</aside>}</main></div>;
}
