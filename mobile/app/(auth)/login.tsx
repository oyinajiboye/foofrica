import { useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { router } from 'expo-router'
import { useAuth } from '../../src/context/AuthContext'
import { Button, Input, Screen, TopBar } from '../../src/components/ui'
import { colors, spacing } from '../../src/theme/tokens'

export default function LoginScreen() {
  const { apiFetch, saveSession } = useAuth()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (!identifier.trim() || !password || busy) return
    setBusy(true); setError('')
    try {
      const payload = identifier.includes('@')
        ? { email: identifier.trim(), password }
        : { phone: identifier.trim(), password }
      const res = await apiFetch('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) })
      const data = res.data || res
      await saveSession(data.access_token, data.profile || null, data.refresh_token)
      if (data.needs_onboarding || !data.profile) {
        router.replace('/(auth)/identity')
      } else {
        router.replace('/(tabs)')
      }
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <TopBar title="Log In" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={styles.h1}>Welcome back</Text>
        <Text style={styles.sub}>Build your football identity, discover talent, and join the community.</Text>
        {!!error && <Text style={styles.err}>{error}</Text>}
        <Input label="Phone number or email" value={identifier} onChangeText={setIdentifier} autoCapitalize="none" placeholder="Enter your phone or email" />
        <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry placeholder="Enter your password" />
        <TouchableOpacity onPress={() => router.push('/(auth)/forgot-password')}>
          <Text style={styles.link}>Forgot Password?</Text>
        </TouchableOpacity>
        <Button title="Continue" loading={busy} onPress={submit} />
        <View style={styles.row}>
          <Text style={{ color: colors.textSecondary }}>I don&apos;t have an account, </Text>
          <TouchableOpacity onPress={() => router.replace('/(auth)/register')}>
            <Text style={styles.link}>Sign Up</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  body: { padding: spacing.xl, gap: 16 },
  h1: { fontSize: 24, fontWeight: '800', color: colors.text },
  sub: { fontSize: 14, color: colors.textSecondary },
  err: { color: colors.danger, backgroundColor: colors.dangerSoft, padding: 10, borderRadius: 10 },
  link: { color: colors.green, fontWeight: '600' },
  row: { flexDirection: 'row', justifyContent: 'center', marginTop: 8 },
})
