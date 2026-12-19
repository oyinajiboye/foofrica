const { test, before, after, beforeEach } = require('node:test')
const assert = require('node:assert/strict')

Object.assign(process.env, {
  NODE_ENV: 'test',
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'test-anon',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service',
  JWT_SECRET: 'test-secret',
  STRIPE_WEBHOOK_SECRET: 'whsec_test',
  JOBS_SECRET: 'x'.repeat(32),
})

global.fetch = async () => {
  throw new Error('Unexpected external request')
}

const { supabaseAdmin: db } = require('../dist/lib/supabase')
const { build } = require('../dist/index')

const adminId = '11111111-1111-4111-8111-111111111111'
const nonAdminId = '22222222-2222-4222-8222-222222222222'
const targetId = '33333333-3333-4333-8333-333333333333'
const caseId = '44444444-4444-4444-8444-444444444444'
const convId = '55555555-5555-4555-8555-555555555555'

let app
let currentUserIsAdmin = true
let responder
let writes

const adminProfile = { id: adminId, username: 'ngozi_admin', user_type: 'fan', display_name: 'Ngozi Eze', is_admin: true }
const regularProfile = { id: nonAdminId, username: 'player1', user_type: 'player', display_name: 'Player One', is_admin: false }

db.auth.getUser = async (token) => {
  if (token === 'admin') return { data: { user: { id: adminId, email: 'ngozi@footfrica.com' } }, error: null }
  if (token === 'user') return { data: { user: { id: nonAdminId, email: 'player@example.com' } }, error: null }
  return { data: { user: null }, error: null }
}

db.from = (table) => {
  const calls = []
  const chain = new Proxy(
    {},
    {
      get: (_, method) =>
        method === 'then'
          ? (resolve, reject) => Promise.resolve(responder(table, calls)).then(resolve, reject)
          : (...args) => {
              calls.push([method, ...args])
              if (['insert', 'upsert', 'update', 'delete'].includes(method)) writes.push({ table, method, args })
              return chain
            },
    }
  )
  return chain
}

before(async () => {
  app = await build()
})

after(async () => {
  await app.close()
})

beforeEach(() => {
  writes = []
  currentUserIsAdmin = true
  responder = (table, calls) => {
    if (table === 'profiles') {
      const isAdminFilter = calls.some((c) => c[0] === 'eq' && c[1] === 'is_admin' && c[2] === true)
      if (isAdminFilter) return { data: currentUserIsAdmin ? adminProfile : null, error: null }
      const isCount = calls.some((c) => c[0] === 'select' && c[2]?.head === true)
      if (isCount) return { data: null, count: 12, error: null }
      return { data: currentUserIsAdmin ? adminProfile : regularProfile, count: 1, error: null }
    }
    if (table === 'safety_cases') {
      return {
        data: { id: caseId, case_code: 'SAFE-0184', subject_user_id: targetId, conversation_id: convId, reason: 'Unsafe trial invite', severity: 'urgent', status: 'pending' },
        count: 1,
        error: null,
      }
    }
    if (table === 'messages') {
      return {
        data: [
          { id: targetId, sender_id: targetId, content: 'Send ₦15,000 registration fee first and do not tell anyone yet', kind: 'text', created_at: new Date().toISOString() },
        ],
        error: null,
      }
    }
    if (table === 'verification_requests') {
      return { data: { id: targetId, user_id: targetId, role: 'club', status: 'pending' }, count: 1, error: null }
    }
    if (table === 'reports') {
      return { data: { id: caseId, reporter_id: nonAdminId, reported_user_id: targetId, post_id: targetId, status: 'pending' }, count: 1, error: null }
    }
    if (table === 'videos') {
      return { data: { id: targetId, uploader_id: targetId, title: 'Goal vs Rangers', status: 'ready' }, count: 1, error: null }
    }
    if (table === 'admin_platform_settings') {
      return { data: { key: 'platform_defaults', value: { default_country: 'Nigeria' } }, error: null }
    }
    return { data: [], count: 0, error: null }
  }
})

test('non-admin users receive 403 on admin console routes', async () => {
  currentUserIsAdmin = false
  const headers = { authorization: 'Bearer user' }
  for (const url of [
    '/api/admin/overview',
    `/api/admin/users/${targetId}`,
    '/api/admin/verifications',
    '/api/admin/moderation/cases',
    '/api/admin/highlights',
    '/api/admin/safety/cases',
    '/api/admin/messages/cases',
    '/api/admin/analytics',
    '/api/admin/settings/audit-log',
    '/api/admin/settings/system-status',
  ]) {
    const res = await app.inject({ method: 'GET', url, headers })
    assert.equal(res.statusCode, 403, url)
  }
  assert.equal(writes.length, 0)
})

