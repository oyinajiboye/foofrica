import { z } from 'zod'
import type { FastifyPluginAsync } from 'fastify'
import { supabaseAdmin } from '../lib/supabase'

const uuidSchema = z.string().uuid()

const createCommunitySchema = z.object({
  name: z.string().trim().min(3).max(80),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,60}$/).optional(),
  description: z.string().trim().max(500).default(''),
  category: z.enum(['league', 'club', 'tactics', 'region', 'general']).default('general'),
})

const createMatchThreadSchema = z.object({
  home_team: z.string().trim().min(2).max(80),
  away_team: z.string().trim().min(2).max(80),
  competition: z.string().trim().min(2).max(100),
  kickoff_at: z.string().datetime({ offset: true }),
  status: z.enum(['upcoming', 'live', 'finished']).default('live'),
  content: z.string().trim().max(1500).optional(),
})

export const communityRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/', { preHandler: [fastify.optionalAuth] }, async (request, reply) => {
    const q = z.object({
      category: z.enum(['league', 'club', 'tactics', 'region', 'general', 'all']).default('all'),
      q: z.string().max(80).optional(),
      joined: z.enum(['true', 'false']).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
    }).parse(request.query)

    let joinedIds: string[] = []
    if (request.user?.id) {
      const { data: memberships } = await supabaseAdmin.from('community_members').select('community_id').eq('user_id', request.user.id)
      joinedIds = (memberships ?? []).map((m: any) => m.community_id)
    }

    let query = supabaseAdmin
      .from('communities')
      .select('*, creator:profiles!communities_creator_id_fkey(id, username, display_name, is_verified)', { count: 'exact' })
      .order('member_count', { ascending: false })
      .range((q.page - 1) * q.limit, q.page * q.limit - 1)

    if (q.category !== 'all') query = query.eq('category', q.category)
    if (q.q) query = query.ilike('name', `%${q.q}%`)
    if (q.joined === 'true') {
      if (!joinedIds.length) return reply.send({ success: true, data: { data: [], total: 0, page: q.page, limit: q.limit, hasMore: false } })
      query = query.in('id', joinedIds)
    }

    const { data, error, count } = await query
    if (error) return reply.status(500).send({ message: error.message })

    const enriched = (data ?? []).map((c: any) => ({ ...c, is_joined: joinedIds.includes(c.id) }))
    return reply.send({ success: true, data: { data: enriched, total: count ?? 0, page: q.page, limit: q.limit, hasMore: q.page * q.limit < (count ?? 0) } })
  })

  fastify.post('/', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const body = createCommunitySchema.parse(request.body)
    const slug = body.slug || body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) + '-' + Math.random().toString(36).slice(2, 6)

    const { data: community, error } = await supabaseAdmin
      .from('communities')
      .insert({ slug, name: body.name, description: body.description, category: body.category, creator_id: request.user.id, member_count: 1 })
      .select()
      .single()
    if (error) return reply.status(error.code === '23505' ? 409 : 500).send({ message: error.message })

    await supabaseAdmin.from('community_members').insert({ community_id: community.id, user_id: request.user.id, role: 'admin' })
    return reply.code(201).send({ success: true, data: { ...community, is_joined: true } })
  })

  fastify.get('/:id', { preHandler: [fastify.optionalAuth] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const { data: community, error } = await supabaseAdmin
      .from('communities')
      .select('*, creator:profiles!communities_creator_id_fkey(id, username, display_name, is_verified)')
      .eq('id', id)
      .maybeSingle()
    if (error) return reply.status(500).send({ message: error.message })
    if (!community) return reply.status(404).send({ message: 'Community not found' })

    let isJoined = false
    if (request.user?.id) {
      const { data: member } = await supabaseAdmin.from('community_members').select('role').eq('community_id', id).eq('user_id', request.user.id).maybeSingle()
      isJoined = !!member
    }

    return reply.send({ success: true, data: { ...community, is_joined: isJoined } })
  })

  fastify.post('/:id/join', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const { data: community } = await supabaseAdmin.from('communities').select('id, member_count').eq('id', id).maybeSingle()
    if (!community) return reply.status(404).send({ message: 'Community not found' })

    const { error } = await supabaseAdmin.from('community_members').upsert({ community_id: id, user_id: request.user.id, role: 'member' }, { onConflict: 'community_id,user_id', ignoreDuplicates: true })
    if (error) return reply.status(500).send({ message: error.message })

    await supabaseAdmin.from('communities').update({ member_count: (community.member_count ?? 0) + 1 }).eq('id', id)
    return reply.send({ success: true, data: { joined: true } })
  })

  fastify.delete('/:id/join', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const { data: community } = await supabaseAdmin.from('communities').select('id, member_count').eq('id', id).maybeSingle()
    if (!community) return reply.status(404).send({ message: 'Community not found' })

    await supabaseAdmin.from('community_members').delete().eq('community_id', id).eq('user_id', request.user.id)
    await supabaseAdmin.from('communities').update({ member_count: Math.max(0, (community.member_count ?? 1) - 1) }).eq('id', id)
    return reply.send({ success: true, data: { joined: false } })
  })

  fastify.get('/:id/posts', { preHandler: [fastify.optionalAuth] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const { page, limit } = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)

    const { data, error, count } = await supabaseAdmin
      .from('posts')
      .select('*, author:profiles!posts_author_id_fkey(id, username, display_name, avatar_url, is_verified, user_type)', { count: 'exact' })
      .eq('community_id', id)
      .order('created_at', { ascending: false })
      .range((page - 1) * limit, page * limit - 1)
    if (error) return reply.status(500).send({ message: error.message })
    return reply.send({ success: true, data: { data: data ?? [], total: count ?? 0, page, limit, hasMore: page * limit < (count ?? 0) } })
  })
}

