import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Platform } from 'react-native'
import * as SecureStore from 'expo-secure-store'
import { API_BASE } from '../lib/api'

export interface UserProfile {
  id: string
  username: string
  display_name: string
  user_type: 'player' | 'club' | 'scout' | 'coach' | 'fan'
  bio?: string | null
  avatar_url?: string | null
  cover_url?: string | null
  location?: string | null
  country?: string | null
  city?: string | null
  is_verified?: boolean
  is_admin?: boolean
  interests?: string[]
  follower_count?: number
  following_count?: number
}

interface OnboardDraft {
  full_name: string
  username: string
  country: string
  interests: string[]
  user_type: UserProfile['user_type']
}

interface AuthContextValue {
  user: UserProfile | null
  accessToken: string | null
  ready: boolean
  onboardDraft: OnboardDraft
  setOnboardDraft: React.Dispatch<React.SetStateAction<OnboardDraft>>
  apiFetch: <T = any>(path: string, options?: RequestInit) => Promise<T>
  saveSession: (token: string, profile: UserProfile | null, refreshToken?: string) => Promise<void>
  clearSession: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

async function storageGet(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try { return window.localStorage.getItem(key) } catch { return null }
  }
  return SecureStore.getItemAsync(key)
}

async function storageSet(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    try { window.localStorage.setItem(key, value) } catch {}
    return
  }
  await SecureStore.setItemAsync(key, value)
}

async function storageRemove(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    try { window.localStorage.removeItem(key) } catch {}
    return
  }
  await SecureStore.deleteItemAsync(key)
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [accessToken, setAccessToken] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [onboardDraft, setOnboardDraft] = useState<OnboardDraft>({
    full_name: '',
    username: '',
    country: 'Nigeria',
    interests: [],
    user_type: 'player',
  })

  const tokenRef = useRef<string | null>(null)
  const refreshRef = useRef<Promise<void> | null>(null)
  const generation = useRef(0)

  useEffect(() => {
    ;(async () => {
      try {
        const timeout = new Promise<[null, null]>((resolve) =>
          setTimeout(() => resolve([null, null]), 3000)
        )
        const [tok, usr] = await Promise.race([
          Promise.all([storageGet('ff_token'), storageGet('ff_user')]),
          timeout,
        ])
        if (tok) {
          tokenRef.current = tok
          setAccessToken(tok)
        }
        if (usr) {
          setUser(JSON.parse(usr))
        }
      } catch {
        // ignore parse/storage errors
      } finally {
        setReady(true)
      }
    })()
  }, [])

  const saveSession = useCallback(async (token: string, profile: UserProfile | null, refreshToken?: string) => {
    tokenRef.current = token
    setAccessToken(token)
    setUser(profile)
    await storageSet('ff_token', token)
    await storageSet('ff_user', JSON.stringify(profile ?? null))
    if (refreshToken) {
      generation.current += 1
      await storageSet('ff_refresh_token', refreshToken)
    }
  }, [])

  const clearSession = useCallback(async () => {
    generation.current += 1
    tokenRef.current = null
    setAccessToken(null)
    setUser(null)
    await Promise.all([
      storageRemove('ff_token'),
      storageRemove('ff_user'),
      storageRemove('ff_refresh_token'),
    ])
  }, [])

  const apiFetch = useCallback(
    async <T = any>(path: string, options: RequestInit = {}): Promise<T> => {
      const send = () => {
        const headers = new Headers(options.headers as HeadersInit)
        if (options.body !== undefined && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
          headers.set('Content-Type', 'application/json')
        }
        if (tokenRef.current) {
          headers.set('Authorization', `Bearer ${tokenRef.current}`)
        }
        return fetch(`${API_BASE}${path}`, { ...options, headers })
      }

      const originalToken = tokenRef.current
      let res = await send()
      if (res.status === 401 && originalToken && !['/api/auth/login', '/api/auth/register', '/api/auth/refresh'].includes(path)) {
        if (tokenRef.current === originalToken) {
          if (!refreshRef.current) {
            const gen = generation.current
            refreshRef.current = (async () => {
              const refresh_token = await storageGet('ff_refresh_token')
              if (!refresh_token) {
                await clearSession()
                throw new Error('Please sign in again.')
              }
              const response = await fetch(`${API_BASE}/api/auth/refresh`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ refresh_token }),
              })
              const result = await response.json().catch(() => ({}))
              if (!response.ok || !result.data?.access_token) {
                if (response.status === 401 || response.status === 400) await clearSession()
                throw new Error(result.message || 'Session expired. Please sign in again.')
              }
              if (generation.current !== gen) throw new Error('Session ended.')
              tokenRef.current = result.data.access_token
              setAccessToken(result.data.access_token)
              await storageSet('ff_token', result.data.access_token)
              if (result.data.refresh_token) await storageSet('ff_refresh_token', result.data.refresh_token)
            })().finally(() => {
              refreshRef.current = null
            })
          }
          await refreshRef.current
        }
        if (!tokenRef.current) throw new Error('Please sign in again.')
        res = await send()
      }

      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.message || `Request failed (${res.status})`)
      return data as T
    },
    [clearSession]
  )

  return (
    <AuthContext.Provider value={{ user, accessToken, ready, onboardDraft, setOnboardDraft, apiFetch, saveSession, clearSession }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
