import type { FastifyPluginAsync } from 'fastify'
import { createHmac } from 'node:crypto'
import { z } from 'zod'
import { env } from '../config/env'
import { supabaseAdmin as db } from '../lib/supabase'
import { dbError, idParams, inviteSchema, pageSchema, unavailable } from '../domain/mockup'
import { canMessage, canViewPost } from '../services/access.service'
import { conversationAccess, needsMessageApproval, checkMessageContent } from '../services/messaging-policy.service'
import { createNotification } from '../services/notification.service'

const richMessages: FastifyPluginAsync = async app => {
  app.addHook('preHandler',app.authenticate)
  app.put('/conversations/:id/request', async req => {
    const { id } = idParams.parse(req.params)
    const { status } = z.object({ status: z.enum(['accepted','declined']) }).strict().parse(req.body)
    const { conv } = await conversationAccess(id,req.user.id)
    if (conv.requested_by === req.user.id) unavailable('Only the recipient can respond')
    const { data, error } = await db.from('conversations').update({ request_status: status }).eq('id',id).eq('request_status','pending').select('id,request_status').maybeSingle()
    dbError(error); if (!data) unavailable('Request already resolved',409)
    return { success: true, data }
  })
  app.get('/conversations/:id/media', async req => {
    const { id } = idParams.parse(req.params); const { page, limit } = pageSchema.parse(req.query)
    await conversationAccess(id,req.user.id)
    const { data, error, count } = await db.from('message_attachments').select('id,file_name,mime_type,file_size,created_at,message:messages!inner(conversation_id,sender_id)',{count:'exact'}).eq('message.conversation_id',id).order('created_at',{ascending:false}).range((page-1)*limit,page*limit-1)
    dbError(error); return { success: true, data: { records: data || [], total: count || 0, page, limit } }
  })
  app.get('/conversations/:id/shared-posts',async req=>{
    const {id}=idParams.parse(req.params);const {page,limit}=pageSchema.parse(req.query)
    await conversationAccess(id,req.user.id)
    const {data,error}=await db.from('messages').select('id,payload,created_at').eq('conversation_id',id).eq('kind','shared_post').order('created_at',{ascending:false}).range((page-1)*limit,page*limit-1);dbError(error)
    const records=[]
    for(const message of data||[]){
      const {data:post,error}=await db.from('posts').select('*,video:videos(id,title,thumbnail_url,status)').eq('id',message.payload.post_id).maybeSingle();dbError(error)
      if(post&&await canViewPost(req.user.id,post))records.push({...message,post})
    }
    return {success:true,data:records}
  })
  app.post('/conversations/:id/cards', async req => {
    const { id } = idParams.parse(req.params)
    const body = z.object({ kind: z.enum(['highlight_request','coach_feedback','shared_post']), content: z.string().trim().min(1).max(2000), post_id: z.string().uuid().optional() }).strict().parse(req.body)
    const { recipient } = await conversationAccess(id,req.user.id,true)
    const { data: prefs, error } = await db.from('user_settings').select('allow_highlight_requests,allow_coach_feedback').eq('user_id',recipient!).maybeSingle(); dbError(error)
    if (body.kind === 'highlight_request' && (req.user.user_type !== 'scout' || prefs?.allow_highlight_requests === false)) unavailable('Highlight requests are unavailable')
    if (body.kind === 'coach_feedback' && (req.user.user_type !== 'coach' || prefs?.allow_coach_feedback === false)) unavailable('Coach feedback is unavailable')
    if (body.kind === 'shared_post') {
      if (!body.post_id) unavailable('Choose a post to share',400)
      const { data: post, error } = await db.from('posts').select('author_id,visibility').eq('id',body.post_id!).maybeSingle(); dbError(error)
      if (!post || !await canViewPost(req.user.id,post) || !await canViewPost(recipient,post)) unavailable('Post unavailable')
    }
    await checkMessageContent(recipient!,body.content)
    const result = await db.rpc('send_direct_message',{ actor:req.user.id,recipient,message:body.content,message_kind:body.kind,message_payload:body.post_id ? {post_id:body.post_id} : {},needs_approval:false }); dbError(result.error)
    await createNotification({ recipientId:recipient!,actorId:req.user.id,type:'message',entityType:'conversation',entityId:id })
    return { success:true,data:result.data }
  })
  app.get('/invitations', async req => {
    const { page, limit } = pageSchema.parse(req.query)
    const { data, error } = await db.from('trial_invitations').select('*').or(`sender_id.eq.${req.user.id},recipient_id.eq.${req.user.id}`).order('created_at',{ascending:false}).range((page-1)*limit,page*limit-1)
    dbError(error); return { success:true,data:(data || []).map(i=>({...i,expired:i.status==='pending' && Date.parse(i.expires_at)<=Date.now()})) }
  })
  app.get('/invitations/:id',async req=>{
    const {id}=idParams.parse(req.params)
    const {data,error}=await db.from('trial_invitations').select('*').eq('id',id).or(`sender_id.eq.${req.user.id},recipient_id.eq.${req.user.id}`).maybeSingle();dbError(error)
    if(!data)unavailable('Invitation unavailable',404)
    return {success:true,data:{...data,expired:data.status==='pending'&&Date.parse(data.expires_at)<=Date.now()}}
  })
  app.post('/invitations', async req => {
    const body = inviteSchema.parse(req.body)
    if (!['club','scout','coach'].includes(req.user.user_type) || !req.user.profile.is_verified) unavailable('A verified club, scout or coach must send the invitation')
    if (!await canMessage(req.user.id,body.recipient_id)) unavailable('Recipient unavailable')
    const { data: prefs, error } = await db.from('user_settings').select('allow_trial_invites').eq('user_id',body.recipient_id).maybeSingle(); dbError(error)
    if (prefs?.allow_trial_invites === false) unavailable('Trial invitations are disabled')
    const { data: player, error: e } = await db.from('profile_layers').select('role').eq('user_id',body.recipient_id).eq('role','player').maybeSingle(); dbError(e)
    if (!player) unavailable('Recipient needs a player profile',400)
    if (body.opportunity_id) {
      const { data: op, error } = await db.from('opportunities').select('club_id,status,deadline').eq('id',body.opportunity_id).maybeSingle(); dbError(error)
      if (!op || op.club_id!==req.user.id || op.status!=='open' || Date.parse(op.deadline)<=Date.now()) unavailable('Opportunity unavailable')
    }
    const { data, error: err } = await db.rpc('create_trial_invitation',{ actor:req.user.id,recipient:body.recipient_id,title:body.title,place:body.location,starts:body.starts_at,expires:body.expires_at,details:body.details,opportunity:body.opportunity_id || null,needs_approval:await needsMessageApproval(req.user.id,body.recipient_id) }); dbError(err)
    await createNotification({ recipientId:body.recipient_id,actorId:req.user.id,type:'trial_invitation',entityType:'trial_invitation',entityId:data.id,eventKey:`trial:${data.id}` })
    return { success:true,data }
  })
  app.put('/invitations/:id', async req => {
    const { id } = idParams.parse(req.params); const { status } = z.object({ status:z.enum(['accepted','declined','cancelled']) }).strict().parse(req.body)
    const { data, error } = await db.rpc('respond_trial_invitation',{ invitation_id:id,actor:req.user.id,decision:status }); dbError(error)
    await createNotification({recipientId:req.user.id===data.sender_id?data.recipient_id:data.sender_id,actorId:req.user.id,type:'trial_reply',entityType:'trial_invitation',entityId:id,eventKey:`trial:${id}:${status}`})
    return { success:true,data }
  })
  app.get('/calls/config', async req => {
    const iceServers: unknown[] = []
    if (env.STUN_URL) iceServers.push({urls:env.STUN_URL})
    if (env.TURN_URL && env.TURN_SECRET) {
      const username = `${Math.floor(Date.now()/1000)+3600}:${req.user.id}`
      iceServers.push({urls:env.TURN_URL,username,credential:createHmac('sha1',env.TURN_SECRET).update(username).digest('base64')})
    }
    return {success:true,data:{iceServers,relay_available:!!(env.TURN_URL && env.TURN_SECRET),signal_poll_ms:1000}}
  })
  app.get('/calls', async req => {
    const { data, error } = await db.from('calls').select('*').or(`caller_id.eq.${req.user.id},callee_id.eq.${req.user.id}`).in('status',['ringing','accepted']).gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false}).limit(20)
    dbError(error); return {success:true,data}
  })
  app.post('/conversations/:id/calls', async req => {
    const { id } = idParams.parse(req.params); const { kind } = z.object({kind:z.enum(['audio','video'])}).strict().parse(req.body)
    const { recipient } = await conversationAccess(id,req.user.id,true)
    const expired = await db.from('calls').update({status:'missed',ended_at:new Date().toISOString()}).eq('conversation_id',id).in('status',['ringing','accepted']).lt('expires_at',new Date().toISOString()); dbError(expired.error)
    const { data, error } = await db.from('calls').insert({conversation_id:id,caller_id:req.user.id,callee_id:recipient,kind}).select().single(); dbError(error)
    await createNotification({recipientId:recipient!,actorId:req.user.id,type:'call',entityType:'call',entityId:data.id,eventKey:`call:${data.id}`})
    return {success:true,data}
  })
  async function getCall(id:string,userId:string,write=true) {
    const {data,error}=await db.from('calls').select('*').eq('id',id).maybeSingle();dbError(error)
    if(!data||![data.caller_id,data.callee_id].includes(userId))unavailable('Call unavailable')
    await conversationAccess(data.conversation_id,userId,write)
    return data
  }
  app.get('/calls/:id',async req=>{
    const {id}=idParams.parse(req.params)
    return {success:true,data:await getCall(id,req.user.id,false)}
  })
  app.put('/calls/:id', async req => {
    const {id}=idParams.parse(req.params);const {status}=z.object({status:z.enum(['accepted','declined','ended'])}).strict().parse(req.body)
    const call=await getCall(id,req.user.id,status!=='ended')
    if(status!=='ended' && call.callee_id!==req.user.id)unavailable('Only the callee can answer')
    if(!['ringing','accepted'].includes(call.status)||Date.parse(call.expires_at)<=Date.now()||(status!=='ended'&&call.status!=='ringing'))unavailable('Call no longer available',409)
    const now=new Date().toISOString()
    const {data,error}=await db.from('calls').update({status,...(status==='accepted'?{answered_at:now,expires_at:new Date(Date.now()+4*3600000).toISOString()}:{ended_at:now})}).eq('id',id).eq('status',call.status).select().maybeSingle();dbError(error)
    if(!data)unavailable('Call changed; refresh',409)
    if(status!=='accepted'){const result=await db.from('call_signals').delete().eq('call_id',id);dbError(result.error)}
    return {success:true,data}
  })
  app.post('/calls/:id/signals', {config:{rateLimit:{max:120,timeWindow:'1 minute'}}}, async req => {
    const {id}=idParams.parse(req.params)
    const body=z.discriminatedUnion('kind',[
      z.object({kind:z.literal('offer'),payload:z.object({type:z.literal('offer'),sdp:z.string().max(60000)}).strict()}).strict(),
      z.object({kind:z.literal('answer'),payload:z.object({type:z.literal('answer'),sdp:z.string().max(60000)}).strict()}).strict(),
      z.object({kind:z.literal('ice'),payload:z.object({candidate:z.string().max(4000),sdpMid:z.string().max(100).nullable().optional(),sdpMLineIndex:z.number().int().min(0).max(100).nullable().optional(),usernameFragment:z.string().max(256).optional()}).strict()}).strict()
    ]).parse(req.body)
    const call=await getCall(id,req.user.id)
    if(call.status!=='accepted'||Date.parse(call.expires_at)<=Date.now())unavailable('Answer the call before exchanging media signals',409)
    if((body.kind==='offer'&&call.caller_id!==req.user.id)||(body.kind==='answer'&&call.callee_id!==req.user.id))unavailable('Invalid signaling role')
    const {error}=await db.from('call_signals').insert({...body,call_id:id,sender_id:req.user.id});dbError(error)
    return {success:true}
  })
  app.get('/calls/:id/signals', async req => {
    const {id}=idParams.parse(req.params);const {after}=z.object({after:z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0)}).parse(req.query)
    const call=await getCall(id,req.user.id)
    if(call.status!=='accepted'||Date.parse(call.expires_at)<=Date.now())return {success:true,data:[],status:call.status}
    const {data,error}=await db.from('call_signals').select('id,kind,payload,created_at').eq('call_id',id).neq('sender_id',req.user.id).gt('id',after).order('id').limit(100);dbError(error)
    return {success:true,data,status:call.status}
  })
}
export default richMessages
