import { useCallback, useEffect, useState } from 'react'
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { useAuth } from '../../src/context/AuthContext'
import { Button, Card, EmptyState, LoadingState, Screen, TopBar } from '../../src/components/ui'
import { PostCard } from '../../src/components/PostCard'
import { colors, spacing } from '../../src/theme/tokens'

export default function PostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { apiFetch, user } = useAuth()
  const [post, setPost] = useState<any>(null)
  const [comments, setComments] = useState<any[]>([])
  const [loaded, setLoaded] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!id) return
    try {
      const [p, c] = await Promise.all([
        apiFetch(`/api/posts/${id}`).catch(() => ({ data: null })),
        apiFetch(`/api/posts/${id}/comments?limit=50`).catch(() => ({ data: { data: [] } })),
      ])
      setPost(p.data)
      setComments(c.data?.data || [])
    } finally {
      setLoaded(true)
    }
  }, [apiFetch, id])

  useEffect(() => {
    load()
  }, [load])

  const sendComment = async () => {
    if (!text.trim() || busy || !id) return
    setBusy(true)
    try {
      const r = await apiFetch(`/api/posts/${id}/comments`, { method: 'POST', body: JSON.stringify({ content: text.trim() }) })
      setComments((prev) => [...prev, { ...r.data, author: r.data?.author || user }])
      setPost((prev: any) => prev ? { ...prev, comments_count: (prev.comments_count || 0) + 1 } : prev)
      setText('')
    } finally {
      setBusy(false)
    }
  }

  const react = async (kind: 'like' | 'repost') => {
    if (!post) return
    const flag = kind === 'like' ? 'is_liked' : 'is_reposted'
    const countKey = kind === 'like' ? 'likes_count' : 'reposts_count'
    const active = !!post[flag]
    setPost((p: any) => p ? { ...p, [flag]: !active, [countKey]: Math.max(0, (p[countKey] || 0) + (active ? -1 : 1)) } : p)
    await apiFetch(`/api/posts/${post.id}/${kind}`, { method: active ? 'DELETE' : 'POST', body: '{}' }).catch(() => {})
  }

  const toggleSave = async () => {
    if (!post) return
    const active = !!post.is_bookmarked
    setPost((p: any) => p ? { ...p, is_bookmarked: !active } : p)
    await apiFetch(`/api/bookmarks/${post.id}`, { method: active ? 'DELETE' : 'POST', body: '{}' }).catch(() => {})
  }

  if (!loaded) return <Screen><TopBar title="Post" /><LoadingState /></Screen>
  if (!post) return <Screen><TopBar title="Post" /><EmptyState title="Post not found" subtitle="This post may have been removed." /></Screen>

  return (
    <Screen>
      <TopBar title="Post" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <FlatList
          data={comments}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: spacing.lg, gap: 10 }}
          ListHeaderComponent={<PostCard post={post} onLike={() => react('like')} onRepost={() => react('repost')} onSave={toggleSave} />}
          renderItem={({ item }) => (
            <Card style={{ padding: 12 }}>
              <Text style={{ fontWeight: '700', fontSize: 13, color: colors.text }}>{item.author?.display_name || 'Member'}</Text>
              <Text style={{ color: colors.text, marginTop: 4 }}>{item.content}</Text>
            </Card>
          )}
        />
        <View style={styles.bar}>
          <TextInput value={text} onChangeText={setText} placeholder="Write a comment..." placeholderTextColor={colors.textMuted} style={styles.input} />
          <Button title="Reply" onPress={sendComment} loading={busy} disabled={!text.trim()} style={{ paddingVertical: 10 }} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', gap: 8, padding: 12, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  input: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, color: colors.text },
})
