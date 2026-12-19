import { useCallback, useEffect, useState } from 'react'
import { FlatList, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useAuth } from '../../src/context/AuthContext'
import { Avatar, Badge, Card, EmptyState, LoadingState, Screen } from '../../src/components/ui'
import { colors, radii, spacing } from '../../src/theme/tokens'

const CATEGORIES = ['All', 'Players', 'Clubs', 'Scouts', 'Coaches', 'Posts']
const POSITIONS = ['', 'GK', 'CB', 'LB', 'RB', 'CDM', 'CM', 'CAM', 'LW', 'RW', 'ST']

export default function SearchScreen() {
  const { apiFetch } = useAuth()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('Players')
  const [position, setPosition] = useState('')
  const [verifiedOnly, setVerifiedOnly] = useState(false)
  const [results, setResults] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  const search = useCallback(async () => {
    setLoading(true)
    try {
      if (category === 'Players') {
        const qs = new URLSearchParams({ role: 'player', limit: '25' })
        if (query.trim()) qs.set('q', query.trim())
        if (position) qs.set('position', position)
        const r = await apiFetch(`/api/directory?${qs.toString()}`)
        const rows = r.data?.data || r.data || []
        setResults(verifiedOnly ? rows.filter((p: any) => p.is_verified) : rows)
      } else if (category === 'Posts') {
        const r = await apiFetch(`/api/search/posts?q=${encodeURIComponent(query.trim())}`)
        setResults(r.data?.data || r.data || [])
      } else {
        const r = await apiFetch(`/api/search/profiles?q=${encodeURIComponent(query.trim())}&limit=25`)
        const rows = r.data || []
        if (category === 'All') setResults(rows)
        else setResults(rows.filter((p: any) => p.user_type === category.slice(0, -1).toLowerCase() || (category === 'Coaches' && p.user_type === 'coach')))
      }
    } catch {
      setResults([])
    } finally {
      setLoading(false)
    }
  }, [apiFetch, query, category, position, verifiedOnly])

  useEffect(() => {
    const t = setTimeout(search, 250)
    return () => clearTimeout(t)
  }, [search])

  return (
    <Screen edges={['top']}>
      <View style={styles.searchBarWrap}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={colors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search players, clubs, topics..."
            placeholderTextColor={colors.textMuted}
            style={{ flex: 1, fontSize: 15, color: colors.text }}
          />
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catRow} contentContainerStyle={{ paddingHorizontal: 16, gap: 16 }}>
        {CATEGORIES.map((c) => (
          <TouchableOpacity key={c} onPress={() => setCategory(c)} style={[styles.catBtn, category === c && styles.catBtnActive]}>
            <Text style={[styles.catText, category === c && styles.catTextActive]}>{c}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {category === 'Players' && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 48 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, alignItems: 'center' }}>
          <TouchableOpacity onPress={() => setVerifiedOnly((v) => !v)} style={[styles.chip, verifiedOnly && styles.chipActive]}>
            <Text style={[styles.chipText, verifiedOnly && styles.chipTextActive]}>Verified</Text>
          </TouchableOpacity>
          {POSITIONS.filter(Boolean).map((pos) => (
            <TouchableOpacity key={pos} onPress={() => setPosition(position === pos ? '' : pos)} style={[styles.chip, position === pos && styles.chipActive]}>
              <Text style={[styles.chipText, position === pos && styles.chipTextActive]}>{pos}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      <FlatList
        data={results}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: spacing.lg, gap: 10 }}
        renderItem={({ item }) =>
          category === 'Posts' ? (
            <Card>
              <TouchableOpacity onPress={() => router.push(`/post/${item.id}`)}>
                <Text style={{ fontWeight: '700', color: colors.text }}>{item.author?.display_name || 'Post'}</Text>
                <Text style={{ color: colors.textSecondary, marginTop: 4 }}>{item.content}</Text>
              </TouchableOpacity>
            </Card>
          ) : (
            <Card>
              <TouchableOpacity style={styles.row} onPress={() => router.push(`/profile/${item.username}`)}>
                <Avatar uri={item.avatar_url} name={item.display_name} size={46} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={{ fontWeight: '700', fontSize: 15, color: colors.text }}>{item.display_name}</Text>
                    {item.is_verified && <Ionicons name="checkmark-circle" size={15} color={colors.green} />}
                  </View>
                  <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                    @{item.username} · {item.user_type}{item.location ? ` · ${item.location}` : ''}
                  </Text>
                  {item.player_profile?.primary_position && (
                    <View style={{ marginTop: 6, flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                      <Badge label={`${item.player_profile.primary_position}${item.player_profile.dominant_foot ? ` · ${item.player_profile.dominant_foot} foot` : ''}`} tone="green" />
                      {item.player_profile.appearances !== undefined && (
                        <Text style={{ fontSize: 12, color: colors.textSecondary }}>
                          {item.player_profile.appearances} apps · {item.player_profile.goals ?? 0}G · {item.player_profile.assists ?? 0}A
                        </Text>
                      )}
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            </Card>
          )
        }
        ListEmptyComponent={loading ? <LoadingState /> : <EmptyState title="No results found" subtitle="Try another position, location, or keyword." />}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  searchBarWrap: { padding: spacing.lg, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surfaceMuted, borderRadius: radii.pill, paddingHorizontal: 14, paddingVertical: 10 },
  catRow: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border, maxHeight: 46 },
  catBtn: { paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  catBtnActive: { borderBottomColor: colors.yellow },
  catText: { color: colors.textSecondary, fontWeight: '500' },
  catTextActive: { color: colors.green, fontWeight: '700' },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipActive: { backgroundColor: colors.green, borderColor: colors.green },
  chipText: { fontSize: 12, color: colors.text },
  chipTextActive: { color: '#fff', fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
})
