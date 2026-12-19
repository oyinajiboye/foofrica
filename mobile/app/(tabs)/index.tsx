import { useCallback, useEffect, useState } from 'react'
import { FlatList, Image, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useAuth } from '../../src/context/AuthContext'
import { Button, Card, EmptyState, LoadingState, Screen } from '../../src/components/ui'
import { PostCard } from '../../src/components/PostCard'
import { colors, radii, spacing } from '../../src/theme/tokens'

const FEED_TABS = [
  ['for_you', 'For You'],
  ['following', 'Following'],
  ['trending', 'Trending'],
  ['discover', 'Discover'],
  ['match_day', 'Match Day'],
]

export default function HomeFeedScreen() {
  const { user, accessToken, apiFetch } = useAuth()
  const [tab, setTab] = useState('for_you')
  const [posts, setPosts] = useState<any[]>([])
  const [highlights, setHighlights] = useState<any[]>([])
  const [threads, setThreads] = useState<any[]>([])
  const [composer, setComposer] = useState('')
  const [analysisTitle, setAnalysisTitle] = useState('')
  const [isAnalysis, setIsAnalysis] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [unreadNotifs, setUnreadNotifs] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!accessToken) return
    const endpoint =
      tab === 'following'
        ? '/api/feed/following'
        : tab === 'trending'
          ? '/api/feed/trending'
          : tab === 'discover'
            ? '/api/feed/discover'
            : '/api/feed'

    try {
      const [fRes, hRes, mRes, nRes] = await Promise.all([
        tab === 'match_day' ? Promise.resolve({ data: { data: [] } }) : apiFetch(`${endpoint}?limit=25`).catch(() => ({ data: { data: [] } })),
        apiFetch('/api/feed/highlights?limit=10').catch(() => ({ data: [] })),
        tab === 'match_day' ? apiFetch('/api/match-threads').catch(() => ({ data: { data: [] } })) : Promise.resolve({ data: { data: [] } }),
        apiFetch('/api/notifications?page=1&limit=1').catch(() => ({ data: { unread_count: 0 } })),
      ])

      setPosts(fRes.data?.data || fRes.data || [])
      setHighlights(hRes.data || [])
      setThreads(mRes.data?.data || [])
      setUnreadNotifs(Number(nRes.data?.unread_count || 0))
    } finally {
      setLoading(false)
    }
  }, [accessToken, apiFetch, tab])

  useEffect(() => {
    load()
  }, [load])

  const onRefresh = async () => {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }

  const submitPost = async () => {
    if (!composer.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      await apiFetch('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          post_type: 'text',
          content: composer.trim(),
          ...(isAnalysis && analysisTitle.trim()
            ? { analysis_meta: { match_title: analysisTitle.trim(), analysis_type: 'tactical' } }
            : {}),
        }),
      })
      setComposer('')
      setAnalysisTitle('')
      setIsAnalysis(false)
      await load()
    } catch (e: any) {
      setError(e?.message || 'Unable to publish post right now.')
    } finally {
      setBusy(false)
    }
  }

  const react = async (post: any, kind: 'like' | 'repost') => {
    const flag = kind === 'like' ? 'is_liked' : 'is_reposted'
    const countKey = kind === 'like' ? 'likes_count' : 'reposts_count'
    const active = !!post[flag]
    setPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, [flag]: !active, [countKey]: Math.max(0, (p[countKey] || 0) + (active ? -1 : 1)) } : p))
    )
    await apiFetch(`/api/posts/${post.id}/${kind}`, { method: active ? 'DELETE' : 'POST', body: '{}' }).catch(() => {})
  }

  const toggleSave = async (post: any) => {
    const active = !!post.is_bookmarked
    setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, is_bookmarked: !active } : p)))
    await apiFetch(`/api/bookmarks/${post.id}`, { method: active ? 'DELETE' : 'POST', body: '{}' }).catch(() => {})
  }

  return (
    <Screen edges={['top']}>
      <View style={styles.header}>
        <Image source={require('../../assets/logo-landscape-color.png')} style={{ width: 112, height: 34 }} resizeMode="contain" />
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <TouchableOpacity onPress={() => router.push('/communities')} accessibilityLabel="Communities">
            <Ionicons name="people-outline" size={23} color={colors.text} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push('/opportunities')} accessibilityLabel="Opportunities">
            <Ionicons name="briefcase-outline" size={22} color={colors.text} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push('/notifications')} accessibilityLabel="Notifications" style={{ position: 'relative' }}>
            <Ionicons name="notifications-outline" size={23} color={colors.text} />
            {unreadNotifs > 0 && (
              <View style={styles.notifBadge}>
                <Text style={styles.notifBadgeText}>{unreadNotifs > 9 ? '9+' : unreadNotifs}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabsRow} contentContainerStyle={{ paddingHorizontal: 16, gap: 18 }}>
        {FEED_TABS.map(([key, label]) => (
          <TouchableOpacity key={key} onPress={() => setTab(key)} style={[styles.tabBtn, tab === key && styles.tabBtnActive]}>
            <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <FlatList
        data={tab === 'match_day' ? threads : posts}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.green} />}
        contentContainerStyle={{ padding: spacing.lg, gap: 14 }}
        ListHeaderComponent={
          <View style={{ gap: 14 }}>
            {!!error && <Text style={{ color: colors.danger, backgroundColor: colors.dangerSoft, padding: 10, borderRadius: 10 }}>{error}</Text>}
            <Card style={{ gap: 10 }}>
              <TextInput
                placeholder="Share a football update, tactical take, or trial news..."
                placeholderTextColor={colors.textMuted}
                value={composer}
                onChangeText={setComposer}
                multiline
                style={styles.composer}
              />
              {isAnalysis && (
                <TextInput
                  placeholder="Match title (e.g. Nigeria vs Ghana)"
                  placeholderTextColor={colors.textMuted}
                  value={analysisTitle}
                  onChangeText={setAnalysisTitle}
                  style={styles.analysisInput}
                />
              )}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TouchableOpacity style={styles.pillBtn} onPress={() => router.push('/upload-highlight')}>
                    <Ionicons name="videocam-outline" size={16} color={colors.green} />
                    <Text style={{ color: colors.green, fontSize: 12, fontWeight: '600' }}>Video</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.pillBtn} onPress={() => setIsAnalysis((v) => !v)}>
                    <Ionicons name="analytics-outline" size={16} color={colors.green} />
                    <Text style={{ color: colors.green, fontSize: 12, fontWeight: '600' }}>Analysis</Text>
                  </TouchableOpacity>
                </View>
                <Button title="Post" onPress={submitPost} disabled={!composer.trim()} loading={busy} style={{ paddingVertical: 8, paddingHorizontal: 16 }} />
              </View>
            </Card>

            {highlights.length > 0 && (
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontWeight: '700', fontSize: 16, color: colors.text }}>Highlights</Text>
                  <TouchableOpacity onPress={() => router.push('/(tabs)/highlights')}>
                    <Text style={{ color: colors.green, fontWeight: '600', fontSize: 13 }}>Watch all</Text>
                  </TouchableOpacity>
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                  {highlights.slice(0, 6).map((h) => (
                    <TouchableOpacity key={h.id} style={styles.hlThumb} onPress={() => router.push(`/(tabs)/highlights?post=${h.id}`)}>
                      {h.video?.thumbnail_url ? <Image source={{ uri: h.video.thumbnail_url }} style={StyleSheet.absoluteFill} /> : null}
                      <View style={styles.hlOverlay}>
                        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }} numberOfLines={1}>{h.author?.display_name || 'Highlight'}</Text>
                        <Text style={{ color: '#E2E8F0', fontSize: 11 }}>{h.video?.position_played || 'Clip'}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}

            {user?.user_type === 'player' && (
              <Card style={{ backgroundColor: colors.greenSoft, borderColor: '#CBE6CE', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={{ fontWeight: '700', color: colors.green }}>Upload your highlight reel</Text>
                  <Text style={{ fontSize: 12, color: colors.textSecondary }}>Show scouts and coaches what you can do.</Text>
                </View>
                <Button title="Upload" onPress={() => router.push('/upload-highlight')} style={{ paddingVertical: 8, paddingHorizontal: 14 }} />
              </Card>
            )}
          </View>
        }
        renderItem={({ item }) =>
          tab === 'match_day' ? (
            <Card style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontWeight: '700', fontSize: 15 }}>{item.home_team} vs {item.away_team}</Text>
                <Text style={{ color: colors.green, fontWeight: '700', fontSize: 12 }}>{item.status?.toUpperCase()}</Text>
              </View>
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{item.competition}</Text>
              {item.post?.id && (
                <TouchableOpacity onPress={() => router.push(`/post/${item.post.id}`)}>
                  <Text style={{ color: colors.green, fontWeight: '600', marginTop: 4 }}>Join live match thread →</Text>
                </TouchableOpacity>
              )}
            </Card>
          ) : (
            <PostCard post={item} onLike={(p) => react(p, 'like')} onRepost={(p) => react(p, 'repost')} onSave={toggleSave} />
          )
        }
        ListEmptyComponent={loading ? <LoadingState /> : <EmptyState title="No posts yet" subtitle="Pull down to refresh or follow players and communities." />}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tabsRow: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border, maxHeight: 46 },
  tabBtn: { paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabBtnActive: { borderBottomColor: colors.yellow },
  tabText: { fontSize: 14, color: colors.textSecondary, fontWeight: '500' },
  tabTextActive: { color: colors.green, fontWeight: '700' },
  composer: { fontSize: 14, minHeight: 54, color: colors.text },
  analysisInput: { borderWidth: 1, borderColor: colors.border, borderRadius: radii.sm, padding: 8, fontSize: 13 },
  pillBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.greenSoft, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.pill },
  hlThumb: { width: 118, height: 164, borderRadius: radii.md, backgroundColor: colors.dark, overflow: 'hidden', justifyContent: 'flex-end' },
  hlOverlay: { padding: 8, backgroundColor: 'rgba(0,0,0,0.55)' },
  notifBadge: { position: 'absolute', top: -4, right: -6, backgroundColor: colors.danger, borderRadius: 999, minWidth: 16, height: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  notifBadgeText: { color: '#fff', fontSize: 9, fontWeight: '700' },
})
