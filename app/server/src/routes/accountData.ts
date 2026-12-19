import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { supabaseAdmin as db } from '../lib/supabase'
const datasets={profile:{table:'profiles',owner:'id',columns:'id,username,display_name,bio,avatar_url,cover_url,country,city,location,website_url,user_type,interests,created_at'},media:{table:'videos',owner:'uploader_id',columns:'id,title,description,cloudflare_playback_url,thumbnail_url,created_at'},settings:{table:'user_settings',owner:'user_id',columns:'*'},notifications:{table:'notifications',owner:'recipient_id',columns:'id,actor_id,type,entity_type,entity_id,read_at,created_at'},security:{table:'security_events',owner:'user_id',columns:'id,event,device,created_at'},posts:{table:'posts',owner:'author_id',columns:'id,content,post_type,image_urls,tags,created_at'},comments:{table:'comments',owner:'author_id',columns:'id,post_id,parent_id,content,created_at'},messages:{table:'messages',owner:'sender_id',columns:'id,conversation_id,content,created_at'},applications:{table:'applications',owner:'player_id',columns:'id,opportunity_id,status,cover_note,created_at'},role_history:{table:'role_switch_history',owner:'user_id',columns:'id,previous_role,next_role,created_at'}} as const
const accountData:FastifyPluginAsync=async app=>{
 app.addHook('preHandler',app.authenticate)
 app.get('/export',async()=>({success:true,data:{datasets:['account','profile','media','settings','notifications','security','posts','comments','messages','conversation_messages','applications','role_history'],page_size:500}}))
 app.get('/export/account',async req=>{
  const {data,error}=await db.from('profiles').select('*,player_profile:player_profiles!player_profiles_profile_id_fkey(*),club_profile:club_profiles!club_profiles_profile_id_fkey(*),coach_profile:coach_profiles!coach_profiles_profile_id_fkey(*),scout_profile:scout_profiles!scout_profiles_profile_id_fkey(*),fan_profile:fan_profiles!fan_profiles_profile_id_fkey(*),layers:profile_layers(role,is_verified,created_at)').eq('id',req.user.id).single()
  if(error)throw new Error('Unable to export account')
  const {fcm_token,is_admin,...profile}=data
  const {data:identity,error:authError}=await db.auth.getUser(req.headers.authorization!.slice(7))
  if(authError)throw new Error('Unable to export account identity')
  return {success:true,data:{profile,email:identity.user?.email,phone:identity.user?.phone,hasMore:false}}
 })
 app.get('/export/conversation_messages',async req=>{
  const {page}=z.object({page:z.coerce.number().int().min(1).max(100000).default(1)}).parse(req.query)
  const {data,error}=await db.from('messages').select('id,conversation_id,sender_id,content,kind,payload,created_at,conversation:conversations!inner(participant_ids)').contains('conversation.participant_ids',[req.user.id]).order('created_at').order('id').range((page-1)*500,page*500)
  if(error)throw new Error('Unable to export conversations')
  return {success:true,data:{records:(data||[]).slice(0,500).map(({conversation,...message})=>message),hasMore:(data||[]).length>500,page,dataset:'conversation_messages'}}
 })
 app.get('/export/:dataset',async(req,reply)=>{
  const {dataset}=z.object({dataset:z.enum(['profile','media','settings','notifications','security','posts','comments','messages','applications','role_history'])}).parse(req.params)
  const {page}=z.object({page:z.coerce.number().int().min(1).max(100000).default(1)}).parse(req.query)
  const config=datasets[dataset];const size=500
  const {data,error}=await db.from(config.table).select(config.columns).eq(config.owner,req.user.id).order('created_at').order(dataset==='settings'?'user_id':'id').range((page-1)*size,page*size)
  if(error)throw new Error('Unable to export account data')
  const rows=data||[]
  return {success:true,data:{records:rows.slice(0,size),hasMore:rows.length>size,page,dataset}}
 })
 app.get('/history/:kind',async req=>{
  const {kind}=z.object({kind:z.enum(['search','watch'])}).parse(req.params)
  const {data,error}=await db.from('account_history').select('id,value,created_at').eq('user_id',req.user.id).eq('kind',kind).order('created_at',{ascending:false}).limit(100)
  if(error)throw new Error('Unable to load history');return {success:true,data}
 })
 app.post('/history/:kind',async req=>{
  const {kind}=z.object({kind:z.enum(['search','watch'])}).parse(req.params)
  const {value}=z.object({value:z.string().trim().min(1).max(200)}).strict().parse(req.body)
  if(kind==='watch')z.string().uuid().parse(value)
  const {error}=await db.from('account_history').upsert({user_id:req.user.id,kind,value,created_at:new Date().toISOString()},{onConflict:'user_id,kind,value'})
  if(error)throw new Error('Unable to save history');return {success:true}
 })
 app.delete('/history/:kind',async req=>{
  const {kind}=z.object({kind:z.enum(['search','watch'])}).parse(req.params)
  const {error}=await db.from('account_history').delete().eq('user_id',req.user.id).eq('kind',kind)
  if(error)throw new Error('Unable to clear history');return {success:true}
 })
 app.delete('/history/recommendations',async(req)=>{
  for(const table of ['feed_feedback','feed_sessions']){const {error}=await db.from(table).delete().eq('user_id',req.user.id);if(error)throw new Error('Unable to clear recommendation history')}
  return {success:true}
 })
}
export default accountData
