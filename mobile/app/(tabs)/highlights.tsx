import { useCallback, useEffect, useState } from 'react'
import { Dimensions, FlatList, KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { WebView } from 'react-native-webview'
import { useAuth } from '../../src/context/AuthContext'
import { Avatar, Badge, Button, EmptyState, LoadingState, Screen } from '../../src/components/ui'
import { colors, spacing } from '../../src/theme/tokens'

const { height: SCREEN_H } = Dimensions.get('window')

export default function HighlightsScreen() {
  const { apiFetch, user } = useAuth()
  const params = useLocalSearchParams<{ post?: string }>()
  const [posts, setPosts] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [slideH, setSlideH] = useState(SCREEN_H - 90)
  const [commentsFor, setCommentsFor] = useState<any>(null)
  const [comments, setComments] = useState<any[]>([])
  const [commentText, setCommentText] = useState('')

  const load = useCallback(async () => {
    try {
      const r = await apiFetch('/api/feed/highlights?limit=40').catch(() => ({ data: [] }))
      const rows = r.data || []
      if (params.post) {
        const idx = rows.findIndex((p: any) => p.id === params.post)
        if (idx > 0) {
          const [picked] = rows.splice(idx, 1)
          rows.unshift(picked)
        }
      }
      setPosts(rows)
    } finally {
      setLoading(false)
    }
  }, [apiFetch, params.post])

  useEffect(() => {
    load()
  }, [load])

  const openComments = async (post: any) => {
    setCommentsFor(post)
    const r = await apiFetch(`/api/posts/${post.id}/comments?limit=50`).catch(() => ({ data: { data: [] } }))
    setComments(r.data?.data || [])
  }

  const sendComment = async () => {
    if (!commentsFor || !commentText.trim()) return
    const r = await apiFetch(`/api/posts/${commentsFor.id}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content: commentText.trim() }),
    })
    setComments((prev) => [...prev, { ...r.data, author: r.data?.author || user }])
    setPosts((prev) => prev.map((p) => (p.id === commentsFor.id ? { ...p, comments_count: (p.comments_count || 0) + 1 } : p)))
    setCommentText('')
  }

  const toggleReact = async (post: any, kind: 'like' | 'repost') => {
    const flag = kind === 'like' ? 'is_liked' : 'is_reposted'
    const countKey = kind === 'like' ? 'likes_count' : 'reposts_count'
    const active = !!post[flag]
    setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, [flag]: !active, [countKey]: Math.max(0, (p[countKey] || 0) + (active ? -1 : 1)) } : p)))
    await apiFetch(`/api/posts/${post.id}/${kind}`, { method: active ? 'DELETE' : 'POST', body: '{}' }).catch(() => {})
  }

  const toggleFollow = async (author: any) => {
    if (!author?.id) return
    const active = !!author.is_following
    setPosts((prev) => prev.map((p) => (p.author?.id === author.id ? { ...p, author: { ...p.author, is_following: !active } } : p)))
    await apiFetch(`/api/follows/${author.id}`, { method: active ? 'DELETE' : 'POST', body: '{}' }).catch(() => {})
  }

  const toggleSave = async (post: any) => {
    const active = !!post.is_bookmarked
    setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, is_bookmarked: !active } : p)))
    await apiFetch(`/api/bookmarks/${post.id}`, { method: active ? 'DELETE' : 'POST', body: '{}' }).catch(() => {})
  }

  if (loading) {
    return (
      <Screen edges={['top']}>
        <LoadingState />
      </Screen>
    )
  }

  if (!posts.length) {
    return (
      <Screen edges={['top']}>
        <EmptyState title="No highlights yet" subtitle="Upload a highlight reel to showcase your talent." />
        <View style={{ paddingHorizontal: 24 }}>
          <Button title="Upload Highlight" onPress={() => router.push('/upload-highlight')} />
        </View>
      </Screen>
    )
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }} onLayout={(e) => setSlideH(Math.max(420, Math.round(e.nativeEvent.layout.height)))}>
      <FlatList
        data={posts}
        pagingEnabled
        showsVerticalScrollIndicator={false}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={[styles.slide, { height: slideH }]}>
            {item.video?.cloudflare_playback_url ? (
              <WebView source={{ uri: item.video.cloudflare_playback_url }} style={StyleSheet.absoluteFill} allowsFullscreenVideo />
            ) : (
              <View style={[StyleSheet.absoluteFill, { backgroundColor: '#142519', alignItems: 'center', justifyContent: 'center' }]}>
                <Ionicons name="videocam-outline" size={48} color="#fff" />
                <Text style={{ color: '#fff', marginTop: 8 }}>{item.video?.title || 'Football Highlight'}</Text>
              </View>
            )}

            <View style={styles.rail}>
              <TouchableOpacity style={styles.railBtn} onPress={() => toggleReact(item, 'like')}>
                <Ionicons name={item.is_liked ? 'heart' : 'heart-outline'} size={28} color={item.is_liked ? colors.danger : '#fff'} />
                <Text style={styles.railText}>{item.likes_count || 0}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.railBtn} onPress={() => openComments(item)}>
                <Ionicons name="chatbubble-outline" size={26} color="#fff" />
                <Text style={styles.railText}>{item.comments_count || 0}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.railBtn} onPress={() => toggleReact(item, 'repost')}>
                <Ionicons name="repeat-outline" size={28} color={item.is_reposted ? colors.yellow : '#fff'} />
                <Text style={styles.railText}>{item.reposts_count || 0}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.railBtn} onPress={() => toggleSave(item)}>
                <Ionicons name={item.is_bookmarked ? 'bookmark' : 'bookmark-outline'} size={26} color={item.is_bookmarked ? colors.yellow : '#fff'} />
              </TouchableOpacity>
            </View>

            <View style={styles.caption}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <TouchableOpacity onPress={() => item.author?.username && router.push(`/profile/${item.author.username}`)}>
                  <Avatar uri={item.author?.avatar_url} name={item.author?.display_name} size={38} />
                </TouchableOpacity>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: '#fff', fontWeight: '700' }}>{item.author?.display_name}</Text>
                  <Text style={{ color: '#CBD5E1', fontSize: 12 }}>@{item.author?.username} · {item.author?.user_type}</Text>
                </View>
                {item.author?.id !== user?.id && (
                  <TouchableOpacity onPress={() => toggleFollow(item.author)} style={styles.followPill}>
                    <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>{item.author?.is_following ? 'Following' : 'Follow'}</Text>
                  </TouchableOpacity>
                )}
              </View>
              {!!item.content && <Text style={{ color: '#fff', marginTop: 8 }}>{item.content}</Text>}
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
                {item.video?.position_played && <Badge label={item.video.position_played} tone="amber" />}
                {item.video?.match_type && <Badge label={item.video.match_type} tone="green" />}
              </View>
            </View>
          </View>
        )}
      />

      <Modal visible={!!commentsFor} animationType="slide" transparent onRequestClose={() => setCommentsFor(null)}>
        <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalSheet}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ fontWeight: '700', fontSize: 16 }}>Comments ({comments.length})</Text>
              <TouchableOpacity onPress={() => setCommentsFor(null)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={comments}
              keyExtractor={(c) => c.id}
              renderItem={({ item }) => (
                <View style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <Text style={{ fontWeight: '700', fontSize: 13 }}>{item.author?.display_name || 'Member'}</Text>
                  <Text style={{ color: colors.text, marginTop: 2 }}>{item.content}</Text>
                </View>
              )}
              ListEmptyComponent={<Text style={{ color: colors.textSecondary, paddingVertical: 20 }}>No comments yet.</Text>}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={commentText}
                onChangeText={setCommentText}
                placeholder="Leave a comment..."
                style={{ flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 }}
              />
              <Button title="Send" onPress={sendComment} disabled={!commentText.trim()} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  slide: { width: '100%', position: 'relative', justifyContent: 'flex-end' },
  rail: { position: 'absolute', right: 14, bottom: 130, gap: 18, alignItems: 'center', zIndex: 5 },
  railBtn: { alignItems: 'center', gap: 2 },
  railText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  caption: { padding: spacing.lg, paddingRight: 64, backgroundColor: 'rgba(0,0,0,0.45)', zIndex: 4 },
  followPill: { backgroundColor: colors.green, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, maxHeight: '72%', gap: 12 },
})
