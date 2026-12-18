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

const fanId = '11111111-1111-4111-8111-111111111111'
const commId = '66666666-6666-4666-8666-666666666666'
const postId = '77777777-7777-4777-8777-777777777777'

let app
let responder
let writes

const fanProfile = { id: fanId, username: 'ada_tactics', user_type: 'fan', display_name: 'Ada Okonkwo' }

db.auth.getUser = async (token) => {
  if (token === 'fan') return { data: { user: { id: fanId, email: 'ada@example.com' } }, error: null }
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

db.rpc = async () => ({ data: null, error: null })

before(async () => {
  app = await build()
})

after(async () => {
  await app.close()
})

beforeEach(() => {
  writes = []
  responder = (table, calls) => {
    const isSingle = calls.some((c) => c[0] === 'single' || c[0] === 'maybeSingle')
    if (table === 'profiles') return { data: fanProfile, error: null }
    if (table === 'communities') {
      const row = { id: commId, slug: 'nigerian-football', name: 'Nigerian Football', category: 'league', member_count: 10 }
      return { data: isSingle ? row : [row], count: 1, error: null }
    }
    if (table === 'community_members') return { data: isSingle ? null : [], error: null }
    if (table === 'posts') {
      const row = { id: postId, author_id: fanId, content: 'Tactical breakdown', post_type: 'text' }
      return { data: isSingle ? row : [row], count: 1, error: null }
    }
    if (table === 'match_threads') {
      const row = { id: commId, home_team: 'Nigeria', away_team: 'Ghana', competition: 'AFCON Qualifier', status: 'live', post_id: postId }
      return { data: isSingle ? row : [row], count: 1, error: null }
    }
    return { data: [], count: 0, error: null }
  }
})

test('communities CRUD, join/leave, and match threads work', async () => {
  const headers = { authorization: 'Bearer fan' }

  const list = await app.inject({ method: 'GET', url: '/api/communities', headers })
  assert.equal(list.statusCode, 200)

  const create = await app.inject({ method: 'POST', url: '/api/communities', headers, payload: { name: 'Tactical Nerds', category: 'tactics', description: 'Deep football breakdowns' } })
  assert.equal(create.statusCode, 201)

  const join = await app.inject({ method: 'POST', url: `/api/communities/${commId}/join`, headers })
  assert.equal(join.statusCode, 200)
  assert.equal(join.json().data.joined, true)

  const leave = await app.inject({ method: 'DELETE', url: `/api/communities/${commId}/join`, headers })
  assert.equal(leave.statusCode, 200)
  assert.equal(leave.json().data.joined, false)

  const thread = await app.inject({
    method: 'POST',
    url: '/api/match-threads',
    headers,
    payload: { home_team: 'Nigeria', away_team: 'Ghana', competition: 'AFCON Qualifier', kickoff_at: new Date().toISOString(), status: 'live' },
  })
  assert.equal(thread.statusCode, 201)

  const analysisPost = await app.inject({
    method: 'POST',
    url: '/api/posts',
    headers,
    payload: {
      post_type: 'text',
      content: '4-3-3 midfield press breakdown',
      community_id: commId,
      analysis_meta: { match_title: 'Nigeria vs Ghana', competition: 'AFCON Qualifier', analysis_type: 'tactical' },
    },
  })
  assert.equal(analysisPost.statusCode, 201)
})
