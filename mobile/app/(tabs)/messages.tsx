import { useCallback, useEffect, useState } from 'react'
import { FlatList, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { router } from 'expo-router'
import { useAuth } from '../../src/context/AuthContext'
import { Avatar, Badge, Card, EmptyState, LoadingState, Screen, TopBar } from '../../src/components/ui'
import { colors, radii, spacing } from '../../src/theme/tokens'

export default function MessagesInboxScreen() {
  const { apiFetch } = useAuth()
  const [filter, setFilter] = useState<'all' | 'unread' | 'requests'>('all')
  const [query, setQuery] = useState('')
  const [conversations, setConversations] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    try {
      const r = await apiFetch('/api/messages/conversations?limit=100').catch(() => ({ data: { data: [] } }))
      setConversations(r.data?.data || [])
    } finally {
      setLoading(false)
    }
  }, [apiFetch])

  useEffect(() => {
    load()
  }, [load])

  const filtered = conversations.filter((c) => {
    if (filter === 'unread' && !(c.unread_count > 0)) return false
    if (filter === 'requests' && c.request_status !== 'pending') return false
    return `${c.other_participant?.display_name || ''} ${c.last_message || ''}`.toLowerCase().includes(query.toLowerCase())
  })

  return (
    <Screen edges={['top']}>
      <TopBar title="Messages" back={false} />
      <View style={styles.controls}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search conversations"
          placeholderTextColor={colors.textMuted}
          style={styles.search}
        />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['all', 'unread', 'requests'] as const).map((f) => (
            <TouchableOpacity key={f} onPress={() => setFilter(f)} style={[styles.chip, filter === f && styles.chipActive]}>
              <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>{f}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false) }} />}
        contentContainerStyle={{ padding: spacing.lg, gap: 10 }}
        renderItem={({ item }) => {
          const other = item.other_participant || {}
          return (
            <Card>
              <TouchableOpacity style={styles.row} onPress={() => router.push(`/messages/${item.id}`)}>
                <Avatar uri={other.avatar_url} name={other.display_name} size={46} />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={{ fontWeight: '700', fontSize: 15, color: colors.text, flexShrink: 1 }} numberOfLines={1}>{other.display_name || 'Member'}</Text>
                    <Badge label={other.user_type || 'user'} />
                  </View>
                  <Text style={{ color: colors.textSecondary, fontSize: 13 }} numberOfLines={1}>
                    {item.last_message || 'Start the conversation'}
                  </Text>
                </View>
                {item.unread_count > 0 && (
                  <View style={styles.unread}>
                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{item.unread_count}</Text>
                  </View>
                )}
              </TouchableOpacity>
            </Card>
          )
        }}
        ListEmptyComponent={loading ? <LoadingState /> : <EmptyState title="No conversations" subtitle="Message players, clubs, or scouts from their profiles." />}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  controls: { padding: spacing.lg, gap: 10, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  search: { backgroundColor: colors.surfaceMuted, borderRadius: radii.pill, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14, color: colors.text },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.green, borderColor: colors.green },
  chipText: { fontSize: 12, color: colors.text, textTransform: 'capitalize' },
  chipTextActive: { color: '#fff', fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  unread: { backgroundColor: colors.green, borderRadius: 999, minWidth: 22, height: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
})
