import { Redirect } from 'expo-router'
import { useAuth } from '../src/context/AuthContext'
import { LoadingState, Screen } from '../src/components/ui'

export default function IndexGate() {
  const { ready, accessToken, user } = useAuth()
  if (!ready) return <Screen><LoadingState /></Screen>
  if (!accessToken || !user) return <Redirect href="/(auth)/welcome" />
  return <Redirect href="/(tabs)" />
}
