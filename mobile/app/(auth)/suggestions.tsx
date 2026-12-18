import { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { router } from 'expo-router'
import { useAuth } from '../../src/context/AuthContext'
import { Avatar, Button, Card, Screen, TopBar } from '../../src/components/ui'
import { colors, spacing } from '../../src/theme/tokens'

export default function SuggestionsScreen() {
  const { apiFetch, accessToken, saveSession, onboardDraft } = useAuth()
  const [people, setPeople] = useState<any[]>([])
  const [followed, setFollowed] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    apiFetch('/api/players?limit=8').then((r) => setPeople(r.data?.data || r.data || [])).catch(() => {})
  }, [apiFetch])

  const finish = async () => {
    if (busy) return
    setBusy(true); setError('')
    try {
      const res = await apiFetch('/api/auth/complete-profile', {
        method: 'POST',
        body: JSON.stringify({
          user_type: onboardDraft.user_type || 'player',
          full_name: onboardDraft.full_name || 'Footfrica Member',
          username: onboardDraft.username || `player_${Date.now()}`,
          country: onboardDraft.country || 'Nigeria',
          interests: onboardDraft.interests || [],
        }),
      })
      const profile = res.data?.profile || res.data
      if (accessToken && profile) await saveSession(accessToken, profile)
      for (const id of followed) {
        apiFetch(`/api/follows/${id}`, { method: 'POST', body: '{}' }).catch(() => {})
      }
      router.replace('/(tabs)')
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <TopBar title="Step 5 of 5" />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.h1}>Follow a few people to start your feed</Text>
        {!!error && <Text style={styles.err}>{error}</Text>}
        {people.map((p) => {
          const isF = followed.includes(p.id)
          return (
            <Card key={p.id} style={styles.row}>
              <Avatar uri={p.avatar_url} name={p.display_name} size={42} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: colors.text }}>{p.display_name}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>@{p.username} · {p.user_type}</Text>
              </View>
              <TouchableOpacity
                onPress={() => setFollowed((prev) => (isF ? prev.filter((x) => x !== p.id) : [...prev, p.id]))}
                style={[styles.followBtn, isF && styles.followActive]}
              >
                <Text style={{ color: isF ? colors.green : '#fff', fontWeight: '600', fontSize: 12 }}>{isF ? 'Following' : 'Follow'}</Text>
              </TouchableOpacity>
            </Card>
          )
        })}
        <Button title="Finish" loading={busy} onPress={finish} />
        <Button title="Skip" variant="ghost" onPress={finish} />
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  body: { padding: spacing.xl, gap: 12 },
  h1: { fontSize: 22, fontWeight: '800', color: colors.text },
  err: { color: colors.danger, backgroundColor: colors.dangerSoft, padding: 10, borderRadius: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  followBtn: { backgroundColor: colors.green, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  followActive: { backgroundColor: colors.greenSoft },
})
