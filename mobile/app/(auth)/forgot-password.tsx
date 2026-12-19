import { useState } from 'react'
import { ScrollView, StyleSheet, Text } from 'react-native'
import { useAuth } from '../../src/context/AuthContext'
import { Button, Input, Screen, TopBar } from '../../src/components/ui'
import { colors, spacing } from '../../src/theme/tokens'

export default function ForgotPasswordScreen() {
  const { apiFetch } = useAuth()
  const [email, setEmail] = useState('')
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (!email.trim() || busy) return
    setBusy(true); setError('')
    try {
      await apiFetch('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email: email.trim() }) })
      setDone(true)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <TopBar title="Forgot Password" />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.sub}>Enter your email address and we&apos;ll send a password reset link.</Text>
        {!!error && <Text style={styles.err}>{error}</Text>}
        {done ? (
          <Text style={styles.ok}>If an account exists for {email}, a reset email has been sent.</Text>
        ) : (
          <>
            <Input label="Email address" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
            <Button title="Send reset link" loading={busy} onPress={submit} />
          </>
        )}
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  body: { padding: spacing.xl, gap: 16 },
  sub: { fontSize: 14, color: colors.textSecondary },
  err: { color: colors.danger, backgroundColor: colors.dangerSoft, padding: 10, borderRadius: 10 },
  ok: { color: colors.green, backgroundColor: colors.greenSoft, padding: 12, borderRadius: 10 },
})
