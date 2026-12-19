import type { FastifyPluginAsync } from 'fastify'
import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'
import { supabaseAdmin as db } from '../lib/supabase'
import { env } from '../config/env'
import { authRequest, verifiedSessionId, securityEvent } from '../services/account-security.service'
import { dbError, idParams, pageSchema, roleSchema, unavailable } from '../domain/mockup'

const accountFeatures: FastifyPluginAsync = async app => {
  app.addHook('preHandler', app.authenticate)
  app.get('/account', async req => {
    const user = await authRequest(req, '/user')
    return { success: true, data: { email: user.email, phone: user.phone, phone_confirmed_at: user.phone_confirmed_at, identities: (user.identities || []).map((i: any) => ({ id: i.identity_id, provider: i.provider, created_at: i.created_at, last_sign_in_at: i.last_sign_in_at })), factors: (user.factors || []).map((f: any) => ({ id: f.id, type: f.factor_type, status: f.status, friendly_name: f.friendly_name })) } }
  })
  app.put('/account/phone', { config: { rateLimit: { max: 5, timeWindow: '15 minutes' } } }, async req => {
    const { phone } = z.object({ phone: z.string().regex(/^\+[1-9]\d{7,14}$/, 'Use international format, for example +2348012345678') }).strict().parse(req.body)
    await authRequest(req, '/user', 'PUT', { phone })
    await securityEvent(req.user.id, 'phone_change_requested')
    return { success: true, data: { confirmation_required: true } }
  })
  app.post('/account/phone/verify', { config: { rateLimit: { max: 8, timeWindow: '15 minutes' } } }, async req => {
    const body = z.object({ phone: z.string().regex(/^\+[1-9]\d{7,14}$/), token: z.string().regex(/^\d{6,10}$/) }).strict().parse(req.body)
    const data = await authRequest(req, '/verify', 'POST', { ...body, type: 'phone_change' })
    if(data.user?.id!==req.user.id)unavailable('Phone confirmation does not belong to this account',403)
    await securityEvent(req.user.id, 'phone_changed')
    return { success: true, data }
  })
  app.post('/account/identities/:provider', async req => {
    const { provider } = z.object({ provider: z.enum(['google','apple']) }).parse(req.params)
    const verifier = randomBytes(48).toString('base64url')
    const query = new URLSearchParams({ provider, skip_http_redirect:'true', redirect_to: `${env.FRONTEND_URL}/auth/callback`, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 's256' })
    const data = await authRequest(req, `/user/identities/authorize?${query}`)
    return { success: true, data: { url: data.url, verifier } }
  })
  app.delete('/account/identities/:id', async req => {
    const { id } = idParams.parse(req.params)
    await authRequest(req, `/user/identities/${id}`, 'DELETE')
    await securityEvent(req.user.id, 'identity_unlinked')
    return { success: true }
  })
  app.get('/layers', async req => {
    const { data, error } = await db.from('profile_layers').select('role,is_verified,created_at').eq('user_id',req.user.id).order('created_at')
    dbError(error)
    return { success: true, data: { active_role: req.user.user_type, layers: data || [] } }
  })
  app.post('/layers', async req => {
    const { role } = z.object({ role: roleSchema }).strict().parse(req.body)
    const { data, error } = await db.rpc('manage_profile_layer', { actor: req.user.id, selected_role: role, operation: 'add' })
    dbError(error); return { success: true, data }
  })
  app.put('/layers/:role/active', async req => {
    const { role } = z.object({ role: roleSchema }).parse(req.params)
    const { data, error } = await db.rpc('manage_profile_layer', { actor: req.user.id, selected_role: role, operation: 'activate' })
    dbError(error); return { success: true, data }
  })
  app.delete('/layers/:role', async req => {
    const { role } = z.object({ role: roleSchema }).parse(req.params)
    const { data, error } = await db.rpc('manage_profile_layer', { actor: req.user.id, selected_role: role, operation: 'remove' })
    dbError(error); return { success: true, data }
  })
  app.get('/security/sessions', async req => {
    const current = verifiedSessionId(req.headers.authorization!.slice(7))
    const { data, error } = await db.from('account_sessions').select('id,device,created_at,last_seen_at').eq('user_id',req.user.id).is('revoked_at',null).order('last_seen_at',{ascending:false}).limit(100)
    dbError(error); return { success: true, data: (data || []).map(s => ({ ...s, current: s.id === current })) }
  })
  app.delete('/security/sessions/:id', async req => {
    const { id } = idParams.parse(req.params)
    const { data, error } = await db.from('account_sessions').update({ revoked_at: new Date().toISOString() }).eq('id',id).eq('user_id',req.user.id).select('id').maybeSingle()
    dbError(error); if (!data) unavailable('Session unavailable',404)
    await securityEvent(req.user.id,'session_revoked')
    return { success: true }
  })
  app.delete('/security/sessions', async req => {
    const current = verifiedSessionId(req.headers.authorization!.slice(7))
    if (!current) unavailable('Sign in again',401)
    const { error } = await db.from('account_sessions').update({ revoked_at: new Date().toISOString() }).eq('user_id',req.user.id).neq('id',current)
    dbError(error)
    await authRequest(req, '/logout?scope=others', 'POST')
    return { success: true }
  })
  app.get('/security/events', async req => {
    const { page, limit } = pageSchema.parse(req.query)
    const { data, error } = await db.from('security_events').select('id,event,device,created_at').eq('user_id',req.user.id).order('created_at',{ascending:false}).range((page-1)*limit,page*limit-1)
    dbError(error); return { success: true, data }
  })
  app.post('/security/mfa', async req => {
    const { friendly_name } = z.object({ friendly_name: z.string().trim().min(1).max(60).default('Footfrica authenticator') }).strict().parse(req.body ?? {})
    const data = await authRequest(req, '/factors', 'POST', { factor_type: 'totp', friendly_name, issuer: 'Footfrica' })
    return { success: true, data }
  })
  app.post('/security/mfa/:id/challenge', { config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } }, async req => {
    const { id } = idParams.parse(req.params)
    return { success: true, data: await authRequest(req, `/factors/${id}/challenge`, 'POST', {}) }
  })
  app.post('/security/mfa/:id/verify', { config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } }, async req => {
    const { id } = idParams.parse(req.params)
    const body = z.object({ challenge_id: z.string().uuid(), code: z.string().regex(/^\d{6}$/) }).strict().parse(req.body)
    const data = await authRequest(req, `/factors/${id}/verify`, 'POST', body)
    await securityEvent(req.user.id,'mfa_verified')
    return { success: true, data }
  })
  app.delete('/security/mfa/:id', async req => {
    const { id } = idParams.parse(req.params)
    await authRequest(req, `/factors/${id}`, 'DELETE')
    await securityEvent(req.user.id,'mfa_removed')
    return { success: true }
  })
}
export default accountFeatures
