import { useCallback, useEffect, useState } from 'react'
import { FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { router } from 'expo-router'
import { useAuth } from '../src/context/AuthContext'
import { Avatar, Badge, Button, Card, EmptyState, LoadingState, Screen, TopBar } from '../src/components/ui'
import { colors, spacing } from '../src/theme/tokens'

const TYPE_LABELS: Record<string, string> = {
  like: 'liked your post',
  comment: 'commented on your post',
  follow: 'started following you',
  repost: 'reposted your post',
  mention: 'mentioned you',
  endorsement: 'endorsed your skill',
  highlight_like: 'liked your highlight',
  highlight_comment: 'commented on your highlight',
  trial_invitation: 'invited you to a trial',
  trial_reply: 'replied to your trial invitation',
  opportunity: 'published a matching opportunity',
  application: 'updated an application',
  message: 'sent you a message',
}

export default function NotificationsScreen() {
  const { apiFetch } = useAuth()
  const [items, setItems] = useState<any[]>([])
  const [unread, setUnread] = useState(0)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    try {
      const r = await apiFetch('/api/notifications?page=1&limit=40').catch(() => ({ data: { data: [], unread_count: 0 } }))
      setItems(r.data?.data || [])
      setUnread(r.data?.unread_count || 0)
    } finally {
      setLoading(false)
    }
  }, [apiFetch])

  useEffect(() => {
    load()
  }, [load])

  const markAll = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'PUT', body: '{}' }).catch(() => {})
    await load()
  }

  return (
    <Screen>
      <TopBar
        title="Notifications"
        right={<Button title="Mark all" variant="ghost" onPress={markAll} style={{ paddingVertical: 6, paddingHorizontal: 8 }} />}
      />
      <View style={styles.summary}>
        <Badge label={`${unread} unread`} tone="green" />
      </View>
      <FlatList
        data={items}
        keyExtractor={(n) => n.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false) }} tintColor={colors.green} />}
        contentContainerStyle={{ padding: spacing.lg, gap: 10 }}
        renderItem={({ item }) => (
          <Card style={!item.read_at ? { backgroundColor: colors.amberSoft } : undefined}>
            <TouchableOpacity
              style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}
              onPress={() => {
                apiFetch(`/api/notifications/${item.id}/read`, { method: 'PUT', body: '{}' }).catch(() => {})
                if (item.entity_type === 'post') router.push(`/post/${item.entity_id}`)
                else if (['message', 'trial_invitation', 'trial_reply'].includes(item.type)) router.push('/(tabs)/messages')
                else if (['opportunity', 'application'].includes(item.type)) router.push('/opportunities')
                else if (item.actor?.username) router.push(`/profile/${item.actor.username}`)
              }}
            >
              <Avatar uri={item.actor?.avatar_url} name={item.actor?.display_name || 'F'} size={42} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: colors.text }}>
                  {item.actor?.display_name || 'Footfrica'}{' '}
                  <Text style={{ fontWeight: '400' }}>{TYPE_LABELS[item.type] || String(item.type).replaceAll('_', ' ')}</Text>
                </Text>
                <Text style={{ fontSize: 11, color: colors.textSecondary, marginTop: 2 }}>
                  {new Date(item.created_at).toLocaleString()}
                </Text>
              </View>
            </TouchableOpacity>
          </Card>
        )}
        ListEmptyComponent={loading ? <LoadingState /> : <EmptyState title="No notifications yet" subtitle="Your football updates will appear here." />}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  summary: { paddingHorizontal: spacing.lg, paddingVertical: 10, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
})
