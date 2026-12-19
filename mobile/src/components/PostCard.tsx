import React from 'react'
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { Avatar, Badge, Card } from './ui'
import { colors, radii, spacing } from '../theme/tokens'

export function PostCard({
  post,
  onLike,
  onRepost,
  onSave,
}: {
  post: any
  onLike?: (post: any) => void
  onRepost?: (post: any) => void
  onSave?: (post: any) => void
}) {
  const author = post.author || {}
  return (
    <Card style={styles.wrap}>
      <View style={styles.head}>
        <TouchableOpacity
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}
          onPress={() => author.username && router.push(`/profile/${author.username}`)}
        >
          <Avatar uri={author.avatar_url} name={author.display_name} size={40} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={styles.name}>{author.display_name || 'Footfrica Member'}</Text>
              {author.is_verified && <Ionicons name="checkmark-circle" size={15} color={colors.green} />}
            </View>
            <Text style={styles.meta}>
              @{author.username || 'user'} · {author.user_type || 'member'}
            </Text>
          </View>
        </TouchableOpacity>
        {post.analysis_meta && <Badge label="Match Analysis" tone="amber" />}
      </View>

      {post.analysis_meta && (
        <View style={styles.analysisBox}>
          <Text style={styles.analysisTitle}>{post.analysis_meta.match_title}</Text>
          {post.analysis_meta.competition && <Text style={styles.meta}>{post.analysis_meta.competition}</Text>}
        </View>
      )}

      {!!post.content && (
        <TouchableOpacity onPress={() => router.push(`/post/${post.id}`)}>
          <Text style={styles.body}>{post.content}</Text>
        </TouchableOpacity>
      )}

      {Array.isArray(post.image_urls) && post.image_urls.length > 0 && (
        <Image source={{ uri: post.image_urls[0] }} style={styles.media} resizeMode="cover" />
      )}

      {post.video && (
        <TouchableOpacity style={styles.videoCard} onPress={() => router.push(`/(tabs)/highlights?post=${post.id}`)}>
          {post.video.thumbnail_url ? (
            <Image source={{ uri: post.video.thumbnail_url }} style={styles.media} resizeMode="cover" />
          ) : null}
          <View style={styles.videoPill}>
            <Ionicons name="play" size={16} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '600', fontSize: 12 }}>
              {post.video.title || 'Watch Highlight'}
            </Text>
          </View>
        </TouchableOpacity>
      )}

      <View style={styles.actions}>
        <TouchableOpacity style={styles.actionBtn} onPress={() => onLike?.(post)}>
          <Ionicons name={post.is_liked ? 'heart' : 'heart-outline'} size={18} color={post.is_liked ? colors.danger : colors.textSecondary} />
          <Text style={styles.actionText}>{post.likes_count || 0}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionBtn} onPress={() => router.push(`/post/${post.id}`)}>
          <Ionicons name="chatbubble-outline" size={18} color={colors.textSecondary} />
          <Text style={styles.actionText}>{post.comments_count || 0}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionBtn} onPress={() => onRepost?.(post)}>
          <Ionicons name="repeat-outline" size={18} color={post.is_reposted ? colors.green : colors.textSecondary} />
          <Text style={styles.actionText}>{post.reposts_count || 0}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionBtn} onPress={() => onSave?.(post)}>
          <Ionicons name={post.is_bookmarked ? 'bookmark' : 'bookmark-outline'} size={18} color={post.is_bookmarked ? colors.green : colors.textSecondary} />
        </TouchableOpacity>
      </View>
    </Card>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { fontSize: 14, fontWeight: '700', color: colors.text },
  meta: { fontSize: 12, color: colors.textSecondary },
  body: { fontSize: 14, lineHeight: 20, color: colors.text },
  media: { width: '100%', height: 210, borderRadius: radii.md, backgroundColor: colors.dark },
  videoCard: { position: 'relative', borderRadius: radii.md, overflow: 'hidden', backgroundColor: colors.dark, minHeight: 160, justifyContent: 'center' },
  videoPill: { position: 'absolute', bottom: 10, left: 10, backgroundColor: 'rgba(0,0,0,0.72)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.pill, flexDirection: 'row', alignItems: 'center', gap: 6 },
  analysisBox: { backgroundColor: colors.greenSoft, padding: spacing.sm, borderRadius: radii.sm },
  analysisTitle: { fontSize: 13, fontWeight: '700', color: colors.green },
  actions: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 6, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4, paddingHorizontal: 6 },
  actionText: { fontSize: 12, color: colors.textSecondary },
})
