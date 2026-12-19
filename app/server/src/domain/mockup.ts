import { z } from 'zod'
export const roleSchema = z.enum(['player', 'club', 'scout', 'coach', 'fan'])
export const idParams = z.object({ id: z.string().uuid() })
export const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) })
export const notificationEvents = ['like','comment','repost','mention','follow','highlight_like','highlight_comment','highlight_milestone','highlight_save','scout_view','shortlist','club_view','trial_invitation','message','message_request','trial_reply','match_thread','poll_result','trending_discussion','verification','login_alert','account_change','endorsement','opportunity','application','squad','call'] as const
export const notificationEventSchema = z.enum(notificationEvents)
export const notificationPreferenceSchema = z.object({ event: notificationEventSchema, in_app: z.boolean(), email: z.boolean(), push: z.boolean() }).strict()
export const extendedSettingsSchema = z.object({
  language: z.string().min(2).max(35).refine(v => { try { return Intl.getCanonicalLocales(v).length === 1 } catch { return false } }, 'Invalid language code').optional(),
  timezone: z.string().max(80).refine(v => { try { new Intl.DateTimeFormat('en', { timeZone: v }); return true } catch { return false } }, 'Invalid timezone').optional(),
  show_in_search: z.boolean().optional(), show_to_recruiters: z.boolean().optional(), show_in_highlights: z.boolean().optional(),
  show_height_weight: z.boolean().optional(), show_stats: z.boolean().optional(), show_club_history: z.boolean().optional(),
  show_follows: z.boolean().optional(), show_likes: z.boolean().optional(), show_reposts: z.boolean().optional(), show_saved_highlights: z.boolean().optional(),
  require_message_approval: z.boolean().optional(), allow_trial_invites: z.boolean().optional(), allow_highlight_requests: z.boolean().optional(), allow_coach_feedback: z.boolean().optional(),
  filter_suspicious_messages: z.boolean().optional(), hide_unsafe_links: z.boolean().optional(), unknown_senders_to_requests: z.boolean().optional(),
  prioritize_local: z.boolean().optional(), show_country_content: z.boolean().optional(), show_africa_content: z.boolean().optional(), show_global_content: z.boolean().optional(),
  discovery_verified_only: z.boolean().optional(), discovery_active_only: z.boolean().optional(), discovery_highlights_only: z.boolean().optional(),
  autoplay: z.boolean().optional(), low_data_mode: z.boolean().optional(), video_quality: z.enum(['auto','360p','480p','720p','1080p']).optional(),
  show_tactical_analysis: z.boolean().optional(), show_match_debates: z.boolean().optional(), show_fan_polls: z.boolean().optional(), show_trial_opportunities: z.boolean().optional(), hide_sensitive_content: z.boolean().optional(),
  muted_words: z.array(z.string().trim().min(1).max(80).transform(v => v.toLowerCase())).max(100).transform(v => [...new Set(v)]).optional(),
})
export const inviteSchema = z.object({ recipient_id: z.string().uuid(), title: z.string().trim().min(3).max(120), location: z.string().trim().min(2).max(200), starts_at: z.string().datetime({ offset: true }), expires_at: z.string().datetime({ offset: true }), details: z.string().trim().max(2000).default(''), opportunity_id: z.string().uuid().optional() }).strict().refine(v => Date.parse(v.expires_at) > Date.now() && Date.parse(v.starts_at) > Date.parse(v.expires_at), 'Invitation must expire in the future before the trial starts')
export function dbError(error: { code?: string } | null) {
  if (error) throw Object.assign(new Error('Unable to complete this operation'), { statusCode: error.code === '23505' || error.code === 'P0001' ? 409 : error.code === '23514' ? 400 : 500 })
}
export function unavailable(message: string, statusCode = 403): never { throw Object.assign(new Error(message), { statusCode }) }
