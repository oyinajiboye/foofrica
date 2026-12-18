import { useCallback, useEffect, useState } from 'react'
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { router } from 'expo-router'
import { useAuth } from '../src/context/AuthContext'
import { Avatar, Badge, Button, Card, EmptyState, Screen, TopBar } from '../src/components/ui'
import { colors, spacing } from '../src/theme/tokens'

export default function NotificationsScreen() {
  const { apiFetch } = useAuth()
  const [items, setItems] = useState<any[]>([])
  const [unread, setUnread] = useState(0)

  const load = useCallback(async () => {
    const r = await apiFetch('/api/notifications?page=1&limit=40').catch(() => ({ data: { data: [], unread_count: 0 } }))
    setItems(r.data?.data || [])
    setUnread(r.data?.unread_count || 0)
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
        contentContainerStyle={{ padding: spacing.lg, gap: 10 }}
        renderItem={({ item }) => (
          <Card style={!item.read_at ? { backgroundColor: colors.amberSoft } : undefined}>
            <TouchableOpacity
              style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}
              onPress={() => {
                apiFetch(`/api/notifications/${item.id}/read`, { method: 'PUT', body: '{}' }).catch(() => {})
                if (item.entity_type === 'post') router.push(`/post/${item.entity_id}`)
                else if (item.actor?.username) router.push(`/profile/${item.actor.username}`)
              }}
            >
              <Avatar uri={item.actor?.avatar_url} name={item.actor?.display_name || 'F'} size={42} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: colors.text }}>
                  {item.actor?.display_name || 'Footfrica'}{' '}
                  <Text style={{ fontWeight: '400' }}>{String(item.type).replaceAll('_', ' ')}</Text>
                </Text>
                <Text style={{ fontSize: 11, color: colors.textSecondary, marginTop: 2 }}>
                  {new Date(item.created_at).toLocaleString()}
                </Text>
              </View>
            </TouchableOpacity>
          </Card>
        )}
        ListEmptyComponent={<EmptyState title="No notifications yet" subtitle="Your football updates will appear here." />}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  summary: { paddingHorizontal: spacing.lg, paddingVertical: 10, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
})
