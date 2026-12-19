import { supabaseAdmin as db } from '../lib/supabase';
export async function blockedIds(userId: string): Promise<string[]> {
    const { data, error } = await db.from('blocked_users').select('blocker_id,blocked_id').or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`);
    if (error)
        throw new Error('Unable to check access permissions');
    return (data || []).map(x => x.blocker_id === userId ? x.blocked_id : x.blocker_id);
}
export async function canViewProfile(viewerId: string | undefined, profileId: string) {
    if (viewerId === profileId)
        return true;
    if (viewerId && (await blockedIds(viewerId)).includes(profileId))
        return false;
    const { data, error } = await db.from('user_settings').select('profile_visibility').eq('user_id', profileId).maybeSingle();
    if (error)
        throw new Error('Unable to check profile visibility');
    return data?.profile_visibility !== 'private' && (data?.profile_visibility !== 'members' || !!viewerId);
}
export async function canMessage(senderId: string, recipientId: string) {
    if ((await blockedIds(senderId)).includes(recipientId))
        return false;
    const { data, error } = await db.from('user_settings').select('who_can_dm').eq('user_id', recipientId).maybeSingle();
    if (error)
        throw new Error('Unable to check messaging preferences');
    if (data?.who_can_dm === 'nobody')
        return false;
    if (data?.who_can_dm === 'verified') {
        const { data: sender, error } = await db.from('profiles').select('user_type,is_verified').eq('id',senderId).maybeSingle();
        if(error) throw new Error('Unable to check sender verification');
        return !!sender?.is_verified && ['scout','club','coach'].includes(sender.user_type);
    }
    if (data?.who_can_dm === 'following') {
        const { data: follow, error } = await db.from('follows').select('follower_id').eq('follower_id',recipientId).eq('following_id',senderId).maybeSingle();
        if(error) throw new Error('Unable to check messaging preferences');
        return !!follow;
    }
    if (data?.who_can_dm === 'followers') {
        const { data: follow, error: e } = await db.from('follows').select('follower_id').eq('follower_id', senderId).eq('following_id', recipientId).maybeSingle();
        if (e)
            throw new Error('Unable to check messaging preferences');
        return !!follow;
    }
    return true;
}
export async function canViewPost(viewerId: string | undefined, post: {
    author_id: string;
    visibility: string;
}) {
    if (!await canViewProfile(viewerId, post.author_id))
        return false;
    if (post.visibility === 'public' || viewerId === post.author_id)
        return true;
    if (!viewerId)
        return false;
    const { data, error } = await db.from('follows').select('follower_id').eq('follower_id', viewerId).eq('following_id', post.author_id).maybeSingle();
    if (error)
        throw new Error('Unable to check post access');
    return !!data;
}
export async function visiblePosts<T extends {
    author_id: string;
    visibility: string;
}>(viewerId: string | undefined, posts: T[]) {
    const decisions = await Promise.all(posts.map(p => canViewPost(viewerId, p)));
    let muted: string[] = [];
    if (viewerId) {
        const { data, error } = await db.from('muted_users').select('muted_id').eq('muter_id', viewerId);
        if (error)
            throw new Error('Unable to check muted accounts');
        muted = (data || []).map(m => m.muted_id);
    }
    const available=posts.filter((p, i) => decisions[i] && !muted.includes(p.author_id));
    return filterContent(viewerId,available);
}
export async function publicProfile(viewerId: string | undefined, profile: any) {
    const { fcm_token, is_admin, settings, last_active_at, ...safe } = profile;
    if (viewerId === profile.id)
        return safe;
    const { data, error } = await db.from('user_settings').select('*').eq('user_id', profile.id).maybeSingle();
    if (error)
        throw new Error('Unable to check profile preferences');
    if (data?.show_location === false) {
        safe.location = null; safe.country=null; safe.city=null;
        for (const k of ['club_profile', 'coach_profile', 'scout_profile'])
            if (safe[k])
                safe[k] = { ...safe[k], country: null, city: null };
    }
    if (data?.show_age === false && safe.player_profile)
        safe.player_profile = { ...safe.player_profile, date_of_birth: null };
    if (data?.show_height_weight === false && safe.player_profile) safe.player_profile={...safe.player_profile,height_cm:null,weight_kg:null};
    if (data?.show_stats === false) { delete safe.stats; delete safe.player_stats; delete safe.current_season_stats; }
    if (data?.show_club_history === false) { delete safe.career; delete safe.career_history; if(safe.player_profile)safe.player_profile={...safe.player_profile,current_club_id:null}; }
    return safe;
}
export async function protectProfilePayload(viewer: string | undefined, value: any): Promise<any> {
    if (Array.isArray(value))
        return (await Promise.all(value.map(v => protectProfilePayload(viewer, v)))).filter(v => v !== null);
    if (!value || typeof value !== 'object')
        return value;
    if (value.profile_id) {
        if (!await canViewProfile(viewer, value.profile_id))
            return null;
        const p = await publicProfile(viewer, { id: value.profile_id, player_profile: value });
        value = p.player_profile;
    }
    if (value.id && value.username) {
        if (!await canViewProfile(viewer, value.id))
            return null;
        value = await publicProfile(viewer, value);
    }
    return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([k, v]) => [k, await protectProfilePayload(viewer, v)])));
}

export async function canDiscoverProfile(viewer: string | undefined, id: string, highlights = false) {
    if (!await canViewProfile(viewer,id)) return false;
    if(viewer===id)return true;
    const {data:p,error}=await db.from('user_settings').select('show_in_search,show_to_recruiters,show_in_highlights').eq('user_id',id).maybeSingle();
    if(error)throw new Error('Unable to check discovery privacy');
    if(highlights)return p?.show_in_highlights!==false;
    if(p?.show_in_search===false)return false;
    if(viewer && p?.show_to_recruiters===false){const {data:v,error}=await db.from('profiles').select('user_type').eq('id',viewer).maybeSingle();if(error)throw new Error('Unable to check viewer');if(['scout','club','coach'].includes(v?.user_type))return false;}
    return true;
}
export async function filterContent<T>(viewer: string | undefined, posts: T[]): Promise<T[]> {
    if(!viewer)return posts;
    const {data:prefs,error}=await db.from('user_settings').select('*').eq('user_id',viewer).maybeSingle();
    if(error)throw new Error('Unable to check content preferences');
    if(!prefs)return posts;
    let reported=new Set<string>();
    if(prefs.hide_sensitive_content){const {data,error}=await db.from('reports').select('entity_id').eq('reporter_id',viewer);if(error)throw new Error('Unable to check reported content');reported=new Set((data||[]).map(r=>r.entity_id));}
    const authors=[...new Set([viewer,...posts.map((p:any)=>p.author_id).filter(Boolean)])];
    const {data:locations,error:locationError}=await db.from('profiles').select('id,country,city').in('id',authors);
    if(locationError)throw new Error('Unable to load content locations');
    const places=new Map((Array.isArray(locations)?locations:[]).map(p=>[p.id,p]));
    const mine=places.get(viewer);
    const africaCodes='DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW'.split(' ');
    const names=new Intl.DisplayNames(['en'],{type:'region'});
    const africa=new Set(africaCodes.flatMap(code=>[code.toLowerCase(),names.of(code)?.toLowerCase()||'']));
    const normalized=(v:unknown)=>typeof v==='string'?v.toLowerCase().trim():'';
    const countryName=(v:unknown)=>{const value=normalized(v);if(!/^[a-z]{2}$/.test(value))return value;try{return normalized(names.of(value.toUpperCase()))}catch{return value}};
    const filtered=posts.filter((raw:any)=>{
        if(raw.author_id===viewer)return true;
        const place=places.get(raw.author_id),country=countryName(place?.country),ownCountry=countryName(mine?.country);
        if(country && ownCountry && country===ownCountry){if(prefs.show_country_content===false)return false;}
        else if(africa.has(country)){if(prefs.show_africa_content===false)return false;}
        else if(prefs.show_global_content===false)return false;
        const text=[raw.content,...(raw.hashtags||[]),...(raw.tags||[])].join(' ').toLowerCase();
        if((prefs.muted_words||[]).some((word:string)=>text.includes(word.replace(/^#/,''))))return false;
        if(prefs.hide_sensitive_content&&(raw.is_sensitive||reported.has(raw.id)))return false;
        if(prefs.show_fan_polls===false&&raw.post_type==='poll')return false;
        const filters:Record<string,string>={show_tactical_analysis:'tactic',show_match_debates:'debate',show_trial_opportunities:'trial'};
        return !Object.entries(filters).some(([key,word])=>prefs[key]===false&&(raw.tags||[]).some((tag:string)=>tag.toLowerCase().includes(word)));
    });
    if(prefs.prioritize_local && mine?.city)filtered.sort((a:any,b:any)=>Number(normalized(places.get(b.author_id)?.city)===normalized(mine.city))-Number(normalized(places.get(a.author_id)?.city)===normalized(mine.city)));
    return filtered;
}