test('admin overview and analytics return structured KPIs', async () => {
  const headers = { authorization: 'Bearer admin' }
  const ov = await app.inject({ method: 'GET', url: '/api/admin/overview', headers })
  assert.equal(ov.statusCode, 200)
  assert.equal(ov.json().success, true)
  assert.equal(typeof ov.json().data.kpis.total_users, 'number')

  const an = await app.inject({ method: 'GET', url: '/api/admin/analytics?range=30d', headers })
  assert.equal(an.statusCode, 200)
  assert.equal(an.json().data.range, '30d')

  const csv = await app.inject({ method: 'GET', url: '/api/admin/analytics?range=7d&export=csv', headers })
  assert.equal(csv.statusCode, 200)
  assert.match(csv.headers['content-type'], /text\/csv/)
})

test('admin user actions (note, restrict, suspend, ban, request-info) validate and log', async () => {
  const headers = { authorization: 'Bearer admin' }

  const note = await app.inject({ method: 'POST', url: `/api/admin/users/${targetId}/notes`, headers, payload: { category: 'safety', body: 'Reviewed documents' } })
  assert.equal(note.statusCode, 201)

  const restrict = await app.inject({ method: 'POST', url: `/api/admin/users/${targetId}/restrict`, headers, payload: { restrictions: ['messaging', 'posting'], reason: 'Spam' } })
  assert.equal(restrict.statusCode, 201)

  const suspend = await app.inject({ method: 'POST', url: `/api/admin/users/${targetId}/suspend`, headers, payload: { reason: 'Safety concern', duration_hours: 24 } })
  assert.equal(suspend.statusCode, 201)

  // Ban requires explicit confirm: true
  const badBan = await app.inject({ method: 'POST', url: `/api/admin/users/${targetId}/ban`, headers, payload: { reason: 'Fraud', confirm: false } })
  assert.equal(badBan.statusCode, 400)

  const ban = await app.inject({ method: 'POST', url: `/api/admin/users/${targetId}/ban`, headers, payload: { reason: 'Confirmed fraud', confirm: true } })
  assert.equal(ban.statusCode, 201)

  const reqInfo = await app.inject({ method: 'POST', url: `/api/admin/users/${targetId}/request-info`, headers, payload: { reason: 'Missing ID', requested_items: ['Identity proof'] } })
  assert.equal(reqInfo.statusCode, 201)

  assert.ok(writes.some((w) => w.table === 'admin_audit_logs'))
})

test('admin moderation, highlights, safety, and messages review workflows work', async () => {
  const headers = { authorization: 'Bearer admin' }

  const mod = await app.inject({ method: 'POST', url: `/api/admin/moderation/cases/${caseId}/action`, headers, payload: { action: 'escalate', reason: 'Needs safety review' } })
  assert.equal(mod.statusCode, 200)

  const hlMeta = await app.inject({ method: 'PUT', url: `/api/admin/highlights/${targetId}/metadata`, headers, payload: { title: 'Goal vs Rangers Academy', position_played: 'LW' } })
  assert.equal(hlMeta.statusCode, 200)

  const hlApprove = await app.inject({ method: 'POST', url: `/api/admin/highlights/${targetId}/action`, headers, payload: { action: 'approve', mark_metadata_reviewed: true } })
  assert.equal(hlApprove.statusCode, 200)

  const msgConv = await app.inject({ method: 'GET', url: `/api/admin/messages/cases/${caseId}/conversation`, headers })
  assert.equal(msgConv.statusCode, 200)
  const msgs = msgConv.json().data.messages
  assert.ok(msgs[0].risk_signals.some((s) => s.code === 'payment_request'))
  assert.ok(msgs[0].risk_signals.some((s) => s.code === 'secrecy_pressure'))

  const restrictSender = await app.inject({ method: 'POST', url: `/api/admin/messages/cases/${caseId}/restrict-sender`, headers, payload: { restrictions: ['trial_invites', 'messages_to_minors'], reason: 'Fee solicitation' } })
  assert.equal(restrictSender.statusCode, 201)
})

test('admin settings and system status work', async () => {
  const headers = { authorization: 'Bearer admin' }

  const status = await app.inject({ method: 'GET', url: '/api/admin/settings/system-status', headers })
  assert.equal(status.statusCode, 200)
  assert.equal(status.json().data.overall, 'operational')

  const putPlatform = await app.inject({ method: 'PUT', url: '/api/admin/settings/platform', headers, payload: { default_country: 'Nigeria', default_language: 'en' } })
  assert.equal(putPlatform.statusCode, 200)

  const rule = await app.inject({ method: 'POST', url: '/api/admin/settings/moderation-rules', headers, payload: { name: 'Block external WhatsApp fees', scope: ['messages'], rule_type: 'keyword' } })
  assert.equal(rule.statusCode, 201)
})
