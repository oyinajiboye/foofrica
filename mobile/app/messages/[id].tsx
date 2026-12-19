import { useCallback, useEffect, useState } from 'react'
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useAuth } from '../../src/context/AuthContext'
import { Badge, Button, Card, LoadingState, Screen, TopBar } from '../../src/components/ui'
import { colors, radii, spacing } from '../../src/theme/tokens'

export default function ChatThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { user, apiFetch } = useAuth()
  const [messages, setMessages] = useState<any[]>([])
  const [invitations, setInvitations] = useState<Record<string, any>>({})
  const [otherName, setOtherName] = useState('Conversation')
  const [loading, setLoading] = useState(true)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!id) return
    try {
      const r = await apiFetch(`/api/messages/conversations/${id}?page=1&limit=50`).catch(() => ({ data: { data: [] } }))
      const list = r.data?.data || []
      setMessages(list)
      const incoming = list.find((m: any) => m.sender_id !== user?.id && m.sender?.display_name)
      if (incoming?.sender?.display_name) setOtherName(incoming.sender.display_name)
      const invIds = [...new Set(list.filter((m: any) => m.kind === 'trial_invitation').map((m: any) => m.payload?.invitation_id || m.payload?.trial_invitation_id).filter(Boolean))]
      if (invIds.length) {
        const entries = await Promise.all(
          invIds.map((invId: any) => apiFetch(`/api/messages/invitations/${invId}`).then((res) => [invId, res.data]).catch(() => [invId, null]))
        )
        setInvitations((prev) => ({ ...prev, ...Object.fromEntries(entries.filter(([, v]) => v)) }))
      }
    } finally {
      setLoading(false)
    }
  }, [apiFetch, id, user?.id])

  useEffect(() => {
    load()
    const timer = setInterval(load, 5000)
    return () => clearInterval(timer)
  }, [load])

  const send = async () => {
    if (!text.trim() || busy || !id) return
    setBusy(true)
    try {
      await apiFetch(`/api/messages/conversations/${id}`, { method: 'POST', body: JSON.stringify({ content: text.trim() }) })
      setText('')
      await load()
    } finally {
      setBusy(false)
    }
  }

  const respondInvite = async (invId: string, status: 'accepted' | 'declined') => {
    await apiFetch(`/api/messages/invitations/${invId}`, { method: 'PUT', body: JSON.stringify({ status }) })
    await load()
  }

  return (
    <Screen>
      <TopBar title={otherName} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {loading && !messages.length ? <LoadingState /> : (
        <FlatList
          data={messages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: spacing.lg, gap: 10 }}
          renderItem={({ item }) => {
            const own = item.sender_id === user?.id
            const invKey = item.payload?.invitation_id || item.payload?.trial_invitation_id
            const inv = item.kind === 'trial_invitation' ? invitations[invKey] : null
            if (item.kind === 'trial_invitation') {
              const card = inv || item.payload || {}
              return (
                <Card style={{ gap: 6, borderColor: '#CBE6CE' }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontWeight: '700', color: colors.green }}>Trial Invitation</Text>
                    <Badge label={inv?.status || 'pending'} tone="green" />
                  </View>
                  <Text style={{ fontWeight: '700', fontSize: 15, color: colors.text }}>{card.title || 'Trial Invitation'}</Text>
                  {!!card.location && <Text style={{ color: colors.textSecondary, fontSize: 12 }}>📍 {card.location}</Text>}
                  {!!inv?.starts_at && <Text style={{ color: colors.textSecondary, fontSize: 12 }}>📅 {new Date(inv.starts_at).toLocaleString()}</Text>}
                  {!!(inv?.details || item.content) && <Text style={{ color: colors.text, fontSize: 12 }}>{inv?.details || item.content}</Text>}
                  {inv?.status === 'pending' && inv?.recipient_id === user?.id && (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                      <Button title="Accept" onPress={() => respondInvite(inv.id, 'accepted')} style={{ flex: 1, paddingVertical: 8 }} />
                      <Button title="Decline" variant="secondary" onPress={() => respondInvite(inv.id, 'declined')} style={{ flex: 1, paddingVertical: 8 }} />
                    </View>
                  )}
                </Card>
              )
            }
            return (
              <View style={[styles.bubble, own ? styles.bubbleOwn : styles.bubbleOther]}>
                <Text style={{ color: own ? '#fff' : colors.text }}>{item.content}</Text>
                <Text style={{ fontSize: 10, color: own ? '#DCFCE7' : colors.textMuted, marginTop: 4 }}>
                  {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </Text>
              </View>
            )
          }}
        />
        )}

        <View style={styles.quickRow}>
          <TouchableOpacity style={styles.quickChip} onPress={() => setText(`Check out my Footfrica profile: @${user?.username}`)}>
            <Text style={styles.quickText}>Share Profile</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.quickChip} onPress={() => router.push('/upload-highlight')}>
            <Text style={styles.quickText}>Share Highlight</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.quickChip} onPress={() => router.push('/opportunities')}>
            <Text style={styles.quickText}>See Trials</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.compose}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Write a message..."
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />
          <TouchableOpacity onPress={send} disabled={busy || !text.trim()} style={[styles.sendBtn, (busy || !text.trim()) && { opacity: 0.45 }]}>
            <Ionicons name="send" size={18} color="#fff" />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  bubble: { maxWidth: '80%', padding: 12, borderRadius: 16 },
  bubbleOwn: { alignSelf: 'flex-end', backgroundColor: colors.green },
  bubbleOther: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  quickRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  quickChip: { backgroundColor: colors.greenSoft, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radii.pill },
  quickText: { fontSize: 12, fontWeight: '600', color: colors.green },
  compose: { flexDirection: 'row', gap: 8, padding: 12, backgroundColor: colors.surface, alignItems: 'center' },
  input: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14, color: colors.text },
  sendBtn: { backgroundColor: colors.green, width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
})
