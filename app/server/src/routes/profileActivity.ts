import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { supabaseAdmin as db } from '../lib/supabase'
import { dbError, pageSchema, unavailable } from '../domain/mockup'
import { canViewProfile, visiblePosts } from '../services/access.service'
const profileActivity:FastifyPluginAsync=async app=>{
 app.get('/:id/activity/:kind',{preHandler:[app.optionalAuth]},async req=>{
  const {id,kind}=z.object({id:z.string().uuid(),kind:z.enum(['likes','reposts','saved'])}).parse(req.params)
  if(!await canViewProfile(req.user?.id,id))unavailable('Profile unavailable')
  const {data:prefs,error}=await db.from('user_settings').select('show_likes,show_reposts,show_saved_highlights').eq('user_id',id).maybeSingle();dbError(error)
  const fields={likes:'show_likes',reposts:'show_reposts',saved:'show_saved_highlights'} as const
  if(req.user?.id!==id&&(prefs?.[fields[kind]]===false||(kind==='saved'&&prefs?.show_saved_highlights!==true)))unavailable('Activity is private')
  const {page,limit}=pageSchema.parse(req.query)
  const {data,error:e}=await db.from(kind==='saved'?'bookmarks':kind).select('created_at,post:posts!inner(*,video:videos(*))').eq('user_id',id).order('created_at',{ascending:false}).range((page-1)*limit,page*limit-1);dbError(e)
  return {success:true,data:await visiblePosts(req.user?.id,(data||[]).map((r:any)=>r.post).filter(Boolean))}
 })
}
export default profileActivity
