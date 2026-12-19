import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { supabaseAdmin as db } from '../lib/supabase'
import { dbError, notificationEvents, notificationPreferenceSchema } from '../domain/mockup'
const notificationFeatures: FastifyPluginAsync = async app => {
 app.addHook('preHandler',app.authenticate)
 app.get('/preferences',async req=>{
  const {data,error}=await db.from('notification_preferences').select('event,in_app,email,push').eq('user_id',req.user.id);dbError(error)
  const existing=new Map((data||[]).map(p=>[p.event,p]))
  return {success:true,data:notificationEvents.map(event=>existing.get(event)||{event,in_app:true,email:false,push:true})}
 })
 app.put('/preferences',async req=>{
  const {preferences}=z.object({preferences:z.array(notificationPreferenceSchema).min(1).max(notificationEvents.length).refine(v=>new Set(v.map(p=>p.event)).size===v.length,'Duplicate event')}).strict().parse(req.body)
  const {data,error}=await db.from('notification_preferences').upsert(preferences.map(p=>({...p,user_id:req.user.id})),{onConflict:'user_id,event'}).select('event,in_app,email,push');dbError(error)
  return {success:true,data}
 })
 app.get('/analytics',async req=>{
  const {data,error}=await db.rpc('notification_summary',{owner_id:req.user.id});dbError(error)
  return {success:true,data}
 })
}
export default notificationFeatures
