import type { FastifyRequest } from 'fastify'
import { env } from '../config/env'
import { supabaseAdmin as db } from '../lib/supabase'
import { dbError, unavailable } from '../domain/mockup'

// Only call after Supabase has verified this JWT. Never use decoded claims to grant roles.
export function verifiedSessionId(token: string): string | null {
  try { const id = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).session_id; return typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null } catch { return null }
}
export async function checkSession(token: string, userId: string, device: string) {
  const id = verifiedSessionId(token)
  // Legacy tokens without session IDs cannot be individually revoked; production rejects them.
  if (!id) { if (env.NODE_ENV !== 'test') unavailable('Sign in again to establish a device session', 401); return }
  const { data, error } = await db.rpc('touch_account_session', { session: id, actor: userId, device_name: device.slice(0,250) })
  dbError(error)
  if (data === false) unavailable('This session has been signed out. Please sign in again.', 401)
}
export async function authRequest(req: FastifyRequest, path: string, method = 'GET', body?: unknown) {
  const response = await fetch(`${env.SUPABASE_URL}/auth/v1${path}`, { method, redirect: 'error', headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: req.headers.authorization!, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000) })
  const result = await response.json().catch(() => ({})) as any
  if (!response.ok) unavailable(result.msg || result.message || result.error_description || 'Authentication operation failed', response.status >= 500 ? 503 : 400)
  return result
}
export async function securityEvent(userId: string, event: string, device?: string) {
  const { error } = await db.from('security_events').insert({ user_id: userId, event, device: device?.slice(0,250) })
  dbError(error)
  const {createNotification}=await import('./notification.service')
  await createNotification({recipientId:userId,actorId:userId,type:'account_change',metadata:{event},eventKey:undefined})
}

export function enforceMfa(token: string, user: { factors?: Array<{status:string}>; banned_until?: string }, req: FastifyRequest) {
  if(user.banned_until && Date.parse(user.banned_until)>Date.now())unavailable('Account is deactivated',401)
  if(!user.factors?.some(f=>f.status==='verified'))return
  let aal:unknown
  try{aal=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString()).aal}catch{}
  if(aal==='aal2')return
  const path=req.routeOptions.url
  const challenge=req.method==='POST' && ['/api/settings/security/mfa/:id/challenge','/api/settings/security/mfa/:id/verify'].includes(path || '')
  const factors=req.method==='GET' && path==='/api/settings/account'
  const logout=req.method==='POST' && path==='/api/auth/logout'
  if(!challenge && !factors && !logout)unavailable('MFA verification required. Complete an authenticator challenge before continuing.',403)
}
