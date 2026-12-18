import { useEffect } from 'react'
import { ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useRootNavigationState, useRouter, useSegments, type ErrorBoundaryProps } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as SplashScreen from 'expo-splash-screen'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { AuthProvider, useAuth } from '../src/context/AuthContext'
import { colors } from '../src/theme/tokens'

SplashScreen.preventAutoHideAsync().catch(() => {})

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={styles.fallback}>
      <Image source={require('../assets/logo-landscape-color.png')} style={styles.logo} resizeMode="contain" />
      <Text style={styles.errTitle}>Something went wrong</Text>
      <Text style={styles.errBody}>{error.message}</Text>
      <TouchableOpacity style={styles.retryBtn} onPress={retry}>
        <Text style={styles.retryText}>Try again</Text>
      </TouchableOpacity>
    </View>
  )
}

function RootNavigator() {
  const { ready, accessToken, user } = useAuth()
  const segments = useSegments()
  const router = useRouter()
  const navState = useRootNavigationState()
  const isAuthed = Boolean(accessToken && user)

  useEffect(() => {
    if (ready) {
      SplashScreen.hideAsync().catch(() => {})
    }
  }, [ready])

  useEffect(() => {
    if (!ready || !navState?.key) return
    const first = String(segments[0] || '')
    const second = String(segments[1] || '')
    const inAuthGroup = first === '(auth)'
    const isOnboardingStep = inAuthGroup && ['identity', 'interests', 'role', 'suggestions'].includes(second)

    if (!isAuthed && !inAuthGroup) {
      router.replace('/(auth)/welcome')
    } else if (isAuthed && inAuthGroup && !isOnboardingStep) {
      router.replace('/(tabs)')
    }
  }, [ready, navState?.key, isAuthed, segments, router])

  if (!ready) {
    return (
      <View style={styles.fallback}>
        <Image source={require('../assets/logo-landscape-color.png')} style={styles.logo} resizeMode="contain" />
        <ActivityIndicator size="large" color={colors.green} style={{ marginTop: 18 }} />
      </View>
    )
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(tabs)" />
    </Stack>
  )
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AuthProvider>
          <StatusBar style="dark" />
          <RootNavigator />
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}

const styles = StyleSheet.create({
  fallback: {
    flex: 1,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  logo: { width: 170, height: 52 },
  errTitle: { fontSize: 18, fontWeight: '700', color: colors.text, marginTop: 16 },
  errBody: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginTop: 8, marginBottom: 16 },
  retryBtn: {
    backgroundColor: colors.green,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  retryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
})
