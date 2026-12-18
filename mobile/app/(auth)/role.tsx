import { useState } from 'react'
import { ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native'
import { router } from 'expo-router'
import { useAuth, type UserProfile } from '../../src/context/AuthContext'
import { Button, Screen, TopBar } from '../../src/components/ui'
import { colors, radii, spacing } from '../../src/theme/tokens'

const INTENTS: { role: UserProfile['user_type']; title: string; desc: string }[] = [
  { role: 'player', title: 'Build my football profile', desc: 'Add your position, clubs, stats, and highlight videos.' },
  { role: 'scout', title: 'Discover players', desc: 'Search and follow emerging football talent.' },
  { role: 'fan', title: 'Join football conversations', desc: 'Follow topics, match debates, and community posts.' },
  { role: 'club', title: 'Create or manage a club page', desc: 'Showcase your club, academy, or team.' },
  { role: 'coach', title: 'Share coaching or scouting insight', desc: 'Add expertise, endorse talent, and follow prospects.' },
]

export default function RoleScreen() {
  const { onboardDraft, setOnboardDraft } = useAuth()
  const [role, setRole] = useState<UserProfile['user_type']>(onboardDraft.user_type || 'player')

  const next = () => {
    setOnboardDraft((d) => ({ ...d, user_type: role }))
    router.push('/(auth)/suggestions')
  }

  return (
    <Screen>
      <TopBar title="Step 4 of 5" />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.h1}>What do you want to do first?</Text>
        <Text style={styles.sub}>You can always add more profile layers later.</Text>
        {INTENTS.map((item) => {
          const active = role === item.role
          return (
            <TouchableOpacity key={item.role} onPress={() => setRole(item.role)} style={[styles.card, active && styles.cardActive]}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.desc}>{item.desc}</Text>
            </TouchableOpacity>
          )
        })}
        <Button title="Continue" onPress={next} />
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  body: { padding: spacing.xl, gap: 12 },
  h1: { fontSize: 24, fontWeight: '800', color: colors.text },
  sub: { fontSize: 14, color: colors.textSecondary, marginBottom: 4 },
  card: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.lg, padding: 16, gap: 4 },
  cardActive: { borderColor: colors.green, backgroundColor: colors.greenSoft },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  desc: { fontSize: 13, color: colors.textSecondary },
})
