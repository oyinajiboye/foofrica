import { useState } from 'react'
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { router } from 'expo-router'
import { useAuth } from '../../src/context/AuthContext'
import { Button, Input, Screen, TopBar } from '../../src/components/ui'
import { colors, radii, spacing } from '../../src/theme/tokens'

const COUNTRIES = ['Nigeria', 'Ghana', 'Kenya', 'South Africa', 'Cameroon', 'Senegal', 'Egypt', 'Morocco']

export default function IdentityScreen() {
  const { apiFetch, onboardDraft, setOnboardDraft } = useAuth()
  const [fullName, setFullName] = useState(onboardDraft.full_name)
  const [username, setUsername] = useState(onboardDraft.username)
  const [country, setCountry] = useState(onboardDraft.country || 'Nigeria')
  const [available, setAvailable] = useState<boolean | null>(null)
  const [suggestion, setSuggestion] = useState('')

  const checkUsername = async (val: string) => {
    const clean = val.toLowerCase().replace(/[^a-z0-9_]/g, '')
    setUsername(clean)
    if (clean.length < 3) { setAvailable(null); return }
    try {
      const r = await apiFetch(`/api/auth/check-username/${clean}`)
      setAvailable(!!r.data?.available)
      setSuggestion(r.data?.suggestion || `${clean}22`)
    } catch {
      setAvailable(null)
    }
  }

  const next = () => {
    if (!fullName.trim() || username.length < 3) return
    setOnboardDraft((d) => ({ ...d, full_name: fullName.trim(), username, country }))
    router.push('/(auth)/interests')
  }

  return (
    <Screen>
      <TopBar title="Step 2 of 5" />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.h1}>Set up your football identity</Text>
        <Input label="Full name" value={fullName} onChangeText={setFullName} placeholder="Enter your full name" />
        <Input
          label="Username"
          value={username}
          onChangeText={checkUsername}
          autoCapitalize="none"
          placeholder="username"
          error={available === false ? `Username is taken. Try @${suggestion}` : undefined}
        />
        {available === true && <Text style={{ color: colors.green, fontSize: 12 }}>@{username} is available</Text>}
        <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }}>Country</Text>
        <View style={styles.chips}>
          {COUNTRIES.map((c) => (
            <TouchableOpacity key={c} onPress={() => setCountry(c)} style={[styles.chip, country === c && styles.chipActive]}>
              <Text style={[styles.chipText, country === c && styles.chipTextActive]}>{c}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Button title="Continue" disabled={!fullName.trim() || username.length < 3 || available === false} onPress={next} />
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  body: { padding: spacing.xl, gap: 14 },
  h1: { fontSize: 24, fontWeight: '800', color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipActive: { backgroundColor: colors.green, borderColor: colors.green },
  chipText: { fontSize: 13, color: colors.text },
  chipTextActive: { color: '#fff', fontWeight: '600' },
})
