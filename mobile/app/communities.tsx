import { useCallback, useEffect, useState } from 'react'
import { FlatList, RefreshControl, Text, View } from 'react-native'
import { useAuth } from '../src/context/AuthContext'
import { Badge, Button, Card, EmptyState, LoadingState, Screen, TopBar } from '../src/components/ui'
import { colors, spacing } from '../src/theme/tokens'

export default function CommunitiesScreen() {
  const { apiFetch } = useAuth()
  const [communities, setCommunities] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    try {
      const r = await apiFetch('/api/communities').catch(() => ({ data: { data: [] } }))
      setCommunities(r.data?.data || [])
    } finally {
      setLoading(false)
    }
  }, [apiFetch])

  useEffect(() => {
    load()
  }, [load])

  const toggleJoin = async (c: any) => {
    await apiFetch(`/api/communities/${c.id}/join`, { method: c.is_joined ? 'DELETE' : 'POST', body: '{}' }).catch(() => {})
    await load()
  }

  return (
    <Screen>
      <TopBar title="Fan Communities" />
      <FlatList
        data={communities}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false) }} tintColor={colors.green} />}
        contentContainerStyle={{ padding: spacing.lg, gap: 12 }}
        renderItem={({ item }) => {
          const count = item.member_count || 1
          return (
            <Card style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <Text style={{ fontWeight: '700', fontSize: 16, color: colors.text, flex: 1 }}>{item.name}</Text>
                <Badge label={item.category} tone="green" />
              </View>
              <Text style={{ color: colors.textSecondary }}>{item.description || 'Football discussion group'}</Text>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{count} {count === 1 ? 'member' : 'members'}</Text>
                <Button title={item.is_joined ? 'Joined' : 'Join'} variant={item.is_joined ? 'secondary' : 'primary'} onPress={() => toggleJoin(item)} style={{ paddingVertical: 8, paddingHorizontal: 16 }} />
              </View>
            </Card>
          )
        }}
        ListEmptyComponent={loading ? <LoadingState /> : <EmptyState title="No communities yet" subtitle="Join football talks and tactical groups." />}
      />
    </Screen>
  )
}
