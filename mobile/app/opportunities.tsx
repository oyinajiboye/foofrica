import { useCallback, useEffect, useState } from 'react'
import { FlatList, RefreshControl, Text, View } from 'react-native'
import { useAuth } from '../src/context/AuthContext'
import { Badge, Button, Card, EmptyState, LoadingState, Screen, TopBar } from '../src/components/ui'
import { colors, spacing } from '../src/theme/tokens'

export default function OpportunitiesScreen() {
  const { apiFetch, user } = useAuth()
  const [items, setItems] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    try {
      const r = await apiFetch('/api/recruitment/opportunities').catch(() => ({ data: [] }))
      setItems(r.data || [])
    } finally {
      setLoading(false)
    }
  }, [apiFetch])

  useEffect(() => {
    load()
  }, [load])

  const apply = async (id: string) => {
    try {
      await apiFetch(`/api/recruitment/opportunities/${id}/apply`, { method: 'POST', body: JSON.stringify({ cover_note: 'Interested in this trial.' }) })
      setNotice('Application submitted!')
    } catch (e: any) {
      setNotice(e.message)
    }
  }

  return (
    <Screen>
      <TopBar title="Trials & Opportunities" />
      {!!notice && <Text style={{ padding: 12, backgroundColor: colors.greenSoft, color: colors.green }}>{notice}</Text>}
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false) }} tintColor={colors.green} />}
        contentContainerStyle={{ padding: spacing.lg, gap: 12 }}
        renderItem={({ item }) => (
          <Card style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <Text style={{ fontWeight: '700', fontSize: 16, color: colors.text, flex: 1 }}>{item.title}</Text>
              <Badge label={item.status} tone="green" />
            </View>
            <Text style={{ color: colors.textSecondary }}>{item.club?.display_name} · {item.city}, {item.country}</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              Ages {item.min_age}–{item.max_age}
              {item.deadline ? ` · Deadline ${new Date(item.deadline).toLocaleDateString()}` : ''}
            </Text>
            {user?.user_type === 'player' && <Button title="Apply" onPress={() => apply(item.id)} style={{ marginTop: 6, paddingVertical: 9 }} />}
          </Card>
        )}
        ListEmptyComponent={loading ? <LoadingState /> : <EmptyState title="No open trials right now" subtitle="Check back soon for verified club trials." />}
      />
    </Screen>
  )
}
