import { supabaseAdmin as db } from '../lib/supabase'
import { canMessage } from './access.service'
import { dbError, unavailable } from '../domain/mockup'
export async function conversationAccess(id: string, userId: string, write = false) {
  const { data: conv, error } = await db.from('conversations').select('*').eq('id',id).maybeSingle()
  dbError(error)
  if (!conv?.participant_ids.includes(userId)) unavailable('Conversation unavailable')
  const recipient = conv.participant_ids.find((id: string) => id !== userId)
  if (write) {
    if (!recipient || !await canMessage(userId,recipient)) unavailable('This account is not accepting messages from you')
    const { data: blocks, error: e } = await db.from('conversation_preferences').select('user_id').eq('conversation_id',id).eq('blocked',true)
    dbError(e)
    if (blocks?.length || conv.request_status === 'declined' || conv.request_status === 'pending') unavailable('Accept the message request before continuing',409)
  }
  return { conv, recipient }
}
export async function needsMessageApproval(sender: string, recipient: string) {
  const { data: settings, error } = await db.from('user_settings').select('*').eq('user_id',recipient).maybeSingle()
  dbError(error)
  const { data: follow, error: e } = await db.from('follows').select('follower_id').eq('follower_id',recipient).eq('following_id',sender).maybeSingle()
  dbError(e)
  if (follow) return false
  if (settings?.auto_accept_verified) {
    const { data, error } = await db.from('profiles').select('is_verified').eq('id',sender).maybeSingle(); dbError(error)
    if (data?.is_verified) return false
  }
  const approval = settings?.require_message_approval || settings?.unknown_senders_to_requests
  if (approval && settings?.message_requests === false) unavailable('Message requests are disabled')
  return !!approval
}
export async function checkMessageContent(recipient: string, content: string) {
  const { data: prefs, error } = await db.from('user_settings').select('hide_unsafe_links,filter_suspicious_messages').eq('user_id',recipient).maybeSingle()
  dbError(error)
  // Deterministic safety checks; not a claim that arbitrary URLs have been scanned.
  if (prefs?.hide_unsafe_links && /(?:javascript:|data:|file:|https?:\/\/(?:localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|\[::1\]))/i.test(content)) unavailable('Remove unsafe links from this message',400)
  if (prefs?.filter_suspicious_messages && /(?:send|share|give).{0,35}(?:password|one.time.password|verification.code|seed.phrase)/i.test(content)) unavailable('This message requests sensitive account credentials',400)
}
