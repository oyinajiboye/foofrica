import { useCallback, useEffect, useState } from 'react'
import { Image, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useAuth } from '../../src/context/AuthContext'
import { Avatar, Badge, Button, Card, Screen } from '../../src/components/ui'
import { colors, radii, spacing } from '../../src/theme/tokens'

const TABS = ['Overview', 'Highlights', 'Posts', 'Stats', 'Career', 'Endorsements', 'About']

export default function OwnProfileScreen() {
  const { user, apiFetch } = useAuth()
  const [tab, setTab] = useState('Overview')
  const [profile, setProfile] = useState<any>(user)
  const [posts, setPosts] = useState<any[]>([])
  const [videos, setVideos] = useState<any[]>([])
  const [stats, setStats] = useState<any[]>([])
  const [career, setCareer] = useState<any[]>([])
  const [endorsements, setEndorsements] = useState<any[]>([])
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    if (!user?.username) return
    const pRes = await apiFetch(`/api/profiles/${user.username}`).catch(() => ({ data: user }))
    const prof = pRes.data || user
    setProfile(prof)
    const [po, v, s, c, e] = await Promise.all([
      apiFetch(`/api/profiles/${prof.id}/posts`).catch(() => ({ data: { data: [] } })),
      apiFetch(`/api/profiles/${prof.id}/videos`).catch(() => ({ data: [] })),
      apiFetch(`/api/profiles/${prof.id}/stats`).catch(() => ({ data: [] })),
      apiFetch(`/api/profiles/${prof.id}/career`).catch(() => ({ data: [] })),
      apiFetch(`/api/profiles/${prof.id}/endorsements`).catch(() => ({ data: [] })),
    ])
    setPosts(po.data?.data || po.data || [])
    setVideos(v.data?.data || v.data || [])
    setStats(s.data || [])
    setCareer(c.data || [])
    setEndorsements(e.data || [])
  }, [apiFetch, user])

  useEffect(() => {
    load()
  }, [load])

  return (
    <Screen edges={['top']}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true)
              await load()
              setRefreshing(false)
            }}
            tintColor={colors.green}
          />
        }
      >
        <View style={styles.cover}>
          {profile?.cover_url ? <Image source={{ uri: profile.cover_url }} style={StyleSheet.absoluteFill} /> : null}
          <TouchableOpacity style={styles.settingsBtn} onPress={() => router.push('/settings')} accessibilityLabel="Settings">
            <Ionicons name="settings-outline" size={20} color="#fff" />
          </TouchableOpacity>
        </View>

        <View style={styles.summary}>
          <Avatar uri={profile?.avatar_url} name={profile?.display_name} size={76} ring />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
            <Text style={styles.name}>{profile?.display_name}</Text>
            {profile?.is_verified && <Ionicons name="checkmark-circle" size={18} color={colors.green} />}
          </View>
          <Text style={styles.sub}>@{profile?.username} · {profile?.user_type}{profile?.location ? ` · ${profile.location}` : ''}</Text>
          {profile?.player_profile?.availability === 'open_to_trials' && <Badge label="Open to trials" tone="green" />}

          <View style={styles.metrics}>
            {[
              [profile?.follower_count || 0, 'Followers'],
              [profile?.following_count || 0, 'Following'],
              [stats.reduce((n, s) => n + (s.appearances || 0), 0), 'Apps'],
              [stats.reduce((n, s) => n + (s.goals || 0), 0), 'Goals'],
              [stats.reduce((n, s) => n + (s.assists || 0), 0), 'Assists'],
              [endorsements.length, 'Endorsements'],
            ].map(([val, lbl]) => (
              <View key={String(lbl)} style={{ alignItems: 'center', minWidth: 52 }}>
                <Text style={{ fontWeight: '800', fontSize: 16, color: colors.text }}>{val}</Text>
                <Text style={{ fontSize: 11, color: colors.textSecondary }}>{lbl}</Text>
              </View>
            ))}
          </View>

          <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
            {user?.user_type === 'player' ? (
              <Button title="Football CV" variant="secondary" onPress={() => router.push('/cv')} style={{ flex: 1, paddingVertical: 9 }} />
            ) : (
              <Button title="Opportunities" variant="secondary" onPress={() => router.push('/opportunities')} style={{ flex: 1, paddingVertical: 9 }} />
            )}
            <Button title="Settings" variant="secondary" onPress={() => router.push('/settings')} style={{ flex: 1, paddingVertical: 9 }} />
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabsRow} contentContainerStyle={{ paddingHorizontal: 16, gap: 18 }}>
          {TABS.map((t) => (
            <TouchableOpacity key={t} onPress={() => setTab(t)} style={[styles.tabBtn, tab === t && styles.tabBtnActive]}>
              <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>{t}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={{ padding: spacing.lg, gap: 12 }}>
          {(tab === 'Overview' || tab === 'About') && (
            <Card style={{ gap: 8 }}>
              <Text style={styles.secTitle}>About</Text>
              <Text style={{ color: colors.text }}>{profile?.bio || 'No bio added yet.'}</Text>
              {profile?.player_profile && (
                <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                  Position: {profile.player_profile.primary_position || '—'} · Foot: {profile.player_profile.dominant_foot || '—'}
                </Text>
              )}
            </Card>
          )}

          {tab === 'Highlights' && (
            <View style={{ gap: 10 }}>
              {videos.length ? videos.map((v) => (
                <Card key={v.id}><Text style={{ fontWeight: '700' }}>{v.title || 'Highlight'}</Text></Card>
              )) : <Card><Text style={{ color: colors.textSecondary }}>No highlights uploaded yet.</Text></Card>}
            </View>
          )}

          {(tab === 'Overview' || tab === 'Posts') && (
            <View style={{ gap: 10 }}>
              {posts.map((p) => (
                <Card key={p.id}>
                  <TouchableOpacity onPress={() => router.push(`/post/${p.id}`)}>
                    <Text style={{ color: colors.text }}>{p.content}</Text>
                  </TouchableOpacity>
                </Card>
              ))}
            </View>
          )}

          {tab === 'Stats' && (
            <Card style={{ gap: 8 }}>
              <Text style={styles.secTitle}>Season Statistics</Text>
              {stats.length ? stats.map((s) => (
                <Text key={s.id} style={{ color: colors.text }}>{s.season} · {s.club_name}: {s.appearances} apps, {s.goals}G, {s.assists}A</Text>
              )) : <Text style={{ color: colors.textSecondary }}>No season stats recorded yet.</Text>}
            </Card>
          )}

          {(tab === 'Overview' || tab === 'Career') && (
            <Card style={{ gap: 8 }}>
              <Text style={styles.secTitle}>Career History</Text>
              {career.length ? career.map((c) => (
                <Text key={c.id} style={{ color: colors.text }}>{c.club_name} · {c.role || 'Player'} ({c.start_date} – {c.end_date || 'Present'})</Text>
              )) : <Text style={{ color: colors.textSecondary }}>No career history yet.</Text>}
            </Card>
          )}

          {tab === 'Endorsements' && (
            <Card style={{ gap: 8 }}>
              <Text style={styles.secTitle}>Endorsements</Text>
              {endorsements.length ? endorsements.map((e) => (
                <Text key={e.id} style={{ color: colors.text }}>✓ {e.skill} — endorsed by {e.endorser?.display_name || 'Coach/Scout'}</Text>
              )) : <Text style={{ color: colors.textSecondary }}>No endorsements yet.</Text>}
            </Card>
          )}
        </View>
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  cover: { height: 130, backgroundColor: colors.greenDark, position: 'relative' },
  settingsBtn: { position: 'absolute', top: 14, right: 14, backgroundColor: 'rgba(0,0,0,0.45)', padding: 8, borderRadius: radii.pill },
  summary: { padding: spacing.lg, marginTop: -38, gap: 6 },
  name: { fontSize: 22, fontWeight: '800', color: colors.text },
  sub: { fontSize: 13, color: colors.textSecondary },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, marginTop: 12, paddingVertical: 12, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  tabsRow: { borderBottomWidth: 1, borderBottomColor: colors.border },
  tabBtn: { paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabBtnActive: { borderBottomColor: colors.yellow },
  tabText: { color: colors.textSecondary, fontWeight: '500' },
  tabTextActive: { color: colors.green, fontWeight: '700' },
  secTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
})
