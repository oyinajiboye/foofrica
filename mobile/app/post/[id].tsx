import { useCallback, useEffect, useState } from 'react'
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { useAuth } from '../../src/context/AuthContext'
import { Button, Card, LoadingState, Screen, TopBar } from '../../src/components/ui'
import { PostCard } from '../../src/components/PostCard'
import { colors, spacing } from '../../src/theme/tokens'

export default function PostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { apiFetch, user } = useAuth()
  const [post, setPost] = useState<any>(null)
  const [comments, setComments] = useState<any[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!id) return
    const [p, c] = await Promise.all([
      apiFetch(`/api/posts/${id}`).catch(() => ({ data: null })),
      apiFetch(`/api/posts/${id}/comments?limit=50`).catch(() => ({ data: { data: [] } })),
    ])
    setPost(p.data)
    setComments(c.data?.data || [])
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
      setText('')
    } finally {
      setBusy(false)
    }
  }

  if (!post) return <Screen><TopBar title="Post" /><LoadingState /></Screen>

  return (
    <Screen>
      <TopBar title="Post" />
      <FlatList
        data={comments}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: spacing.lg, gap: 10 }}
        ListHeaderComponent={<PostCard post={post} />}
        renderItem={({ item }) => (
          <Card style={{ padding: 12 }}>
            <Text style={{ fontWeight: '700', fontSize: 13 }}>{item.author?.display_name || 'Member'}</Text>
            <Text style={{ color: colors.text, marginTop: 4 }}>{item.content}</Text>
          </Card>
        )}
      />
      <View style={styles.bar}>
        <TextInput value={text} onChangeText={setText} placeholder="Write a comment..." style={styles.input} />
        <Button title="Reply" onPress={sendComment} loading={busy} disabled={!text.trim()} style={{ paddingVertical: 10 }} />
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', gap: 8, padding: 12, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  input: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
})
