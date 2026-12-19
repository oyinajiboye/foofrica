import React from 'react'
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native'
import { SafeAreaView, type Edge } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { colors, radii, spacing } from '../theme/tokens'

export function Screen({ children, style, edges }: { children: React.ReactNode; style?: ViewStyle; edges?: Edge[] }) {
  return <SafeAreaView edges={edges} style={[styles.screen, style]}>{children}</SafeAreaView>
}

export function TopBar({
  title,
  back = true,
  right,
}: {
  title: string
  back?: boolean
  right?: React.ReactNode
}) {
  return (
    <View style={styles.topBar}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
        {back && (
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} accessibilityLabel="Go back">
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </TouchableOpacity>
        )}
        <Text style={[styles.topTitle, { flexShrink: 1 }]} numberOfLines={1}>{title}</Text>
      </View>
      {right}
    </View>
  )
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  style,
}: {
  title: string
  onPress: () => void
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  disabled?: boolean
  loading?: boolean
  style?: ViewStyle
}) {
  const bg =
    variant === 'primary'
      ? colors.green
      : variant === 'danger'
        ? colors.danger
        : variant === 'secondary'
          ? colors.surface
          : 'transparent'
  const fg = variant === 'primary' || variant === 'danger' ? '#FFFFFF' : colors.text
  const border = variant === 'secondary' ? colors.border : 'transparent'

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.btn,
        { backgroundColor: bg, borderColor: border, opacity: disabled || loading ? 0.55 : 1 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[styles.btnText, { color: fg }]}>{title}</Text>}
    </TouchableOpacity>
  )
}

export function Input({
  label,
  error,
  ...props
}: TextInputProps & { label?: string; error?: string }) {
  return (
    <View style={{ gap: 6 }}>
      {label && <Text style={styles.label}>{label}</Text>}
      <TextInput
        placeholderTextColor={colors.textMuted}
        style={[styles.input, error ? { borderColor: colors.danger } : null, props.multiline ? { minHeight: 90, textAlignVertical: 'top' } : null]}
        {...props}
      />
      {error && <Text style={styles.errorText}>{error}</Text>}
    </View>
  )
}

export function Avatar({ uri, name, size = 44, ring = false }: { uri?: string | null; name?: string | null; size?: number; ring?: boolean }) {
  const initials = (name || 'F')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
  const ringStyle = ring ? { borderWidth: 3, borderColor: '#FFFFFF' } : null
  if (uri) {
    return <Image source={{ uri }} style={[{ width: size, height: size, borderRadius: size / 2 }, ringStyle]} />
  }
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }, ringStyle]}>
      <Text style={[styles.avatarText, { fontSize: Math.round(size * 0.36) }]}>{initials}</Text>
    </View>
  )
}

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'green' | 'amber' | 'red' }) {
  const bg =
    tone === 'green'
      ? colors.greenSoft
      : tone === 'amber'
        ? colors.yellowSoft
        : tone === 'red'
          ? colors.dangerSoft
          : colors.surfaceMuted
  const fg =
    tone === 'green'
      ? colors.green
      : tone === 'amber'
        ? '#854D0E'
        : tone === 'red'
          ? colors.danger
          : colors.textSecondary
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  )
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>
}

export function EmptyState({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={styles.empty}>
      <Ionicons name="football-outline" size={38} color={colors.textMuted} />
      <Text style={styles.emptyTitle}>{title}</Text>
      {subtitle && <Text style={styles.emptySub}>{subtitle}</Text>}
    </View>
  )
}

export function LoadingState() {
  return (
    <View style={styles.empty}>
      <ActivityIndicator size="large" color={colors.green} />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backBtn: { padding: 4 },
  topTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  btn: {
    borderRadius: radii.lg,
    borderWidth: 1,
    paddingVertical: 13,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { fontSize: 15, fontWeight: '600' },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    backgroundColor: colors.surface,
    color: colors.text,
  },
  errorText: { fontSize: 12, color: colors.danger },
  avatar: { backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontWeight: '700' },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: radii.pill, alignSelf: 'flex-start' },
  badgeText: { fontSize: 11, fontWeight: '600' },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.lg,
  },
  empty: { padding: 36, alignItems: 'center', justifyContent: 'center', gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: colors.text, textAlign: 'center' },
  emptySub: { fontSize: 13, color: colors.textSecondary, textAlign: 'center' },
})
