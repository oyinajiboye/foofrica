import type { FastifyPluginAsync } from 'fastify'
import { blockedIds, publicProfile } from '../services/access.service'
import { z } from 'zod'
import { supabaseAdmin } from '../lib/supabase'

const directoryRoutes: FastifyPluginAsync = async fastify => {
  fastify.get('/', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { role, q, page, limit, position, nationality, foot, min_age, max_age } = z.object({
      position: z.enum(['GK','CB','LB','RB','CDM','CM','CAM','LW','RW','ST','CF']).optional(),
      nationality: z.string().max(80).optional(), foot: z.enum(['left','right','both']).optional(),
      min_age: z.coerce.number().int().min(16).max(50).optional(),max_age:z.coerce.number().int().min(16).max(50).optional(),
      role: z.enum(['player', 'club', 'scout', 'coach']),
      q: z.string().max(100).default(''),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
    }).parse(request.query)
    const offset = (page - 1) * limit
    let query = supabaseAdmin.from('profiles')
      .select('id,username,display_name,bio,avatar_url,user_type,is_verified,location,settings:user_settings!inner(profile_visibility,show_in_search,show_to_recruiters,show_stats),layers:profile_layers!inner(role,is_verified)' + (role === 'player' ? ',player_profile:player_profiles!player_profiles_profile_id_fkey!inner(primary_position,nationality,dominant_foot,height_cm,date_of_birth)' : ''), { count: 'exact' })
      .in('settings.profile_visibility',['public','members']).eq('settings.show_in_search',true).eq('layers.role',role).order('display_name').order('id')
    const {data:prefs,error:prefsError}=await supabaseAdmin.from('user_settings').select('*').eq('user_id',request.user.id).maybeSingle()
    if(prefsError)throw new Error('Unable to load discovery preferences')
    if(['club','scout','coach'].includes(request.user.user_type))query=query.eq('settings.show_to_recruiters',true)
    if(prefs?.discovery_verified_only)query=query.eq('layers.is_verified',true)
    if(prefs?.discovery_active_only)query=query.gte('last_active_at',new Date(Date.now()-30*86400000).toISOString())
    if(prefs?.discovery_highlights_only){const {data:videos,error}=await supabaseAdmin.from('videos').select('uploader_id').eq('status','ready').limit(10000);if(error)throw new Error('Unable to find highlights');const ids=[...new Set((videos||[]).map(v=>v.uploader_id))];if(!ids.length)return {success:true,data:{data:[],total:0,hasMore:false}};query=query.in('id',ids)}
    const blocked = await blockedIds(request.user.id)
    if (blocked.length) query = query.not('id','in',`(${blocked.join(',')})`)
    if (role === 'player') {
      if(position)query=query.eq('player_profile.primary_position',position)
      else if(prefs?.discovery_positions?.length)query=query.in('player_profile.primary_position',prefs.discovery_positions)
      if(nationality)query=query.ilike('player_profile.nationality',nationality)
      else if(prefs?.discovery_countries?.length)query=query.in('player_profile.nationality',prefs.discovery_countries)
      if(foot)query=query.eq('player_profile.dominant_foot',foot)
      const cutoff=(years:number)=>{const d=new Date();d.setUTCFullYear(d.getUTCFullYear()-years);return d.toISOString().slice(0,10)}
      if(min_age || prefs?.discovery_min_age)query=query.lte('player_profile.date_of_birth',cutoff(min_age || prefs.discovery_min_age))
      if(max_age || prefs?.discovery_max_age)query=query.gt('player_profile.date_of_birth',cutoff((max_age || prefs.discovery_max_age)+1))
    }
    const term = q.trim().replace(/[^\p{L}\p{N} _-]/gu, '')
    if (term) query = query.or(`display_name.ilike.%${term}%,username.ilike.%${term}%`)
    const { data, error, count } = await query.range(offset, offset + limit - 1)
    if (error) return reply.code(500).send({ message: 'Unable to load directory' })
    const rows = data ?? []
    const statsByPlayer = new Map<string, { appearances: number; goals: number; assists: number }>()
    if (role === 'player' && rows.length) {
      const playerIds = rows.filter((p: any) => p.settings?.show_stats !== false).map((p: any) => p.id)
      if (playerIds.length) {
        const { data: statsRows } = await supabaseAdmin.from('player_stats').select('player_id,appearances,goals,assists').in('player_id', playerIds)
        for (const s of statsRows ?? []) {
          const cur = statsByPlayer.get(s.player_id) ?? { appearances: 0, goals: 0, assists: 0 }
          cur.appearances += Number(s.appearances || 0)
          cur.goals += Number(s.goals || 0)
          cur.assists += Number(s.assists || 0)
          statsByPlayer.set(s.player_id, cur)
        }
      }
    }
    return reply.send({ success: true, data: { data: await Promise.all(rows.map((p:any)=>publicProfile(request.user.id,{...p,user_type:role,is_verified:p.layers?.find((l:any)=>l.role===role)?.is_verified || false,player_profile:p.player_profile && statsByPlayer.has(p.id)?{...p.player_profile,...statsByPlayer.get(p.id)}:p.player_profile}))), total: count ?? 0, hasMore: offset + limit < (count ?? 0) } })
  })
}
export default directoryRoutes
