import { useCallback, useEffect, useState } from 'react'
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useAuth } from '../../src/context/AuthContext'
import { Badge, Button, Card, Input, Screen, TopBar } from '../../src/components/ui'
import { colors, spacing } from '../../src/theme/tokens'

export default function SettingsSectionScreen() {
  const { section } = useLocalSearchParams<{ section: string }>()
  const { user, apiFetch, saveSession, accessToken, clearSession } = useAuth()
  const [settings, setSettings] = useState<any>({})
  const [layers, setLayers] = useState<any[]>(() => (user?.user_type ? [{ role: user.user_type, is_verified: !!user.is_verified }] : []))
  const [blocks, setBlocks] = useState<any[]>([])
  const [sessions, setSessions] = useState<any[]>([])
  const [plans, setPlans] = useState<any[]>([])
  const [tickets, setTickets] = useState<any[]>([])
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // Editable fields
  const [displayName, setDisplayName] = useState(user?.display_name || '')
  const [location, setLocation] = useState(user?.location || '')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [mutedWord, setMutedWord] = useState('')

  const load = useCallback(async () => {
    const s = await apiFetch('/api/settings').catch(() => ({ data: {} }))
    setSettings(s.data || {})
    if (section === 'profile') {
      const l = await apiFetch('/api/settings/layers').catch(() => ({ data: { layers: [] } }))
      setLayers(l.data?.layers || [])
    } else if (section === 'blocked') {
      const b = await apiFetch('/api/blocks').catch(() => ({ data: [] }))
      setBlocks(b.data || [])
    } else if (section === 'security') {
      const sess = await apiFetch('/api/settings/security/sessions').catch(() => ({ data: [] }))
      setSessions(sess.data || [])
    } else if (section === 'billing') {
      const p = await apiFetch('/api/billing/plans').catch(() => ({ data: [] }))
      setPlans(p.data?.plans || p.data || [])
    } else if (section === 'help') {
      const t = await apiFetch('/api/support/tickets').catch(() => ({ data: [] }))
      setTickets(t.data?.data || t.data || [])
    }
  }, [apiFetch, section])

  useEffect(() => {
    load()
  }, [load])

  const saveToggle = async (key: string, val: boolean) => {
    setSettings((prev: any) => ({ ...prev, [key]: val }))
    await apiFetch('/api/settings', { method: 'PUT', body: JSON.stringify({ [key]: val }) }).catch((e: any) => setError(e.message))
  }

  const toggleRow = (key: string, label: string) => (
    <View key={key} style={styles.toggleRow}>
      <Text style={{ flex: 1, color: colors.text, fontSize: 14 }}>{label}</Text>
      <Switch value={!!settings?.[key]} onValueChange={(v) => saveToggle(key, v)} trackColor={{ true: colors.green }} />
    </View>
  )

  const title = String(section || 'Settings').replaceAll('_', ' ')

  return (
    <Screen>
      <TopBar title={title.charAt(0).toUpperCase() + title.slice(1)} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {!!error && <Text style={styles.err}>{error}</Text>}
        {!!notice && <Text style={styles.ok}>{notice}</Text>}

        {section === 'account' && (
          <Card style={{ gap: 12 }}>
            <Input label="Username" value={user?.username ? `@${user.username}` : ''} editable={false} />
            <Input label="Full name" value={displayName} onChangeText={setDisplayName} />
            <Input label="Location" value={location} onChangeText={setLocation} />
            <Button
              title="Save changes"
              loading={busy}
              onPress={async () => {
                setBusy(true); setError(''); setNotice('')
                try {
                  await apiFetch('/api/profiles/me', { method: 'PUT', body: JSON.stringify({ display_name: displayName }) })
                  await apiFetch('/api/settings/account/profile', { method: 'PUT', body: JSON.stringify({ location }) })
                  if (accessToken && user) await saveSession(accessToken, { ...user, display_name: displayName, location })
                  setNotice('Account saved.')
                } catch (e: any) {
                  setError(e.message)
                } finally {
                  setBusy(false)
                }
              }}
            />
          </Card>
        )}

        {section === 'profile' && (
          <Card style={{ gap: 12 }}>
            <Text style={styles.secTitle}>Profile Layers</Text>
            {(['player', 'coach', 'scout', 'club', 'fan'] as const).map((role) => {
              const has = layers.find((l) => l.role === role)
              const active = user?.user_type === role
              return (
                <View key={role} style={styles.toggleRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', textTransform: 'capitalize' }}>{role}</Text>
                    <Text style={{ fontSize: 12, color: colors.textSecondary }}>{active ? 'Active' : has ? 'Enabled' : 'Not set up'}</Text>
                  </View>
                  {!has ? (
                    <Button
                      title="Set up"
                      variant="secondary"
                      onPress={async () => {
                        await apiFetch('/api/settings/layers', { method: 'POST', body: JSON.stringify({ role }) })
                        await load()
                      }}
                      style={{ paddingVertical: 6, paddingHorizontal: 12 }}
                    />
                  ) : !active ? (
                    <Button
                      title="Switch"
                      onPress={async () => {
                        await apiFetch(`/api/settings/layers/${role}/active`, { method: 'PUT', body: '{}' })
                        const me = await apiFetch('/api/auth/me')
                        if (accessToken && me.data) await saveSession(accessToken, me.data)
                        await load()
                      }}
                      style={{ paddingVertical: 6, paddingHorizontal: 12 }}
                    />
                  ) : (
                    <Badge label="Active" tone="green" />
                  )}
                </View>
              )
            })}
          </Card>
        )}

        {section === 'privacy' && (
          <Card style={{ gap: 6 }}>
            <Text style={styles.secTitle}>Discovery & Activity Privacy</Text>
            {[
              ['show_in_search', 'Show my profile in player search'],
              ['show_to_recruiters', 'Show my profile to scouts and clubs'],
              ['show_in_highlights', 'Show my profile in Highlights discovery'],
              ['show_location', 'Show my location'],
              ['show_age', 'Show my age'],
              ['show_height_weight', 'Show height and weight'],
              ['show_stats', 'Show season statistics'],
              ['show_club_history', 'Show club history'],
              ['show_saved_highlights', 'Show saved highlights'],
            ].map(([k, l]) => toggleRow(k, l))}
          </Card>
        )}

        {section === 'messaging' && (
          <Card style={{ gap: 6 }}>
            <Text style={styles.secTitle}>Messaging & Safety</Text>
            {[
              ['message_requests', 'Allow message requests'],
              ['require_message_approval', 'Require approval before new chats'],
              ['allow_trial_invites', 'Allow clubs to send trial invitations'],
              ['allow_highlight_requests', 'Allow scouts to request highlights'],
              ['filter_suspicious_messages', 'Filter suspicious messages'],
              ['hide_unsafe_links', 'Hide unsafe links'],
            ].map(([k, l]) => toggleRow(k, l))}
          </Card>
        )}

        {section === 'notifications' && (
          <Card style={{ gap: 6 }}>
            <Text style={styles.secTitle}>Notification Preferences</Text>
            {[
              ['notify_likes', 'Likes'],
              ['notify_comments', 'Comments'],
              ['notify_follows', 'New followers'],
              ['notify_messages', 'Messages'],
              ['notify_endorsements', 'Endorsements'],
              ['notify_shortlists', 'Shortlists'],
              ['notify_push_enabled', 'Push notifications'],
              ['notify_email_enabled', 'Email notifications'],
            ].map(([k, l]) => toggleRow(k, l))}
          </Card>
        )}

        {section === 'discovery' && (
          <Card style={{ gap: 6 }}>
            <Text style={styles.secTitle}>Location & Scout Discovery</Text>
            {[
              ['prioritize_local', 'Prioritise local football content'],
              ['show_country_content', 'Show content from my country'],
              ['show_africa_content', 'Show content from across Africa'],
              ['show_global_content', 'Show global football content'],
              ['discovery_verified_only', 'Verified players only'],
              ['discovery_highlights_only', 'Players with highlights only'],
            ].map(([k, l]) => toggleRow(k, l))}
          </Card>
        )}

        {section === 'content' && (
          <Card style={{ gap: 10 }}>
            <Text style={styles.secTitle}>Video & Content Types</Text>
            {[
              ['autoplay', 'Autoplay videos'],
              ['low_data_mode', 'Low data mode'],
              ['show_tactical_analysis', 'Show tactical analysis'],
              ['show_match_debates', 'Show match debates'],
              ['show_fan_polls', 'Show fan polls'],
              ['show_trial_opportunities', 'Show trial opportunities'],
              ['hide_sensitive_content', 'Hide sensitive content'],
            ].map(([k, l]) => toggleRow(k, l))}
            <Input label="Mute word or #hashtag" value={mutedWord} onChangeText={setMutedWord} placeholder="#clickbait" />
            <Button
              title="Add muted word"
              variant="secondary"
              onPress={async () => {
                if (!mutedWord.trim()) return
                const next = [...new Set([...(settings.muted_words || []), mutedWord.trim().toLowerCase()])]
                await apiFetch('/api/settings', { method: 'PUT', body: JSON.stringify({ muted_words: next }) })
                setSettings((s: any) => ({ ...s, muted_words: next }))
                setMutedWord('')
              }}
            />
          </Card>
        )}

        {section === 'security' && (
          <Card style={{ gap: 10 }}>
            <Text style={styles.secTitle}>Active Sessions</Text>
            {sessions.length ? sessions.map((s) => (
              <View key={s.id} style={styles.toggleRow}>
                <Text style={{ flex: 1 }}>{s.device || 'Device'}</Text>
                <Badge label={s.is_current ? 'Current' : 'Active'} tone="green" />
              </View>
            )) : <Text style={{ color: colors.textSecondary }}>No sessions recorded yet.</Text>}
          </Card>
        )}

        {section === 'blocked' && (
          <Card style={{ gap: 10 }}>
            <Text style={styles.secTitle}>Blocked Users</Text>
            {blocks.length ? blocks.map((b) => (
              <View key={b.blocked_id || b.id} style={styles.toggleRow}>
                <Text>@{b.blocked?.username || b.blocked_id}</Text>
                <Button
                  title="Unblock"
                  variant="secondary"
                  onPress={async () => {
                    await apiFetch(`/api/blocks/${b.blocked_id || b.id}`, { method: 'DELETE' })
                    await load()
                  }}
                  style={{ paddingVertical: 6, paddingHorizontal: 12 }}
                />
              </View>
            )) : <Text style={{ color: colors.textSecondary }}>No blocked accounts.</Text>}
          </Card>
        )}

        {section === 'verification' && (
          <Card style={{ gap: 8 }}>
            <Text style={styles.secTitle}>Verification Status</Text>
            <Badge label={user?.is_verified ? 'Verified' : 'Not Verified'} tone={user?.is_verified ? 'green' : 'amber'} />
            <Text style={{ color: colors.textSecondary }}>
              Get verified by a recognised club, academy, or submit official credentials.
            </Text>
          </Card>
        )}

        {section === 'data' && (
          <Card style={{ gap: 10 }}>
            <Text style={styles.secTitle}>History & Data</Text>
            <Button title="Clear search history" variant="secondary" onPress={() => apiFetch('/api/account-data/history/search', { method: 'DELETE' }).then(() => setNotice('Search history cleared.'))} />
            <Button title="Clear watch history" variant="secondary" onPress={() => apiFetch('/api/account-data/history/watch', { method: 'DELETE' }).then(() => setNotice('Watch history cleared.'))} />
          </Card>
        )}

        {section === 'billing' && (
          <Card style={{ gap: 10 }}>
            <Text style={styles.secTitle}>Plans & Premium</Text>
            {['Player Boost', 'Scout Pro', 'Club Pro', 'Fan Premium'].map((p) => (
              <View key={p} style={styles.toggleRow}>
                <Text style={{ fontWeight: '600' }}>{p}</Text>
                <Badge label={plans.some((pl) => pl.available || pl.configured) ? 'Available' : 'Coming soon'} />
              </View>
            ))}
          </Card>
        )}

        {section === 'help' && (
          <Card style={{ gap: 12 }}>
            <Text style={styles.secTitle}>Contact Support</Text>
            <Input label="Subject" value={subject} onChangeText={setSubject} placeholder="How can we help?" />
            <Input label="Message" value={message} onChangeText={setMessage} multiline placeholder="Describe your issue..." />
            <Button
              title="Submit Ticket"
              onPress={async () => {
                if (!subject.trim() || !message.trim()) return
                await apiFetch('/api/support/tickets', { method: 'POST', body: JSON.stringify({ category: 'account', subject, message }) })
                setSubject(''); setMessage(''); setNotice('Support ticket submitted.')
                await load()
              }}
            />
            {tickets.map((t) => (
              <Text key={t.id} style={{ color: colors.textSecondary, fontSize: 12 }}>• {t.subject} ({t.status})</Text>
            ))}
          </Card>
        )}

        {section === 'deactivate' && (
          <Card style={{ gap: 12 }}>
            <Button
              title="Sign out"
              variant="secondary"
              onPress={async () => {
                await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => {})
                await clearSession()
                router.replace('/(auth)/welcome')
              }}
            />
            <Button
              title="Deactivate Account"
              variant="danger"
              onPress={() => {
                Alert.alert('Deactivate account?', 'Your profile will be hidden until reactivated.', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Deactivate',
                    style: 'destructive',
                    onPress: async () => {
                      await apiFetch('/api/settings/deactivate', { method: 'POST', body: '{}' }).catch(() => {})
                      await clearSession()
                      router.replace('/(auth)/welcome')
                    },
                  },
                ])
              }}
            />
          </Card>
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: 14 },
  secTitle: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 4 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9', gap: 12 },
  err: { color: colors.danger, backgroundColor: colors.dangerSoft, padding: 10, borderRadius: 10 },
  ok: { color: colors.green, backgroundColor: colors.greenSoft, padding: 10, borderRadius: 10 },
})
