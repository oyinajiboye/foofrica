import type { FastifyPluginAsync } from 'fastify'
import { timingSafeEqual } from 'node:crypto'
import { env } from '../config/env'
import { deliverNotifications } from '../services/notification.service'
import { supabaseAdmin as db } from '../lib/supabase'
import { dbError, unavailable } from '../domain/mockup'
const jobs:FastifyPluginAsync=async app=>{
 app.addHook('preHandler',async req=>{
  const token=req.headers.authorization?.replace(/^Bearer /,'') || ''
  if(!env.JOBS_SECRET)unavailable('Jobs are not configured',503)
  const expected=Buffer.from(env.JOBS_SECRET!),actual=Buffer.from(token)
  if(expected.length!==actual.length || !timingSafeEqual(expected,actual))unavailable('Unauthorized',401)
 })
 app.post('/community',async()=>{const {data,error}=await db.rpc('queue_community_notifications');dbError(error);return {success:true,data:{queued:data}}})
 app.post('/notifications',async()=>({success:true,data:await deliverNotifications()}))
 app.post('/cleanup',async()=>{
  const now=new Date().toISOString()
  const calls=await db.from('calls').update({status:'missed',ended_at:now}).in('status',['ringing','accepted']).lt('expires_at',now);dbError(calls.error)
  const signals=await db.from('call_signals').delete().lt('created_at',new Date(Date.now()-4*3600000).toISOString());dbError(signals.error)
  const history=await db.from('account_history').delete().lt('created_at',new Date(Date.now()-90*86400000).toISOString());dbError(history.error)
  return {success:true}
 })
}
export default jobs
