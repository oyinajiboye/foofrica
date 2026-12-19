import { useEffect, useState } from 'react'
import { ScrollView, Text } from 'react-native'
import { useAuth } from '../src/context/AuthContext'
import { Card, Screen, TopBar } from '../src/components/ui'
import { colors, spacing } from '../src/theme/tokens'

export default function CvScreen() {
  const { user, apiFetch } = useAuth()
  const [profile, setProfile] = useState<any>(user)
  const [stats, setStats] = useState<any[]>([])
  const [career, setCareer] = useState<any[]>([])

  useEffect(() => {
    if (!user?.username) return
    apiFetch(`/api/profiles/${user.username}`).then((r) => {
      setProfile(r.data)
      Promise.all([
        apiFetch(`/api/profiles/${r.data.id}/stats`).then((s) => setStats(s.data || [])),
        apiFetch(`/api/profiles/${r.data.id}/career`).then((c) => setCareer(c.data || [])),
      ]).catch(() => {})
    }).catch(() => {})
  }, [apiFetch, user?.username])

  return (
    <Screen>
      <TopBar title="Football CV" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: 12 }}>
        <Card style={{ gap: 4 }}>
          <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>{profile?.display_name}</Text>
          <Text style={{ color: colors.textSecondary }}>@{profile?.username} · {profile?.user_type} · {profile?.location || 'Location unset'}</Text>
        </Card>
        <Card style={{ gap: 6 }}>
          <Text style={{ fontWeight: '700' }}>Season Statistics</Text>
          {stats.length ? stats.map((s) => <Text key={s.id}>{s.season} · {s.club_name}: {s.appearances} apps, {s.goals}G, {s.assists}A</Text>) : <Text style={{ color: colors.textSecondary }}>No stats yet.</Text>}
        </Card>
        <Card style={{ gap: 6 }}>
          <Text style={{ fontWeight: '700' }}>Career History</Text>
          {career.length ? career.map((c) => <Text key={c.id}>{c.club_name} · {c.role || 'Player'} ({c.start_date} – {c.end_date || 'Present'})</Text>) : <Text style={{ color: colors.textSecondary }}>No career history yet.</Text>}
        </Card>
      </ScrollView>
    </Screen>
  )
}
