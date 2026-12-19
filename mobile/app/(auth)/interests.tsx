import { useState } from 'react'
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { router } from 'expo-router'
import { useAuth } from '../../src/context/AuthContext'
import { Button, Screen, TopBar } from '../../src/components/ui'
import { colors, radii, spacing } from '../../src/theme/tokens'

const TOPICS = [
  'Grassroots football', 'Nigerian football', 'African talent', 'European football',
  'Tactical analysis', 'Match debates', 'Trials and opportunities',
  'Player highlights', 'Club updates', 'Scouting reports',
]

export default function InterestsScreen() {
  const { onboardDraft, setOnboardDraft } = useAuth()
  const [selected, setSelected] = useState<string[]>(onboardDraft.interests || [])

  const toggle = (t: string) => {
    setSelected((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]))
  }

  const next = () => {
    setOnboardDraft((d) => ({ ...d, interests: selected }))
    router.push('/(auth)/role')
  }

  return (
    <Screen>
      <TopBar title="Step 3 of 5" />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.h1}>What kind of football do you want to see?</Text>
        <Text style={styles.sub}>Pick a few topics to shape your feed.</Text>
        <View style={styles.chips}>
          {TOPICS.map((t) => {
            const active = selected.includes(t)
            return (
              <TouchableOpacity key={t} onPress={() => toggle(t)} style={[styles.chip, active && styles.chipActive]}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{t}</Text>
              </TouchableOpacity>
            )
          })}
        </View>
        <Button title="Continue" onPress={next} />
        <Button title="Skip for now" variant="ghost" onPress={next} />
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  body: { padding: spacing.xl, gap: 14 },
  h1: { fontSize: 24, fontWeight: '800', color: colors.text },
  sub: { fontSize: 14, color: colors.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginVertical: 10 },
  chip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipActive: { backgroundColor: colors.green, borderColor: colors.green },
  chipText: { fontSize: 14, color: colors.text },
  chipTextActive: { color: '#fff', fontWeight: '600' },
})
