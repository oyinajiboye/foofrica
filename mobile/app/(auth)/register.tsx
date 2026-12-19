import { useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { router } from 'expo-router'
import { useAuth } from '../../src/context/AuthContext'
import { Button, Input, Screen, TopBar } from '../../src/components/ui'
import { colors, spacing } from '../../src/theme/tokens'

export default function RegisterScreen() {
  const { apiFetch, saveSession } = useAuth()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (!identifier.trim() || password.length < 8 || busy) return
    setBusy(true); setError('')
    try {
      const payload = identifier.includes('@')
        ? { email: identifier.trim(), password }
        : { phone: identifier.trim(), password }
      const res = await apiFetch('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) })
      const data = res.data || res
      if (data.access_token) {
        await saveSession(data.access_token, data.profile || null, data.refresh_token)
      }
      router.replace('/(auth)/identity')
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <TopBar title="Create Account" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={styles.h1}>Create your Footfrica account</Text>
        <Text style={styles.sub}>We&apos;ll use this to secure your account.</Text>
        {!!error && <Text style={styles.err}>{error}</Text>}
        <Input label="Phone number or email" value={identifier} onChangeText={setIdentifier} autoCapitalize="none" placeholder="Enter your phone or email" />
        <Input label="Password (8+ characters)" value={password} onChangeText={setPassword} secureTextEntry placeholder="Create a password" />
        <Button title="Continue" loading={busy} onPress={submit} />
        <View style={styles.row}>
          <Text style={{ color: colors.textSecondary }}>I already have an account, </Text>
          <TouchableOpacity onPress={() => router.replace('/(auth)/login')}>
            <Text style={styles.link}>Log In</Text>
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
