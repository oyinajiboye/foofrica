import { useCallback, useEffect, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useAuth } from '../../src/context/AuthContext'
import { Avatar, Badge, Button, Card, LoadingState, Screen, TopBar } from '../../src/components/ui'
import { colors, spacing } from '../../src/theme/tokens'

export default function PublicProfileScreen() {
  const { username } = useLocalSearchParams<{ username: string }>()
  const { user, apiFetch } = useAuth()
  const [profile, setProfile] = useState<any>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!username) return
    const r = await apiFetch(`/api/profiles/${username}`).catch(() => ({ data: null }))
    setProfile(r.data)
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
    const r = await apiFetch('/api/messages/conversations', {
      method: 'POST',
      body: JSON.stringify({ recipient_id: profile.id, message: `Hi ${profile.display_name}!` }),
    }).catch(() => null)
    if (r?.data?.conversation_id) router.push(`/messages/${r.data.conversation_id}`)
  }

  if (!profile) return <Screen><TopBar title="Profile" /><LoadingState /></Screen>

  return (
    <Screen>
      <TopBar title={profile.display_name || 'Profile'} />
      <ScrollView contentContainerStyle={styles.body}>
        <Card style={{ alignItems: 'center', gap: 8 }}>
          <Avatar uri={profile.avatar_url} name={profile.display_name} size={80} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={{ fontSize: 20, fontWeight: '800' }}>{profile.display_name}</Text>
            {profile.is_verified && <Ionicons name="checkmark-circle" size={18} color={colors.green} />}
          </View>
          <Text style={{ color: colors.textSecondary }}>@{profile.username} · {profile.user_type}</Text>
          {profile.location && <Badge label={profile.location} />}
          {profile.id !== user?.id && (
            <View style={{ flexDirection: 'row', gap: 10, width: '100%', marginTop: 10 }}>
              <Button title={profile.is_following ? 'Following' : 'Follow'} variant={profile.is_following ? 'secondary' : 'primary'} onPress={toggleFollow} style={{ flex: 1 }} />
              <Button title="Message" variant="secondary" onPress={startMessage} style={{ flex: 1 }} />
            </View>
          )}
        </Card>

        <Card style={{ gap: 6 }}>
          <Text style={{ fontWeight: '700', fontSize: 15 }}>About</Text>
          <Text style={{ color: colors.text }}>{profile.bio || 'No bio added yet.'}</Text>
          {profile.player_profile && (
            <Text style={{ color: colors.textSecondary }}>
              Position: {profile.player_profile.primary_position || '—'} · Foot: {profile.player_profile.dominant_foot || '—'}
            </Text>
          )}
        </Card>
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: 14 },
})
