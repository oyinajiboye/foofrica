import { dbError, unavailable } from '../domain/mockup'
import { blockedIds } from './access.service'
import { env } from '../config/env'
import { supabaseAdmin } from '../lib/supabase'
import type { NotificationType } from '../types'

let _firebaseAdmin: typeof import('firebase-admin') | null = null

async function getFirebaseAdmin() {
  if (!env.FIREBASE_PROJECT_ID || !env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY) {
    return null
  }
  if (!_firebaseAdmin) {
    const admin = await import('firebase-admin')
    if (!admin.apps.length) {
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId: env.FIREBASE_PROJECT_ID,
          clientEmail: env.FIREBASE_CLIENT_EMAIL,
          privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
        }),
      })
    }
    _firebaseAdmin = admin
  }
  return _firebaseAdmin
}

interface NotificationPayload {
  recipientId: string
  actorId: string
  type: NotificationType
  entityType?: string
  entityId?: string
  eventKey?: string
  metadata?: Record<string, unknown>
}

interface PushMessage {
  title: string
  body: string
  data?: Record<string, string>
}

/**
 * Create a notification record and send a push notification.
 */
export async function createNotification(payload: NotificationPayload) {
  // Don't notify yourself
  if (payload.recipientId === payload.actorId && !['login_alert','account_change','verification'].includes(payload.type)) return

  if((await blockedIds(payload.recipientId)).includes(payload.actorId))return
  const {data:settings,error:settingsError}=await supabaseAdmin.from('user_settings').select('*').eq('user_id',payload.recipientId).maybeSingle()
  if(settingsError)throw new Error('Unable to check notification preferences')
  const preference:Record<string,string>={like:'notify_likes',comment:'notify_comments',follow:'notify_follows',message:'notify_messages',mention:'notify_mentions',endorsement:'notify_endorsements',shortlist:'notify_shortlists'}
  if(settings?.[preference[payload.type]]===false)return
  if(payload.type==='message' && payload.entityId){
    const {data:p,error:e}=await supabaseAdmin.from('conversation_preferences').select('muted').eq('conversation_id',payload.entityId).eq('user_id',payload.recipientId).maybeSingle()
    if(e)throw new Error('Unable to check conversation preferences')
    if(p?.muted)return
  }
  const { data, error } = await supabaseAdmin.rpc('queue_notification', {
    recipient:payload.recipientId, actor:payload.actorId, event_type:payload.type,
    entity_kind:payload.entityType || null, entity:payload.entityId || null,
    dedupe_key:payload.eventKey || null, event_metadata:payload.metadata || {},
  })
  dbError(error)
  return data
}

function buildPushMessage(type: NotificationType, actorName: string): PushMessage {
  const messages: Partial<Record<NotificationType, PushMessage>> = {
    opportunity:{title:'New opportunity',body:`${actorName} published a matching opportunity`},
    application:{title:'Application update',body:'Your application has an update'},
    squad:{title:'Squad update',body:'Your squad membership has an update'},
    like: { title: 'New Like', body: `${actorName} liked your post` },
    comment: { title: 'New Comment', body: `${actorName} commented on your post` },
    follow: { title: 'New Follower', body: `${actorName} started following you` },
    mention: { title: 'You were mentioned', body: `${actorName} mentioned you in a post` },
    message: { title: 'New Message', body: `${actorName} sent you a message` },
    endorsement: { title: 'New Endorsement', body: `${actorName} endorsed your skills` },
    verification: { title: 'Profile Verified', body: 'Your profile has been verified!' },
    shortlist: { title: 'Added to Shortlist', body: `${actorName} added you to a shortlist` },
  }
  return messages[type] || { title: 'Footfrica update', body: `${actorName}: ${type.replace(/_/g,' ')}` }
}

