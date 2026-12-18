import { Image, StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Button, Card, Screen } from '../../src/components/ui'
import { colors, spacing } from '../../src/theme/tokens'

export default function WelcomeScreen() {
  return (
    <Screen style={styles.wrap}>
      <View style={styles.top}>
        <Image source={require('../../assets/logo-landscape-color.png')} style={styles.logo} resizeMode="contain" />
        <Text style={styles.h1}>Africa&apos;s football network starts here.</Text>
        <Text style={styles.sub}>
          Build your football identity, discover talent, and connect with clubs, scouts, coaches, and fans across Africa.
        </Text>
      </View>

      <Card style={styles.preview}>
        <Text style={{ fontWeight: '700', color: colors.text }}>Tunde Adebayo · Winger · Lagos</Text>
        <Text style={{ color: colors.textSecondary, fontSize: 13 }}>Player Highlight Reel · 2.5k views · 128 likes</Text>
      </Card>

      <View style={styles.actions}>
        <Button title="Create account" onPress={() => router.push('/(auth)/register')} />
        <Button title="Log in" variant="secondary" onPress={() => router.push('/(auth)/login')} />
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  wrap: { padding: spacing.xl, justifyContent: 'space-between' },
  top: { gap: 12, marginTop: 24 },
  logo: { width: 150, height: 48 },
  h1: { fontSize: 30, fontWeight: '800', color: colors.text, lineHeight: 36 },
  sub: { fontSize: 15, color: colors.textSecondary, lineHeight: 22 },
  preview: { gap: 6, backgroundColor: colors.greenSoft, borderColor: '#CBE6CE' },
  actions: { gap: 12, marginBottom: 16 },
})
