import Constants from 'expo-constants'

const extraUrl = Constants.expoConfig?.extra?.apiUrl as string | undefined
export const API_BASE = (
  process.env.EXPO_PUBLIC_API_URL ||
  extraUrl ||
  'http://localhost:3001'
).replace(/\/$/, '')