export const matchThreadRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/', { preHandler: [fastify.optionalAuth] }, async (request, reply) => {
    const q = z.object({
      status: z.enum(['all', 'upcoming', 'live', 'finished']).default('all'),
      competition: z.string().max(100).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
    }).parse(request.query)

    let query = supabaseAdmin
      .from('match_threads')
      .select('*, post:posts(id, content, likes_count, comments_count, reposts_count, created_at), creator:profiles!match_threads_creator_id_fkey(id, username, display_name, is_verified, user_type)', { count: 'exact' })
      .order('kickoff_at', { ascending: false })
      .range((q.page - 1) * q.limit, q.page * q.limit - 1)

    if (q.status !== 'all') query = query.eq('status', q.status)
    if (q.competition) query = query.ilike('competition', `%${q.competition}%`)

    const { data, error, count } = await query
    if (error) return reply.status(500).send({ message: error.message })
    return reply.send({ success: true, data: { data: data ?? [], total: count ?? 0, page: q.page, limit: q.limit, hasMore: q.page * q.limit < (count ?? 0) } })
  })

  fastify.post('/', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const body = createMatchThreadSchema.parse(request.body)
    const content = body.content || `Match Thread: ${body.home_team} vs ${body.away_team} (${body.competition})`

    const { data: post, error: postErr } = await supabaseAdmin
      .from('posts')
      .insert({
        author_id: request.user.id,
        content,
        post_type: 'text',
        tags: ['match-day', 'match thread'],
        hashtags: ['MatchDay'],
        visibility: 'public',
      })
      .select()
      .single()
    if (postErr) return reply.status(500).send({ message: postErr.message })

    const { data: thread, error } = await supabaseAdmin
      .from('match_threads')
      .insert({
        home_team: body.home_team,
        away_team: body.away_team,
        competition: body.competition,
        kickoff_at: body.kickoff_at,
        status: body.status,
        post_id: post.id,
        creator_id: request.user.id,
      })
      .select()
      .single()
    if (error) return reply.status(500).send({ message: error.message })

    return reply.code(201).send({ success: true, data: { ...thread, post } })
  })

  fastify.get('/:id', { preHandler: [fastify.optionalAuth] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const { data, error } = await supabaseAdmin
      .from('match_threads')
      .select('*, post:posts(id, content, likes_count, comments_count, reposts_count, created_at), creator:profiles!match_threads_creator_id_fkey(id, username, display_name, is_verified, user_type)')
      .eq('id', id)
      .maybeSingle()
    if (error) return reply.status(500).send({ message: error.message })
    if (!data) return reply.status(404).send({ message: 'Match thread not found' })
    return reply.send({ success: true, data })
  })
}
