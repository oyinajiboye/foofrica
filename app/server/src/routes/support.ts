import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { supabaseAdmin as db } from '../lib/supabase'
import { dbError, idParams, pageSchema, unavailable } from '../domain/mockup'
const support:FastifyPluginAsync=async app=>{
 app.addHook('preHandler',app.authenticate)
 app.get('/tickets',async req=>{
  const {page,limit}=pageSchema.parse(req.query)
  const {data,error}=await db.from('support_tickets').select('*').eq('user_id',req.user.id).order('created_at',{ascending:false}).range((page-1)*limit,page*limit-1);dbError(error)
  return {success:true,data}
 })
 app.post('/tickets',{config:{rateLimit:{max:5,timeWindow:'1 hour'}}},async req=>{
  const body=z.object({category:z.enum(['account','billing','bug','safety','feedback','other']),subject:z.string().trim().min(3).max(160),message:z.string().trim().min(1).max(5000)}).strict().parse(req.body)
  const {data,error}=await db.rpc('create_support_ticket',{actor:req.user.id,category_name:body.category,title:body.subject,message:body.message});dbError(error)
  return {success:true,data}
 })
 async function ticketAccess(id:string,user:string){
  const {data,error}=await db.from('support_tickets').select('*').eq('id',id).maybeSingle();dbError(error)
  if(!data)unavailable('Ticket not found',404)
  if(data.user_id!==user){const {data:admin,error}=await db.from('profiles').select('is_admin').eq('id',user).maybeSingle();dbError(error);if(!admin?.is_admin)unavailable('Ticket unavailable',404)}
  return data
 }
 app.get('/tickets/:id',async req=>{
  const {id}=idParams.parse(req.params);const ticket=await ticketAccess(id,req.user.id);const {page,limit}=pageSchema.parse(req.query)
  const {data,error}=await db.from('support_replies').select('id,author_id,body,created_at').eq('ticket_id',id).order('created_at').range((page-1)*limit,page*limit-1);dbError(error)
  return {success:true,data:{...ticket,replies:data}}
 })
 app.post('/tickets/:id/replies',async req=>{
  const {id}=idParams.parse(req.params);await ticketAccess(id,req.user.id)
  const {body}=z.object({body:z.string().trim().min(1).max(5000)}).strict().parse(req.body)
  const {data,error}=await db.from('support_replies').insert({ticket_id:id,author_id:req.user.id,body}).select().single();dbError(error)
  return {success:true,data}
 })
 app.put('/tickets/:id',async req=>{
  const {id}=idParams.parse(req.params);await ticketAccess(id,req.user.id)
  const {status}=z.object({status:z.enum(['open','pending','resolved'])}).strict().parse(req.body)
  const {data,error}=await db.from('support_tickets').update({status,updated_at:new Date().toISOString()}).eq('id',id).select().single();dbError(error)
  return {success:true,data}
 })
 app.get('/admin/tickets',async req=>{
  const {data:admin,error:ae}=await db.from('profiles').select('is_admin').eq('id',req.user.id).maybeSingle();dbError(ae);if(!admin?.is_admin)unavailable('Admin access required')
  const {page,limit}=pageSchema.parse(req.query)
  const {data,error}=await db.from('support_tickets').select('*').neq('status','resolved').order('created_at').range((page-1)*limit,page*limit-1);dbError(error)
  return {success:true,data}
 })
}
export default support
