import { z } from 'zod'
import type { FastifyPluginAsync } from 'fastify'
import { supabaseAdmin } from '../../lib/supabase'
import { createNotification } from '../../services/notification.service'
import { syncPlayerToAlgolia } from '../../services/search.service'
import { detectMessageRiskSignals, logAdminAction, toCsv } from '../../services/admin-audit.service'

const uuidSchema = z.string().uuid()
const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})

export function registerAdminOpsRoutes(
  fastify: Parameters<FastifyPluginAsync>[0],
  requireAdmin: (request: any, reply: any) => Promise<void>
) {
  // ── 1. Overview ─────────────────────────────────────────────────────────────
  fastify.get('/overview', { preHandler: [requireAdmin] }, async (_request, reply) => {
    const todayStart = new Date()
    todayStart.setUTCHours(0, 0, 0, 0)
    const todayIso = todayStart.toISOString()

    const [
      { count: totalUsers },
      { count: newUsersToday },
      { count: playerProfiles },
      { count: clubsAcademies },
      { count: pendingVerifications },
      { count: reportedContent },
      { count: videosToday },
      { count: activeReports },
      { data: queueRows },
      { data: urgentReports },
      { count: pendingHighlights },
    ] = await Promise.all([
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }),
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).gte('created_at', todayIso),
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('user_type', 'player'),
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('user_type', 'club'),
      supabaseAdmin.from('verification_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabaseAdmin.from('reports').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabaseAdmin.from('videos').select('id', { count: 'exact', head: true }).gte('created_at', todayIso),
      supabaseAdmin.from('safety_cases').select('id', { count: 'exact', head: true }).in('status', ['pending', 'in_review', 'escalated']),
      supabaseAdmin
        .from('verification_requests')
        .select('id, user_id, role, status, evidence_url, notes, created_at, user:profiles!verification_requests_user_id_fkey(id, username, display_name, user_type, location, avatar_url)')
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(8),
      supabaseAdmin
        .from('reports')
        .select('id, reason, status, created_at, reporter:profiles!reports_reporter_id_fkey(id, username, display_name), reported_user:profiles!reports_reported_user_id_fkey(id, username, display_name)')
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(5),
      supabaseAdmin.from('highlight_reviews').select('video_id', { count: 'exact', head: true }).in('status', ['pending', 'flagged']),
    ])

    return reply.send({
      success: true,
      data: {
        kpis: {
          total_users: totalUsers ?? 0,
          new_users_today: newUsersToday ?? 0,
          player_profiles: playerProfiles ?? 0,
          clubs_academies: clubsAcademies ?? 0,
          pending_verifications: pendingVerifications ?? 0,
          reported_content: reportedContent ?? 0,
          videos_today: videosToday ?? 0,
          active_reports: activeReports ?? 0,
          pending_highlights: pendingHighlights ?? 0,
        },
        verification_queue: queueRows ?? [],
        recent_reports: urgentReports ?? [],
      },
    })
  })

  // ── 2. Users Detail, Notes, Restrictions, Suspensions, Bans & Info Requests ─
  fastify.get('/users/:id', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const { data: profile, error } = await supabaseAdmin.from('profiles').select('*').eq('id', id).maybeSingle()
    if (error) return reply.status(500).send({ message: error.message })
    if (!profile) return reply.status(404).send({ message: 'User not found' })

    const [
      { data: player },
      { data: club },
      { data: scout },
      { data: coach },
      { data: fan },
      { data: layers },
      { data: notes },
      { data: restrictions },
      { data: suspensions },
      { data: infoRequests },
      { count: reportsCount },
    ] = await Promise.all([
      supabaseAdmin.from('player_profiles').select('*').eq('profile_id', id).maybeSingle(),
      supabaseAdmin.from('club_profiles').select('*').eq('profile_id', id).maybeSingle(),
      supabaseAdmin.from('scout_profiles').select('*').eq('profile_id', id).maybeSingle(),
      supabaseAdmin.from('coach_profiles').select('*').eq('profile_id', id).maybeSingle(),
      supabaseAdmin.from('fan_profiles').select('*').eq('profile_id', id).maybeSingle(),
      supabaseAdmin.from('profile_layers').select('role, is_verified, created_at').eq('user_id', id),
      supabaseAdmin.from('admin_notes').select('id, category, body, created_at, author:profiles!admin_notes_author_id_fkey(id, display_name, username)').eq('target_type', 'user').eq('target_id', id).order('created_at', { ascending: false }).limit(30),
      supabaseAdmin.from('user_restrictions').select('*').eq('user_id', id).eq('active', true).order('created_at', { ascending: false }),
      supabaseAdmin.from('user_suspensions').select('*').eq('user_id', id).order('created_at', { ascending: false }).limit(10),
      supabaseAdmin.from('info_requests').select('*').eq('user_id', id).order('created_at', { ascending: false }).limit(10),
      supabaseAdmin.from('reports').select('id', { count: 'exact', head: true }).eq('reported_user_id', id),
    ])

    return reply.send({
      success: true,
      data: {
        profile,
        role_profiles: { player, club, scout, coach, fan },
        layers: layers ?? [],
        notes: notes ?? [],
        restrictions: restrictions ?? [],
        suspensions: suspensions ?? [],
        info_requests: infoRequests ?? [],
        reports_received: reportsCount ?? 0,
      },
    })
  })

  fastify.get('/users/:id/notes', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const { data, error } = await supabaseAdmin
      .from('admin_notes')
      .select('id, category, body, created_at, author:profiles!admin_notes_author_id_fkey(id, display_name, username)')
      .eq('target_type', 'user')
      .eq('target_id', id)
      .order('created_at', { ascending: false })
    if (error) return reply.status(500).send({ message: error.message })
    return reply.send({ success: true, data: data ?? [] })
  })

  fastify.post('/users/:id/notes', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const body = z.object({
      category: z.enum(['general', 'safety', 'verification', 'moderation', 'billing']).default('general'),
      body: z.string().trim().min(1).max(4000),
    }).parse(request.body)

    const { data, error } = await supabaseAdmin
      .from('admin_notes')
      .insert({ target_type: 'user', target_id: id, author_id: request.user.id, category: body.category, body: body.body })
      .select()
      .single()
    if (error) return reply.status(500).send({ message: error.message })

    await logAdminAction({ actorId: request.user.id, area: 'users', action: 'add_note', targetType: 'user', targetId: id, metadata: { category: body.category } })
    return reply.code(201).send({ success: true, data })
  })

  fastify.post('/users/:id/restrict', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const body = z.object({
      restrictions: z.array(z.enum([
        'messaging', 'posting', 'comments', 'highlights_upload',
        'opportunity_posting', 'profile_discovery', 'messages_to_players',
        'messages_to_minors', 'trial_invites', 'external_links',
        'force_requests', 'require_verification',
      ])).min(1),
      reason: z.string().trim().min(1).max(1000),
      duration_hours: z.number().int().min(1).max(8760).optional(),
    }).parse(request.body)

    const expiresAt = body.duration_hours ? new Date(Date.now() + body.duration_hours * 3600000).toISOString() : null
    const rows = body.restrictions.map((r) => ({
      user_id: id,
      restriction_type: r,
      reason: body.reason,
      expires_at: expiresAt,
      active: true,
      created_by: request.user.id,
    }))

    const { data, error } = await supabaseAdmin.from('user_restrictions').insert(rows).select()
    if (error) return reply.status(500).send({ message: error.message })

    await logAdminAction({ actorId: request.user.id, area: 'users', action: 'restrict_account', targetType: 'user', targetId: id, metadata: { restrictions: body.restrictions, reason: body.reason } })
    return reply.code(201).send({ success: true, data: data ?? [] })
  })

  fastify.delete('/users/:id/restrict/:restrictionId', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id, restrictionId } = z.object({ id: uuidSchema, restrictionId: uuidSchema }).parse(request.params)
    const { error } = await supabaseAdmin.from('user_restrictions').update({ active: false }).eq('id', restrictionId).eq('user_id', id)
    if (error) return reply.status(500).send({ message: error.message })
    await logAdminAction({ actorId: request.user.id, area: 'users', action: 'remove_restriction', targetType: 'user', targetId: id, metadata: { restrictionId } })
    return reply.send({ success: true })
  })

  fastify.post('/users/:id/suspend', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const body = z.object({
      reason: z.string().trim().min(1).max(2000),
      duration_hours: z.number().int().min(1).max(8760).default(24),
    }).parse(request.body)

    const expiresAt = new Date(Date.now() + body.duration_hours * 3600000).toISOString()
    const { data, error } = await supabaseAdmin
      .from('user_suspensions')
      .insert({ user_id: id, kind: 'suspension', reason: body.reason, duration_hours: body.duration_hours, expires_at: expiresAt, active: true, created_by: request.user.id })
      .select()
      .single()
    if (error) return reply.status(500).send({ message: error.message })

    await logAdminAction({ actorId: request.user.id, area: 'users', action: 'suspend_account', targetType: 'user', targetId: id, metadata: { duration_hours: body.duration_hours, reason: body.reason } })
    return reply.code(201).send({ success: true, data })
  })

  fastify.post('/users/:id/unsuspend', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const { error } = await supabaseAdmin
      .from('user_suspensions')
      .update({ active: false, lifted_at: new Date().toISOString(), lifted_by: request.user.id })
      .eq('user_id', id)
      .eq('active', true)
    if (error) return reply.status(500).send({ message: error.message })
    await logAdminAction({ actorId: request.user.id, area: 'users', action: 'unsuspend_account', targetType: 'user', targetId: id })
    return reply.send({ success: true })
  })

  fastify.post('/users/:id/ban', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const body = z.object({
      reason: z.string().trim().min(3).max(2000),
      confirm: z.literal(true),
    }).parse(request.body)

    const { data, error } = await supabaseAdmin
      .from('user_suspensions')
      .insert({ user_id: id, kind: 'ban', reason: body.reason, active: true, created_by: request.user.id })
      .select()
      .single()
    if (error) return reply.status(500).send({ message: error.message })

    await logAdminAction({ actorId: request.user.id, area: 'users', action: 'ban_account', targetType: 'user', targetId: id, metadata: { reason: body.reason } })
    return reply.code(201).send({ success: true, data })
  })

  fastify.post('/users/:id/request-info', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const body = z.object({
      reason: z.string().trim().min(1).max(1000),
      requested_items: z.array(z.string().trim().min(1).max(100)).min(1),
      message: z.string().trim().max(2000).default(''),
    }).parse(request.body)

    const { data, error } = await supabaseAdmin
      .from('info_requests')
      .insert({ target_type: 'user', target_id: id, user_id: id, reason: body.reason, requested_items: body.requested_items, message: body.message, created_by: request.user.id })
      .select()
      .single()
    if (error) return reply.status(500).send({ message: error.message })

    createNotification({ recipientId: id, actorId: request.user.id, type: 'verification', entityType: 'profile', entityId: id }).catch(() => {})
    await logAdminAction({ actorId: request.user.id, area: 'users', action: 'request_info', targetType: 'user', targetId: id, metadata: { requested_items: body.requested_items } })
    return reply.code(201).send({ success: true, data })
  })

  // ── 3. Verifications Queue & Review ─────────────────────────────────────────
  fastify.get('/verifications', { preHandler: [requireAdmin] }, async (request, reply) => {
    const q = z.object({ status: z.enum(['pending', 'approved', 'rejected', 'all']).default('pending'), role: z.string().optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) }).parse(request.query)
    let query = supabaseAdmin
      .from('verification_requests')
      .select('*, user:profiles!verification_requests_user_id_fkey(id, username, display_name, user_type, location, avatar_url, is_verified)', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range((q.page - 1) * q.limit, q.page * q.limit - 1)
    if (q.status !== 'all') query = query.eq('status', q.status)
    if (q.role) query = query.eq('role', q.role)
    const { data, error, count } = await query
    if (error) return reply.status(500).send({ message: error.message })
    return reply.send({ success: true, data: { data: data ?? [], total: count ?? 0, page: q.page, limit: q.limit, hasMore: q.page * q.limit < (count ?? 0) } })
  })

  fastify.get('/verifications/:id', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const { data: vr, error } = await supabaseAdmin
      .from('verification_requests')
      .select('*, user:profiles!verification_requests_user_id_fkey(id, username, display_name, user_type, location, avatar_url, website_url, is_verified)')
      .eq('id', id)
      .maybeSingle()
    if (error) return reply.status(500).send({ message: error.message })
    if (!vr) return reply.status(404).send({ message: 'Verification request not found' })

    const { data: notes } = await supabaseAdmin
      .from('admin_notes')
      .select('id, category, body, created_at, author:profiles!admin_notes_author_id_fkey(id, display_name, username)')
      .eq('target_type', 'verification')
      .eq('target_id', id)
      .order('created_at', { ascending: false })

    return reply.send({ success: true, data: { ...vr, notes: notes ?? [] } })
  })

  fastify.put('/verifications/:id', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const body = z.object({
      decision: z.enum(['approved', 'rejected', 'request_info']),
      note: z.string().trim().max(1000).optional(),
      requested_items: z.array(z.string().max(100)).optional(),
    }).parse(request.body)

    const { data: vr, error: fetchErr } = await supabaseAdmin.from('verification_requests').select('*').eq('id', id).maybeSingle()
    if (fetchErr) return reply.status(500).send({ message: fetchErr.message })
    if (!vr) return reply.status(404).send({ message: 'Verification request not found' })

    if (body.decision === 'request_info') {
      const { data: reqInfo, error: reqErr } = await supabaseAdmin
        .from('info_requests')
        .insert({ target_type: 'verification', target_id: id, user_id: vr.user_id, reason: body.note || 'Additional verification proof required', requested_items: body.requested_items ?? ['Identity proof'], created_by: request.user.id })
        .select()
        .single()
      if (reqErr) return reply.status(500).send({ message: reqErr.message })
      createNotification({ recipientId: vr.user_id, actorId: request.user.id, type: 'verification', entityType: 'profile', entityId: vr.user_id }).catch(() => {})
      await logAdminAction({ actorId: request.user.id, area: 'verification', action: 'request_info', targetType: 'verification', targetId: id })
      return reply.send({ success: true, data: reqInfo })
    }

    const { data: updated, error: updErr } = await supabaseAdmin
      .from('verification_requests')
      .update({ status: body.decision, note: body.note ?? vr.note, reviewed_by: request.user.id, reviewed_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    if (updErr) return reply.status(500).send({ message: updErr.message })

    if (body.decision === 'approved') {
      const tierMap: Record<string, string> = { club: 'organization', scout: 'professional', coach: 'professional', player: 'player', fan: 'contributor' }
      await supabaseAdmin.from('profiles').update({ is_verified: true, verification_tier: tierMap[vr.role] ?? 'player' }).eq('id', vr.user_id)
      await supabaseAdmin.from('profile_layers').update({ is_verified: true }).eq('user_id', vr.user_id).eq('role', vr.role)
      if (vr.role === 'player') syncPlayerToAlgolia(vr.user_id).catch(() => {})
    }
    createNotification({ recipientId: vr.user_id, actorId: request.user.id, type: 'verification', entityType: 'profile', entityId: vr.user_id }).catch(() => {})
    await logAdminAction({ actorId: request.user.id, area: 'verification', action: `verification_${body.decision}`, targetType: 'verification', targetId: id })
    return reply.send({ success: true, data: updated })
  })

  // ── 4. Content Moderation Cases ─────────────────────────────────────────────
  fastify.get('/moderation/cases', { preHandler: [requireAdmin] }, async (request, reply) => {
    const q = z.object({
      status: z.enum(['pending', 'approved', 'dismissed', 'all']).default('pending'),
      search: z.string().max(120).optional(),
      export: z.enum(['csv']).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
    }).parse(request.query)

    let query = supabaseAdmin
      .from('reports')
      .select('*, reporter:profiles!reports_reporter_id_fkey(id, username, display_name, user_type), reported_user:profiles!reports_reported_user_id_fkey(id, username, display_name, user_type)', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range((q.page - 1) * q.limit, q.page * q.limit - 1)
    if (q.status !== 'all') query = query.eq('status', q.status)
    if (q.search) query = query.ilike('reason', `%${q.search}%`)

    const { data, error, count } = await query
    if (error) return reply.status(500).send({ message: error.message })

    if (q.export === 'csv') {
      const csv = toCsv(
        ['ID', 'Reason', 'Status', 'Reporter', 'Reported User', 'Created At'],
        (data ?? []).map((r: any) => [r.id, r.reason, r.status, r.reporter?.username ?? '', r.reported_user?.username ?? '', r.created_at])
      )
      return reply.header('Content-Type', 'text/csv; charset=utf-8').send(csv)
    }

    return reply.send({ success: true, data: { data: data ?? [], total: count ?? 0, page: q.page, limit: q.limit, hasMore: q.page * q.limit < (count ?? 0) } })
  })

  fastify.post('/moderation/cases/:id/action', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const body = z.object({
      action: z.enum(['dismiss', 'remove_content', 'suspend_user', 'escalate']),
      reason: z.string().trim().min(1).max(1000),
      duration_hours: z.number().int().min(1).max(8760).optional(),
    }).parse(request.body)

    const { data: report, error } = await supabaseAdmin.from('reports').select('*').eq('id', id).maybeSingle()
    if (error) return reply.status(500).send({ message: error.message })
    if (!report) return reply.status(404).send({ message: 'Moderation case not found' })

    const nextStatus = body.action === 'dismiss' ? 'dismissed' : 'approved'
    await supabaseAdmin
      .from('reports')
      .update({ status: nextStatus, reviewed_by: request.user.id, reviewer_note: body.reason, reviewed_at: new Date().toISOString() })
      .eq('id', id)

    if (body.action === 'remove_content' && report.post_id) {
      await supabaseAdmin.from('posts').delete().eq('id', report.post_id)
    } else if (body.action === 'suspend_user' && report.reported_user_id) {
      const hours = body.duration_hours ?? 24
      await supabaseAdmin.from('user_suspensions').insert({
        user_id: report.reported_user_id,
        kind: 'suspension',
        reason: body.reason,
        duration_hours: hours,
        expires_at: new Date(Date.now() + hours * 3600000).toISOString(),
        active: true,
        created_by: request.user.id,
      })
    } else if (body.action === 'escalate') {
      await supabaseAdmin.from('safety_cases').insert({
        case_code: `SAFE-${Date.now().toString().slice(-6)}`,
        source_type: 'report',
        source_id: id,
        subject_user_id: report.reported_user_id ?? null,
        report_id: id,
        reason: body.reason,
        severity: 'high',
        status: 'escalated',
      })
    }

    await logAdminAction({ actorId: request.user.id, area: 'moderation', action: `case_${body.action}`, targetType: 'report', targetId: id, metadata: { reason: body.reason } })
    return reply.send({ success: true, data: { id, status: nextStatus, action: body.action } })
  })

  // ── 5. Highlights Review Queue & Actions ────────────────────────────────────
  fastify.get('/highlights', { preHandler: [requireAdmin] }, async (request, reply) => {
    const q = z.object({
      tab: z.enum(['all', 'flagged', 'reported', 'removed', 'approved', 'processing']).default('all'),
      search: z.string().max(120).optional(),
      location: z.string().max(80).optional(),
      export: z.enum(['csv']).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
    }).parse(request.query)

    let query = supabaseAdmin
      .from('videos')
      .select('*, uploader:profiles!videos_uploader_id_fkey(id, username, display_name, user_type, location, avatar_url), review:highlight_reviews(status, severity, flag_reason, metadata_reviewed, assigned_to, assigned_team)', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range((q.page - 1) * q.limit, q.page * q.limit - 1)

    if (q.search) query = query.ilike('title', `%${q.search}%`)
    if (q.tab === 'processing') query = query.eq('status', 'processing')

    const { data, error, count } = await query
    if (error) return reply.status(500).send({ message: error.message })

    let rows = data ?? []
    if (['flagged', 'reported', 'removed', 'approved'].includes(q.tab)) {
      rows = rows.filter((v: any) => (v.review?.status ?? 'pending') === (q.tab === 'reported' ? 'flagged' : q.tab))
    }

    if (q.export === 'csv') {
      const csv = toCsv(
        ['ID', 'Title', 'Uploader', 'Match Type', 'Position', 'Status', 'Created At'],
        rows.map((v: any) => [v.id, v.title ?? '', v.uploader?.username ?? '', v.match_type ?? '', v.position_played ?? '', v.review?.status ?? v.status, v.created_at])
      )
      return reply.header('Content-Type', 'text/csv; charset=utf-8').send(csv)
    }

    return reply.send({ success: true, data: { data: rows, total: count ?? rows.length, page: q.page, limit: q.limit, hasMore: q.page * q.limit < (count ?? 0) } })
  })

  fastify.put('/highlights/:id/metadata', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const body = z.object({
      title: z.string().trim().min(1).max(160).optional(),
      description: z.string().trim().max(2000).optional(),
      match_type: z.string().trim().max(60).optional(),
      position_played: z.string().trim().max(40).optional(),
      key_actions: z.array(z.string().trim().max(40)).max(15).optional(),
    }).parse(request.body)

    const { data, error } = await supabaseAdmin.from('videos').update(body).eq('id', id).select().single()
    if (error) return reply.status(500).send({ message: error.message })

    await supabaseAdmin.from('highlight_reviews').upsert({ video_id: id, metadata_reviewed: true, updated_at: new Date().toISOString() }, { onConflict: 'video_id' })
    await logAdminAction({ actorId: request.user.id, area: 'highlights', action: 'edit_metadata', targetType: 'highlight', targetId: id })
    return reply.send({ success: true, data })
  })

  fastify.post('/highlights/:id/action', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const body = z.object({
      action: z.enum(['approve', 'request_info', 'remove', 'flag', 'escalate']),
      reason: z.string().trim().max(1000).optional(),
      severity: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
      assigned_team: z.string().trim().max(80).optional(),
      internal_note: z.string().trim().max(2000).optional(),
      uploader_note: z.string().trim().max(2000).optional(),
      requested_items: z.array(z.string().max(100)).optional(),
      mark_metadata_reviewed: z.boolean().optional(),
      notify_uploader: z.boolean().optional(),
      restrict_uploads: z.boolean().optional(),
    }).parse(request.body)

    const { data: video } = await supabaseAdmin.from('videos').select('id, uploader_id').eq('id', id).maybeSingle()
    if (!video) return reply.status(404).send({ message: 'Highlight not found' })

    const statusMap: Record<string, string> = { approve: 'approved', flag: 'flagged', remove: 'removed', escalate: 'escalated', request_info: 'pending' }
    const { data: review, error } = await supabaseAdmin
      .from('highlight_reviews')
      .upsert({
        video_id: id,
        status: statusMap[body.action],
        severity: body.severity ?? (body.action === 'escalate' ? 'high' : 'low'),
        flag_reason: body.reason ?? null,
        assigned_team: body.assigned_team ?? null,
        metadata_reviewed: body.mark_metadata_reviewed ?? false,
        reviewed_by: request.user.id,
        reviewed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'video_id' })
      .select()
      .single()
    if (error) return reply.status(500).send({ message: error.message })

    if (body.internal_note) {
      await supabaseAdmin.from('admin_notes').insert({ target_type: 'highlight', target_id: id, author_id: request.user.id, category: 'moderation', body: body.internal_note })
    }
    if (body.action === 'request_info') {
      await supabaseAdmin.from('info_requests').insert({
        target_type: 'highlight',
        target_id: id,
        user_id: video.uploader_id,
        reason: body.reason || 'Clarify match details',
        requested_items: body.requested_items ?? ['Match date'],
        message: body.uploader_note || '',
        created_by: request.user.id,
      })
    }
    if (body.action === 'remove' && body.restrict_uploads) {
      await supabaseAdmin.from('user_restrictions').insert({
        user_id: video.uploader_id,
        restriction_type: 'highlights_upload',
        reason: body.reason || 'Removed highlight violation',
        created_by: request.user.id,
      })
    }

    await logAdminAction({ actorId: request.user.id, area: 'highlights', action: `highlight_${body.action}`, targetType: 'highlight', targetId: id, metadata: { reason: body.reason } })
    return reply.send({ success: true, data: review })
  })

  // ── 6. Reports & Safety Cases ───────────────────────────────────────────────
  fastify.get('/safety/cases', { preHandler: [requireAdmin] }, async (request, reply) => {
    const q = z.object({
      tab: z.enum(['all', 'pending', 'urgent', 'escalated', 'trial_safety', 'resolved']).default('all'),
      severity: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
      search: z.string().max(120).optional(),
      export: z.enum(['csv']).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
    }).parse(request.query)

    let query = supabaseAdmin
      .from('safety_cases')
      .select('*, subject:profiles!safety_cases_subject_user_id_fkey(id, username, display_name, user_type, location, is_verified)', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range((q.page - 1) * q.limit, q.page * q.limit - 1)

    if (q.tab === 'pending') query = query.eq('status', 'pending')
    else if (q.tab === 'urgent') query = query.eq('severity', 'urgent')
    else if (q.tab === 'escalated') query = query.eq('status', 'escalated')
    else if (q.tab === 'trial_safety') query = query.eq('source_type', 'trial')
    else if (q.tab === 'resolved') query = query.in('status', ['resolved', 'dismissed'])
    if (q.severity) query = query.eq('severity', q.severity)
    if (q.search) query = query.ilike('reason', `%${q.search}%`)

    const { data, error, count } = await query
    if (error) return reply.status(500).send({ message: error.message })

    if (q.export === 'csv') {
      const csv = toCsv(
        ['Case Code', 'Source', 'Reason', 'Severity', 'Status', 'Subject', 'Created At'],
        (data ?? []).map((c: any) => [c.case_code, c.source_type, c.reason, c.severity, c.status, c.subject?.username ?? '', c.created_at])
      )
      return reply.header('Content-Type', 'text/csv; charset=utf-8').send(csv)
    }

    return reply.send({ success: true, data: { data: data ?? [], total: count ?? 0, page: q.page, limit: q.limit, hasMore: q.page * q.limit < (count ?? 0) } })
  })

  fastify.get('/safety/cases/:id', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const { data: safetyCase, error } = await supabaseAdmin
      .from('safety_cases')
      .select('*, subject:profiles!safety_cases_subject_user_id_fkey(id, username, display_name, user_type, location, is_verified)')
      .eq('id', id)
      .maybeSingle()
    if (error) return reply.status(500).send({ message: error.message })
    if (!safetyCase) return reply.status(404).send({ message: 'Safety case not found' })

    const subjectId = safetyCase.subject_user_id
    const [{ data: notes }, { data: reportHistory }, { data: relatedCases }, { data: flaggedMessages }] = await Promise.all([
      supabaseAdmin.from('admin_notes').select('id, category, body, created_at, author:profiles!admin_notes_author_id_fkey(id, display_name, username)').eq('target_type', 'safety_case').eq('target_id', id).order('created_at', { ascending: false }),
      subjectId ? supabaseAdmin.from('reports').select('id, reason, status, created_at').eq('reported_user_id', subjectId).order('created_at', { ascending: false }).limit(15) : Promise.resolve({ data: [] }),
      subjectId ? supabaseAdmin.from('safety_cases').select('id, case_code, reason, severity, status, created_at').eq('subject_user_id', subjectId).neq('id', id).order('created_at', { ascending: false }).limit(10) : Promise.resolve({ data: [] }),
      safetyCase.conversation_id ? supabaseAdmin.from('messages').select('id, sender_id, content, created_at').eq('conversation_id', safetyCase.conversation_id).order('created_at', { ascending: true }).limit(50) : Promise.resolve({ data: [] }),
    ])

    return reply.send({
      success: true,
      data: {
        ...safetyCase,
        notes: notes ?? [],
        report_history: reportHistory ?? [],
        related_cases: relatedCases ?? [],
        message_activity: (flaggedMessages ?? []).map((m: any) => ({ ...m, risk_signals: detectMessageRiskSignals(m.content || '') })),
      },
    })
  })

  fastify.put('/safety/cases/:id/severity', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const body = z.object({ severity: z.enum(['low', 'medium', 'high', 'urgent']), reason: z.string().trim().min(1).max(500) }).parse(request.body)
    const { data, error } = await supabaseAdmin.from('safety_cases').update({ severity: body.severity, updated_at: new Date().toISOString() }).eq('id', id).select().single()
    if (error) return reply.status(500).send({ message: error.message })
    await logAdminAction({ actorId: request.user.id, area: 'safety', action: 'change_severity', targetType: 'safety_case', targetId: id, metadata: body })
    return reply.send({ success: true, data })
  })

  fastify.put('/safety/cases/:id/status', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const body = z.object({ status: z.enum(['pending', 'in_review', 'escalated', 'resolved', 'dismissed']), reason: z.string().trim().min(1).max(500) }).parse(request.body)
    const { data, error } = await supabaseAdmin.from('safety_cases').update({ status: body.status, updated_at: new Date().toISOString() }).eq('id', id).select().single()
    if (error) return reply.status(500).send({ message: error.message })
    await logAdminAction({ actorId: request.user.id, area: 'safety', action: 'change_status', targetType: 'safety_case', targetId: id, metadata: body })
    return reply.send({ success: true, data })
  })

  fastify.post('/safety/cases/:id/notes', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const body = z.object({ category: z.enum(['general', 'safety', 'verification', 'moderation', 'billing']).default('safety'), body: z.string().trim().min(1).max(4000) }).parse(request.body)
    const { data, error } = await supabaseAdmin.from('admin_notes').insert({ target_type: 'safety_case', target_id: id, author_id: request.user.id, category: body.category, body: body.body }).select().single()
    if (error) return reply.status(500).send({ message: error.message })
    await logAdminAction({ actorId: request.user.id, area: 'safety', action: 'add_note', targetType: 'safety_case', targetId: id })
    return reply.code(201).send({ success: true, data })
  })

  // ── 7. Messages Review (Read-Only Reported/Flagged Conversations) ───────────
  fastify.get('/messages/cases', { preHandler: [requireAdmin] }, async (request, reply) => {
    const q = z.object({
      tab: z.enum(['all', 'pending', 'urgent', 'trial_alerts', 'harassment', 'resolved']).default('all'),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
    }).parse(request.query)

    let query = supabaseAdmin
      .from('safety_cases')
      .select('*, subject:profiles!safety_cases_subject_user_id_fkey(id, username, display_name, user_type, is_verified)', { count: 'exact' })
      .not('conversation_id', 'is', null)
      .order('created_at', { ascending: false })
      .range((q.page - 1) * q.limit, q.page * q.limit - 1)

    if (q.tab === 'pending') query = query.eq('status', 'pending')
    else if (q.tab === 'urgent') query = query.eq('severity', 'urgent')
    else if (q.tab === 'resolved') query = query.in('status', ['resolved', 'dismissed'])

    const { data, error, count } = await query
    if (error) return reply.status(500).send({ message: error.message })
    return reply.send({ success: true, data: { data: data ?? [], total: count ?? 0, page: q.page, limit: q.limit, hasMore: q.page * q.limit < (count ?? 0) } })
  })

  fastify.get('/messages/cases/:id/conversation', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const { export: fmt } = z.object({ export: z.enum(['json', 'csv']).optional() }).parse(request.query)

    const { data: safetyCase, error } = await supabaseAdmin.from('safety_cases').select('*').eq('id', id).maybeSingle()
    if (error) return reply.status(500).send({ message: error.message })
    if (!safetyCase || !safetyCase.conversation_id) return reply.status(404).send({ message: 'Reported conversation case not found' })

    const { data: messages } = await supabaseAdmin
      .from('messages')
      .select('id, sender_id, content, kind, payload, created_at, sender:profiles!messages_sender_id_fkey(id, username, display_name, user_type)')
      .eq('conversation_id', safetyCase.conversation_id)
      .order('created_at', { ascending: true })
      .limit(200)

    const annotated = (messages ?? []).map((m: any) => ({
      ...m,
      risk_signals: detectMessageRiskSignals(m.content || ''),
    }))

    await logAdminAction({ actorId: request.user.id, area: 'messages', action: 'view_reported_transcript', targetType: 'safety_case', targetId: id })

    if (fmt === 'csv') {
      const csv = toCsv(
        ['Timestamp', 'Sender', 'Kind', 'Content', 'Risk Signals'],
        annotated.map((m: any) => [m.created_at, m.sender?.username ?? m.sender_id, m.kind, m.content, m.risk_signals.map((s: any) => s.label).join('; ')])
      )
      return reply.header('Content-Type', 'text/csv; charset=utf-8').send(csv)
    }

    return reply.send({ success: true, data: { case: safetyCase, messages: annotated } })
  })

  fastify.post('/messages/cases/:id/restrict-sender', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: uuidSchema }).parse(request.params)
    const body = z.object({
      restrictions: z.array(z.enum([
        'messaging', 'messages_to_players', 'messages_to_minors',
        'trial_invites', 'external_links', 'force_requests', 'require_verification',
      ])).min(1),
      reason: z.string().trim().min(1).max(1000),
      duration_hours: z.number().int().min(1).max(8760).optional(),
    }).parse(request.body)

    const { data: safetyCase } = await supabaseAdmin.from('safety_cases').select('subject_user_id').eq('id', id).maybeSingle()
    if (!safetyCase?.subject_user_id) return reply.status(404).send({ message: 'Sender not found on case' })

    const expiresAt = body.duration_hours ? new Date(Date.now() + body.duration_hours * 3600000).toISOString() : null
    const { data, error } = await supabaseAdmin
      .from('user_restrictions')
      .insert(body.restrictions.map((r) => ({ user_id: safetyCase.subject_user_id, restriction_type: r, reason: body.reason, expires_at: expiresAt, active: true, created_by: request.user.id })))
      .select()
    if (error) return reply.status(500).send({ message: error.message })

    await logAdminAction({ actorId: request.user.id, area: 'messages', action: 'restrict_sender', targetType: 'safety_case', targetId: id, metadata: body })
    return reply.code(201).send({ success: true, data: data ?? [] })
  })

  // ── 8. Analytics ────────────────────────────────────────────────────────────
  fastify.get('/analytics', { preHandler: [requireAdmin] }, async (request, reply) => {
    const q = z.object({
      range: z.enum(['today', '7d', '30d', '90d', 'custom']).default('30d'),
      country: z.string().max(80).optional(),
      role: z.string().max(20).optional(),
      export: z.enum(['csv']).optional(),
    }).parse(request.query)

    const days = q.range === 'today' ? 1 : q.range === '7d' ? 7 : q.range === '90d' ? 90 : 30
    const since = new Date(Date.now() - days * 86400000).toISOString()
    const dayAgo = new Date(Date.now() - 86400000).toISOString()

    const [
      { count: totalUsers },
      { count: mau },
      { count: dau },
      { count: players },
      { count: highlights },
      { count: opportunities },
      { count: applications },
      { count: activeReports },
    ] = await Promise.all([
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }),
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).gte('created_at', since),
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).gte('last_active_at', dayAgo),
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('user_type', 'player'),
      supabaseAdmin.from('videos').select('id', { count: 'exact', head: true }),
      supabaseAdmin.from('opportunities').select('id', { count: 'exact', head: true }).eq('status', 'open'),
      supabaseAdmin.from('applications').select('id', { count: 'exact', head: true }),
      supabaseAdmin.from('reports').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    ])

    const payload = {
      range: q.range,
      kpis: {
        total_users: totalUsers ?? 0,
        monthly_active_users: mau ?? 0,
        daily_active_users: dau ?? 0,
        player_profiles: players ?? 0,
        highlights_uploaded: highlights ?? 0,
        opportunities_created: opportunities ?? 0,
        applications_submitted: applications ?? 0,
        active_reports: activeReports ?? 0,
      },
    }

    if (q.export === 'csv') {
      const csv = toCsv(['Metric', 'Value'], Object.entries(payload.kpis).map(([k, v]) => [k, v]))
      return reply.header('Content-Type', 'text/csv; charset=utf-8').send(csv)
    }

    return reply.send({ success: true, data: payload })
  })
}
