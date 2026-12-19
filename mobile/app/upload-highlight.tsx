import { useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import { router } from 'expo-router'
import { useAuth } from '../src/context/AuthContext'
import { Button, Input, Screen, TopBar } from '../src/components/ui'
import { colors, spacing } from '../src/theme/tokens'

export default function UploadHighlightScreen() {
  const { apiFetch } = useAuth()
  const [videoAsset, setVideoAsset] = useState<ImagePicker.ImagePickerAsset | null>(null)
  const [title, setTitle] = useState('')
  const [position, setPosition] = useState('LW')
  const [matchType, setMatchType] = useState('match')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const pickVideo = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 0.8 })
    if (!res.canceled && res.assets[0]) setVideoAsset(res.assets[0])
  }

  const upload = async () => {
    if (!videoAsset || !title.trim() || busy) return
    setBusy(true); setError('')
    try {
      const urlRes = await apiFetch('/api/videos/upload-url', { method: 'POST', body: '{}' })
      const { upload_url, uid } = urlRes.data
      const form = new FormData()
      form.append('file', { uri: videoAsset.uri, name: videoAsset.fileName || 'highlight.mp4', type: 'video/mp4' } as any)
      await fetch(upload_url, { method: 'POST', body: form })
      await apiFetch('/api/videos/metadata', {
        method: 'POST',
        body: JSON.stringify({ cloudflare_uid: uid, title: title.trim(), match_type: matchType, position_played: position }),
      })
      router.replace('/(tabs)/highlights')
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <TopBar title="Upload Highlight" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {!!error && <Text style={styles.err}>{error}</Text>}
        <Button title={videoAsset ? `Selected: ${videoAsset.fileName || 'video'}` : 'Choose Highlight Video'} variant="secondary" onPress={pickVideo} />
        <Input label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Goal vs Rangers Academy" />
        <Input label="Position played" value={position} onChangeText={setPosition} placeholder="LW" />
        <Input label="Match type" value={matchType} onChangeText={setMatchType} placeholder="match | training | highlight" />
        <Button title="Upload & Publish" loading={busy} disabled={!videoAsset || !title.trim()} onPress={upload} />
      </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  body: { padding: spacing.xl, gap: 14 },
  err: { color: colors.danger, backgroundColor: colors.dangerSoft, padding: 10, borderRadius: 10 },
})
