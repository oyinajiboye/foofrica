import { useCallback, useEffect, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useAuth } from '../../src/context/AuthContext'
import { Avatar, Badge, Button, Card, EmptyState, LoadingState, Screen, TopBar } from '../../src/components/ui'
import { colors, spacing } from '../../src/theme/tokens'

export default function PublicProfileScreen() {
  const { username } = useLocalSearchParams<{ username: string }>()
  const { user, apiFetch } = useAuth()
  const [profile, setProfile] = useState<any>(null)
  const [stats, setStats] = useState<any[]>([])
  const [career, setCareer] = useState<any[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!username) return
    try {
      const r = await apiFetch(`/api/profiles/${username}`).catch(() => ({ data: null }))
      setProfile(r.data)
      if (r.data?.id) {
        const [s, c] = await Promise.all([
          apiFetch(`/api/profiles/${r.data.id}/stats`).catch(() => ({ data: [] })),
          apiFetch(`/api/profiles/${r.data.id}/career`).catch(() => ({ data: [] })),
        ])
        setStats(s.data || [])
        setCareer(c.data || [])
      }
    } finally {
      setLoaded(true)
    }
  }, [apiFetch, username])

  useEffect(() => {
    load()
  }, [load])

  const toggleFollow = async () => {
    if (!profile || busy) return
    setBusy(true)
    try {
      await apiFetch(`/api/follows/${profile.id}`, { method: profile.is_following ? 'DELETE' : 'POST', body: '{}' })
      await load()
    } finally {
      setBusy(false)
    }
  }

  const startMessage = async () => {
    if (!profile) return
    setError('')
    try {
      const r = await apiFetch('/api/messages/conversations', {
        method: 'POST',
        body: JSON.stringify({ recipient_id: profile.id, message: `Hi ${profile.display_name}!` }),
      })
      if (r?.data?.conversation_id) router.push(`/messages/${r.data.conversation_id}`)
    } catch (e: any) {
      setError(e?.message || 'Unable to start conversation.')
    }
  }

  if (!loaded) return <Screen><TopBar title="Profile" /><LoadingState /></Screen>
  if (!profile) return <Screen><TopBar title="Profile" /><EmptyState title="Profile not found" subtitle="This user may have changed their username or deactivated their account." /></Screen>

  return (
    <Screen>
      <TopBar title={profile.display_name || 'Profile'} />
      <ScrollView contentContainerStyle={styles.body}>
        {!!error && <Text style={{ color: colors.danger, backgroundColor: colors.dangerSoft, padding: 10, borderRadius: 10 }}>{error}</Text>}
        <Card style={{ alignItems: 'center', gap: 8 }}>
          <Avatar uri={profile.avatar_url} name={profile.display_name} size={80} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>{profile.display_name}</Text>
            {profile.is_verified && <Ionicons name="checkmark-circle" size={18} color={colors.green} />}
          </View>
          <Text style={{ color: colors.textSecondary }}>@{profile.username} · {profile.user_type}</Text>
          {profile.location && <Badge label={profile.location} />}
          <View style={styles.metrics}>
            <Text style={styles.metricText}><Text style={styles.metricVal}>{profile.follower_count || 0}</Text> Followers</Text>
            <Text style={styles.metricText}><Text style={styles.metricVal}>{profile.following_count || 0}</Text> Following</Text>
            {stats.length > 0 && (
              <Text style={styles.metricText}>
                <Text style={styles.metricVal}>{stats.reduce((n, s) => n + (s.appearances || 0), 0)}</Text> Apps ·{' '}
                <Text style={styles.metricVal}>{stats.reduce((n, s) => n + (s.goals || 0), 0)}</Text>G
              </Text>
            )}
          </View>
          {profile.id !== user?.id && (
            <View style={{ flexDirection: 'row', gap: 10, width: '100%', marginTop: 10 }}>
              <Button title={profile.is_following ? 'Following' : 'Follow'} variant={profile.is_following ? 'secondary' : 'primary'} onPress={toggleFollow} style={{ flex: 1 }} />
              <Button title="Message" variant="secondary" onPress={startMessage} style={{ flex: 1 }} />
            </View>
          )}
        </Card>

        <Card style={{ gap: 6 }}>
          <Text style={{ fontWeight: '700', fontSize: 15, color: colors.text }}>About</Text>
          <Text style={{ color: colors.text }}>{profile.bio || 'No bio added yet.'}</Text>
          {profile.player_profile && (
            <Text style={{ color: colors.textSecondary }}>
              Position: {profile.player_profile.primary_position || '—'} · Foot: {profile.player_profile.dominant_foot || '—'}
            </Text>
          )}
        </Card>

        {career.length > 0 && (
          <Card style={{ gap: 6 }}>
            <Text style={{ fontWeight: '700', fontSize: 15, color: colors.text }}>Career History</Text>
            {career.map((c) => (
              <Text key={c.id} style={{ color: colors.text }}>{c.club_name} · {c.role || 'Player'} ({c.start_date} – {c.end_date || 'Present'})</Text>
            ))}
          </Card>
        )}
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: 14 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'center', marginTop: 4 },
  metricText: { fontSize: 12, color: colors.textSecondary },
  metricVal: { fontWeight: '700', color: colors.text },
})
