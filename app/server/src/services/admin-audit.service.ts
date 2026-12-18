import { supabaseAdmin } from '../lib/supabase'

export interface AuditLogInput {
  actorId: string
  area: string
  action: string
  targetType?: string | null
  targetId?: string | null
  metadata?: Record<string, unknown>
}

export async function logAdminAction(input: AuditLogInput): Promise<void> {
  try {
    await supabaseAdmin.from('admin_audit_logs').insert({
      actor_id: input.actorId,
      area: input.area,
      action: input.action,
      target_type: input.targetType ?? null,
      target_id: input.targetId ?? null,
      metadata: input.metadata ?? {},
    })
  } catch {
    // Audit logging must not crash tests or secondary flows if table isn't mocked
  }
}

export async function getActiveSuspension(userId: string): Promise<{ kind: string; reason: string; expires_at: string | null } | null> {
  try {
    const { data } = await supabaseAdmin
      .from('user_suspensions')
      .select('kind, reason, expires_at')
      .eq('user_id', userId)
      .eq('active', true)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (!data) return null
    if (data.expires_at && Date.parse(data.expires_at) <= Date.now()) return null
    return data
  } catch {
    return null
  }
}

export async function getActiveRestrictions(userId: string): Promise<string[]> {
  try {
    const { data } = await supabaseAdmin
      .from('user_restrictions')
      .select('restriction_type, expires_at')
      .eq('user_id', userId)
      .eq('active', true)
    if (!Array.isArray(data)) return []
    const now = Date.now()
    return data
      .filter((row: any) => !row.expires_at || Date.parse(row.expires_at) > now)
      .map((row: any) => row.restriction_type)
  } catch {
    return []
  }
}

export function csvEscape(value: unknown): string {
  const s = value == null ? '' : String(value)
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvEscape).join(',')]
  for (const row of rows) lines.push(row.map(csvEscape).join(','))
  return lines.join('\n')
}

const PAYMENT_PATTERNS = [
  /\b(registration\s+fee|trial\s+fee|pay\s+first|send\s+money|transfer\s+before|momo|opay|bank\s+details)\b/i,
  /[₦$€£]\s*\d{3,}/,
]
const SECRECY_PATTERNS = [
  /\b((don'?t|do\s+not)\s+tell\s+anyone|keep\s+this\s+secret|limited\s+slots|act\s+now|urgent\s+payment)\b/i,
]
const UNSAFE_LINK_PATTERNS = [
  /\b(bit\.ly|tinyurl\.com|t\.me\/|wa\.me\/)\b/i,
  /^(javascript|data):/i,
]

export function detectMessageRiskSignals(content: string): { code: string; label: string; confidence: 'high' | 'medium' }[] {
  const signals: { code: string; label: string; confidence: 'high' | 'medium' }[] = []
  if (PAYMENT_PATTERNS.some((re) => re.test(content))) {
    signals.push({ code: 'payment_request', label: 'Potential payment request detected', confidence: 'high' })
  }
  if (SECRECY_PATTERNS.some((re) => re.test(content))) {
    signals.push({ code: 'secrecy_pressure', label: 'Suspicious secrecy and pressure language', confidence: 'medium' })
  }
  if (UNSAFE_LINK_PATTERNS.some((re) => re.test(content))) {
    signals.push({ code: 'unsafe_link', label: 'External / off-platform link detected', confidence: 'medium' })
  }
  return signals
}