async function sendPushNotification(
  fcmToken: string,
  message: PushMessage,
  data: Record<string, string> = {}
) {
  const admin = await getFirebaseAdmin()
  if (!admin) {
    unavailable('Push delivery is not configured',503)
  }

  try {
    await admin.messaging().send({
      token: fcmToken,
      notification: {
        title: message.title,
        body: message.body,
      },
      data: {
        ...data,
        click_action: 'FLUTTER_NOTIFICATION_CLICK',
      },
      android: {
        priority: 'high',
        notification: { sound: 'default' },
      },
      apns: {
        payload: {
          aps: { badge: 1, sound: 'default' },
        },
      },
    })
  } catch (error) {
    // Keep delivery pending for retry, and remove invalid device tokens.
    // Clean up invalid tokens
    if ((error as any)?.code === 'messaging/registration-token-not-registered') {
      await supabaseAdmin
        .from('profiles')
        .update({ fcm_token: null })
        .eq('fcm_token', fcmToken)
    }
    throw error
  }
}

/**
 * Get unread notification count for a user.
 */
export async function getUnreadCount(userId: string): Promise<number> {
  const { count } = await supabaseAdmin
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('recipient_id', userId)
    .is('read_at', null)
    .eq('in_app', true)

  return count ?? 0
}

/** Run from the authenticated jobs endpoint. Rows are leased with SKIP LOCKED. */
export async function deliverNotifications(batchSize = 50) {
  const {data:jobs,error}=await supabaseAdmin.rpc('claim_notification_deliveries',{batch_size:batchSize});dbError(error)
  const results={sent:0,retrying:0,failed:0}
  for(const job of jobs || []) {
    try {
      const {data:n,error}=await supabaseAdmin.from('notifications').select('*').eq('id',job.notification_id).single();dbError(error)
      const {data:prefs,error:pe}=await supabaseAdmin.from('notification_preferences').select('email,push').eq('user_id',n.recipient_id).eq('event',n.type).maybeSingle();dbError(pe)
      const {data:settings,error:se}=await supabaseAdmin.from('user_settings').select('notify_email_enabled,notify_push_enabled').eq('user_id',n.recipient_id).maybeSingle();dbError(se)
      if(prefs?.[job.channel as 'email' | 'push']===false || settings?.[job.channel==='email'?'notify_email_enabled':'notify_push_enabled']===false || (await blockedIds(n.recipient_id)).includes(n.actor_id)) throw new Error('Delivery disabled by recipient')
      const {data:actor,error:ae}=await supabaseAdmin.from('profiles').select('display_name').eq('id',n.actor_id).maybeSingle();dbError(ae)
      const message=buildPushMessage(n.type,actor?.display_name || 'Footfrica')
      if(job.channel==='push') {
        const {data:recipient,error:re}=await supabaseAdmin.from('profiles').select('fcm_token').eq('id',n.recipient_id).maybeSingle();dbError(re)
        if(!recipient?.fcm_token)throw new Error('No push device registered')
        await sendPushNotification(recipient.fcm_token,message,{notification_id:n.id,type:n.type,entity_id:n.entity_id || ''})
      } else {
        if(!env.RESEND_API_KEY || !env.NOTIFICATION_FROM_EMAIL)throw new Error('Email delivery is not configured')
        const {data:user,error:ue}=await supabaseAdmin.auth.admin.getUserById(n.recipient_id);dbError(ue)
        if(!user?.user?.email || !user.user.email_confirmed_at)throw new Error('No verified email address')
        const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':job.id},body:JSON.stringify({from:env.NOTIFICATION_FROM_EMAIL,to:[user.user.email],subject:message.title,text:`${message.body}\n\nOpen Footfrica: ${env.FRONTEND_URL}/notifications`}),signal:AbortSignal.timeout(15000)})
        if(!response.ok)throw new Error(`Email provider returned ${response.status}`)
      }
      const result=await supabaseAdmin.from('notification_deliveries').update({status:'sent',sent_at:new Date().toISOString(),last_error:null}).eq('id',job.id).eq('attempts',job.attempts);dbError(result.error);results.sent++
    } catch(error) {
      const failed=job.attempts>=5
      const result=await supabaseAdmin.from('notification_deliveries').update({status:failed?'failed':'pending',available_at:new Date(Date.now()+Math.min(3600000,30000*2**job.attempts)).toISOString(),last_error:error instanceof Error?error.message.slice(0,200):'Delivery failed'}).eq('id',job.id).eq('attempts',job.attempts);dbError(result.error)
      if(failed)results.failed++;else results.retrying++
    }
  }
  return results
}
