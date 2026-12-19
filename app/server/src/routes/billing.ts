import type { FastifyPluginAsync } from 'fastify'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { env } from '../config/env'
import { supabaseAdmin as db } from '../lib/supabase'
import { dbError, unavailable } from '../domain/mockup'
const plans = {player_pro:env.STRIPE_PRICE_PLAYER_PRO,scout_pro:env.STRIPE_PRICE_SCOUT_PRO,club_pro:env.STRIPE_PRICE_CLUB_PRO,fan_plus:env.STRIPE_PRICE_FAN_PLUS}
const planSchema=z.enum(['player_pro','scout_pro','club_pro','fan_plus'])
async function stripe(path:string,method='GET',body?:Record<string,string>,key?:string) {
 if(!env.STRIPE_SECRET_KEY)unavailable('Billing is not configured',503)
 const response=await fetch(`https://api.stripe.com/v1${path}`,{method,headers:{Authorization:`Bearer ${env.STRIPE_SECRET_KEY}`,'Content-Type':'application/x-www-form-urlencoded',...(key?{'Idempotency-Key':key}:{})},body:body?new URLSearchParams(body):undefined,signal:AbortSignal.timeout(15000)})
 const data=await response.json() as any
 if(!response.ok)unavailable('Billing provider could not complete this request',502)
 return data
}
export function verifyStripeSignature(raw:Buffer,header:string,secret:string,now=Date.now()) {
 const parts=header.split(',').map(v=>v.trim().split('='));const timestamp=parts.find(v=>v[0]==='t')?.[1]
 if(!timestamp||!/^\d+$/.test(timestamp)||Math.abs(now/1000-Number(timestamp))>300)return false
 const expected=createHmac('sha256',secret).update(`${timestamp}.`).update(raw).digest()
 return parts.filter(v=>v[0]==='v1'&&/^[a-f0-9]{64}$/i.test(v[1]||'')).some(v=>timingSafeEqual(expected,Buffer.from(v[1],'hex')))
}
const billing:FastifyPluginAsync=async app=>{
 app.get('/plans',{preHandler:[app.authenticate]},async()=>{
  const data=[]
  for(const [id,price] of Object.entries(plans)){
   if(!price){data.push({id,available:false});continue}
   const p=await stripe(`/prices/${encodeURIComponent(price)}`)
   data.push({id,available:!!p.active&&!!p.recurring,currency:p.currency,unit_amount:p.unit_amount,interval:p.recurring?.interval,interval_count:p.recurring?.interval_count})
  }
  return {success:true,data:{current_default:'free',plans:data,configured:!!env.STRIPE_SECRET_KEY}}
 })
 app.get('/',{preHandler:[app.authenticate]},async req=>{
  const {data,error}=await db.from('billing_subscriptions').select('id,plan,status,current_period_end,cancel_at_period_end').eq('user_id',req.user.id).order('updated_at',{ascending:false}).limit(20);dbError(error)
  return {success:true,data:{subscriptions:data||[],plan:(data||[]).find(s=>['active','trialing'].includes(s.status))?.plan||'free'}}
 })
 app.post('/checkout',{preHandler:[app.authenticate],config:{rateLimit:{max:5,timeWindow:'1 minute'}}},async req=>{
  const {plan}=z.object({plan:planSchema,request_id:z.string().uuid()}).strict().parse(req.body)
  const price=plans[plan];if(!price)unavailable('This plan is not configured',503)
  const {data:active,error:ae}=await db.from('billing_subscriptions').select('id').eq('user_id',req.user.id).in('status',['active','trialing','past_due','unpaid','incomplete']).limit(1);dbError(ae)
  if(active?.length)unavailable('Manage your existing subscription in the billing portal',409)
  const {data:checkout,error:ce}=await db.rpc('claim_billing_checkout',{actor:req.user.id,plan_name:plan});dbError(ce)
  if(checkout?.url)return {success:true,data:{url:checkout.url,id:checkout.session_id}}
  let {data:account,error}=await db.from('billing_accounts').select('customer_id').eq('user_id',req.user.id).maybeSingle();dbError(error)
  if(!account){
   const customer=await stripe('/customers','POST',{'metadata[user_id]':req.user.id,...(req.user.email?{email:req.user.email}:{})},`customer:${req.user.id}`)
   const saved=await db.from('billing_accounts').upsert({user_id:req.user.id,customer_id:customer.id},{onConflict:'user_id',ignoreDuplicates:true});dbError(saved.error)
   const loaded=await db.from('billing_accounts').select('customer_id').eq('user_id',req.user.id).single();dbError(loaded.error);account=loaded.data
  }
  const data=await stripe('/checkout/sessions','POST',{expires_at:String(Math.floor(Date.parse(checkout.expires_at)/1000)),mode:'subscription',customer:account!.customer_id,'line_items[0][price]':price!,'line_items[0][quantity]':'1',client_reference_id:req.user.id,'subscription_data[metadata][user_id]':req.user.id,'subscription_data[metadata][plan]':plan,success_url:`${env.FRONTEND_URL}/settings?section=billing&checkout=success`,cancel_url:`${env.FRONTEND_URL}/settings?section=billing&checkout=cancelled`},`checkout:${req.user.id}:${checkout.request_key}`)
  const saved=await db.from('billing_checkouts').update({session_id:data.id,url:data.url,expires_at:new Date(data.expires_at*1000).toISOString()}).eq('user_id',req.user.id).eq('request_key',checkout.request_key);dbError(saved.error)
  return {success:true,data:{url:data.url,id:data.id}}
 })
 app.delete('/checkout',{preHandler:[app.authenticate]},async req=>{
  const {data,error}=await db.from('billing_checkouts').select('session_id,request_key').eq('user_id',req.user.id).maybeSingle();dbError(error)
  if(data&&!data.session_id)unavailable('Checkout is still being prepared; retry checkout before cancelling',409)
  if(data?.session_id){const session=await stripe(`/checkout/sessions/${encodeURIComponent(data.session_id)}`);if(session.status==='complete')unavailable('Checkout completed. Manage the subscription in the billing portal',409);if(session.status==='open')await stripe(`/checkout/sessions/${encodeURIComponent(data.session_id)}/expire`,'POST',{})}
  if(data){const result=await db.from('billing_checkouts').delete().eq('user_id',req.user.id).eq('request_key',data.request_key);dbError(result.error)}
  return {success:true}
 })
 app.post('/portal',{preHandler:[app.authenticate]},async req=>{
  const {data,error}=await db.from('billing_accounts').select('customer_id').eq('user_id',req.user.id).maybeSingle();dbError(error)
  if(!data)unavailable('No billing account exists',404)
  const session=await stripe('/billing_portal/sessions','POST',{customer:data.customer_id,return_url:`${env.FRONTEND_URL}/settings?section=billing`})
  return {success:true,data:{url:session.url}}
 })
 // Encapsulated parser preserves the exact bytes required for signature verification.
 await app.register(async hooks=>{
  hooks.removeContentTypeParser('application/json')
  hooks.addContentTypeParser('application/json',{parseAs:'buffer',bodyLimit:1024*1024},(_req,body,done)=>done(null,body))
  hooks.post('/webhook',async(req,reply)=>{
   if(!env.STRIPE_WEBHOOK_SECRET)unavailable('Billing webhook is not configured',503)
   const raw=req.body as Buffer;const signature=req.headers['stripe-signature']
   if(!Buffer.isBuffer(raw)||typeof signature!=='string'||!verifyStripeSignature(raw,signature,env.STRIPE_WEBHOOK_SECRET!))return reply.code(400).send({message:'Invalid webhook signature'})
   const event=z.object({id:z.string().max(200),type:z.string(),created:z.number().int(),data:z.object({object:z.object({id:z.string()}).passthrough()})}).parse(JSON.parse(raw.toString('utf8')))
   if(!['customer.subscription.created','customer.subscription.updated','customer.subscription.deleted'].includes(event.type))return {received:true}
   const {data:seen,error}=await db.from('billing_events').select('id').eq('id',event.id).maybeSingle();dbError(error);if(seen)return {received:true}
   // Retrieve current provider state so delayed events cannot restore an old subscription.
   const subscription=await stripe(`/subscriptions/${encodeURIComponent(event.data.object.id)}`)
   const customer=typeof subscription.customer==='string'?subscription.customer:subscription.customer.id
   const {data:account,error:ae}=await db.from('billing_accounts').select('user_id').eq('customer_id',customer).maybeSingle();dbError(ae)
   if(!account)unavailable('Billing customer is not linked',409)
   const item=subscription.items?.data?.[0]
   const plan=Object.entries(plans).find(([,price])=>price&&price===item?.price?.id)?.[0]
   if(!plan)unavailable('Subscription price is not configured',409)
   const period=subscription.current_period_end || item?.current_period_end
   const result=await db.rpc('apply_billing_subscription',{event_id:event.id,subscription_id:subscription.id,owner_id:account.user_id,plan_name:plan,state:subscription.status,period_end:period?new Date(period*1000).toISOString():null,cancel_pending:!!subscription.cancel_at_period_end,event_created:event.created});dbError(result.error)
   return {received:true}
  })
 })
}
export default billing
