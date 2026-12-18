import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Screen, TopBar } from '../../src/components/ui'
import { colors, radii, spacing } from '../../src/theme/tokens'

const SECTIONS: [string, string, keyof typeof Ionicons.glyphMap][] = [
  ['account', 'Account', 'person-outline'],
  ['profile', 'Profile & Layers', 'layers-outline'],
  ['privacy', 'Privacy & Visibility', 'eye-outline'],
  ['messaging', 'Messaging', 'chatbubble-outline'],
  ['notifications', 'Notifications', 'notifications-outline'],
  ['verification', 'Verification', 'checkmark-circle-outline'],
  ['discovery', 'Discovery Preferences', 'compass-outline'],
  ['content', 'Content Preferences', 'film-outline'],
  ['security', 'Security', 'shield-checkmark-outline'],
  ['blocked', 'Blocked & Muted', 'ban-outline'],
  ['data', 'Data & Downloads', 'download-outline'],
  ['billing', 'Billing & Premium', 'card-outline'],
  ['help', 'Help & Support', 'help-circle-outline'],
  ['deactivate', 'Deactivate Account', 'warning-outline'],
]

export default function SettingsIndexScreen() {
  return (
    <Screen>
      <TopBar title="Settings" />
      <ScrollView contentContainerStyle={styles.list}>
        {SECTIONS.map(([key, label, icon]) => (
          <TouchableOpacity key={key} style={styles.row} onPress={() => router.push(`/settings/${key}`)}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Ionicons name={icon} size={20} color={key === 'deactivate' ? colors.danger : colors.green} />
              <Text style={[styles.label, key === 'deactivate' && { color: colors.danger }]}>{label}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        ))}
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  list: { padding: spacing.lg, gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  label: { fontSize: 15, fontWeight: '600', color: colors.text },
})
