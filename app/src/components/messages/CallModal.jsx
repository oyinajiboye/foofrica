import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../context/AuthContext'

export function CallModal({ call, onClose }) {
  const { apiFetch, user } = useAuth()
  const [status, setStatus] = useState(call.status || 'ringing')
  const [error, setError] = useState('')
  const pcRef = useRef(null)
  const localStreamRef = useRef(null)
  const localVideoRef = useRef(null)
  const remoteVideoRef = useRef(null)
  const afterRef = useRef(0)
  const isCaller = call.caller_id === user.id

  const cleanup = () => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop())
    localStreamRef.current = null
    pcRef.current?.close()
    pcRef.current = null
  }

  useEffect(() => {
    let cancelled = false
    const poll = setInterval(async () => {
      try {
        const res = await apiFetch(`/api/messages/calls/${call.id}`)
        if (cancelled) return
        const nextStatus = res.data?.status
        if (nextStatus) setStatus(nextStatus)
        if (['ended', 'declined', 'missed'].includes(nextStatus)) {
          cleanup()
          onClose()
          return
        }
        if (nextStatus === 'accepted' && pcRef.current) {
          const sigRes = await apiFetch(`/api/messages/calls/${call.id}/signals?after=${afterRef.current}`)
          for (const sig of sigRes.data || []) {
            afterRef.current = Math.max(afterRef.current, sig.id || 0)
            if (sig.sender_id === user.id) continue
            if (sig.kind === 'offer') {
              await pcRef.current.setRemoteDescription(sig.payload)
              const answer = await pcRef.current.createAnswer()
              await pcRef.current.setLocalDescription(answer)
              await apiFetch(`/api/messages/calls/${call.id}/signals`, {
                method: 'POST',
                body: JSON.stringify({ kind: 'answer', payload: answer }),
              })
            } else if (sig.kind === 'answer') {
              await pcRef.current.setRemoteDescription(sig.payload)
            } else if (sig.kind === 'ice') {
              await pcRef.current.addIceCandidate(sig.payload).catch(() => {})
            }
          }
        }
      } catch {
        // ignore transient poll errors
      }
    }, 1500)

    return () => {
      cancelled = true
      clearInterval(poll)
      cleanup()
    }
  }, [apiFetch, call.id, onClose, user.id])

  const startPeer = async () => {
    const cfg = await apiFetch('/api/messages/calls/config').catch(() => ({ data: { ice_servers: [{ urls: 'stun:stun.l.google.com:19302' }] } }))
    const pc = new RTCPeerConnection({ iceServers: cfg.data?.ice_servers || [{ urls: 'stun:stun.l.google.com:19302' }] })
    pcRef.current = pc
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: call.kind === 'video' })
    localStreamRef.current = stream
    if (localVideoRef.current) localVideoRef.current.srcObject = stream
    stream.getTracks().forEach((track) => pc.addTrack(track, stream))
    pc.ontrack = (ev) => {
      if (remoteVideoRef.current && ev.streams[0]) remoteVideoRef.current.srcObject = ev.streams[0]
    }
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        apiFetch(`/api/messages/calls/${call.id}/signals`, {
          method: 'POST',
          body: JSON.stringify({ kind: 'ice', payload: ev.candidate.toJSON() }),
        }).catch(() => {})
      }
    }
    if (isCaller) {
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      await apiFetch(`/api/messages/calls/${call.id}/signals`, {
        method: 'POST',
        body: JSON.stringify({ kind: 'offer', payload: offer }),
      })
    }
  }

  const acceptCall = async () => {
    try {
      await apiFetch(`/api/messages/calls/${call.id}`, { method: 'PUT', body: JSON.stringify({ status: 'accepted' }) })
      setStatus('accepted')
      await startPeer()
    } catch (e) {
      setError(e.message)
    }
  }

  const endOrDecline = async (next) => {
    await apiFetch(`/api/messages/calls/${call.id}`, { method: 'PUT', body: JSON.stringify({ status: next }) }).catch(() => {})
    cleanup()
    onClose()
  }

  useEffect(() => {
    if (status === 'accepted' && isCaller && !pcRef.current) {
      startPeer().catch((e) => setError(e.message))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status])

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.75)', display: 'grid', placeItems: 'center', zIndex: 1000 }}>
      <div className="ff-panel" style={{ width: 'min(480px, 92vw)', background: '#fff', padding: 24, display: 'grid', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, color: '#0f172a' }}>{call.kind === 'video' ? 'Video Call' : 'Audio Call'}</h3>
          <span className="settings-pill active">{status === 'ringing' ? 'Calling…' : status}</span>
        </div>
        {error && <p className="ff-error">{error}</p>}
        {call.kind === 'video' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 8, background: '#0f172a', borderRadius: 12, overflow: 'hidden', minHeight: 220 }}>
            <video ref={remoteVideoRef} autoPlay playsInline style={{ width: '100%', height: 220, objectFit: 'cover' }} />
            <video ref={localVideoRef} autoPlay muted playsInline style={{ width: 120, height: 120, objectFit: 'cover', alignSelf: 'end' }} />
          </div>
        )}
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
          {!isCaller && status === 'ringing' && (
            <button type="button" onClick={acceptCall}>Accept</button>
          )}
          <button
            type="button"
            style={{ background: '#dc2626', borderColor: '#dc2626', color: '#fff' }}
            onClick={() => endOrDecline(!isCaller && status === 'ringing' ? 'declined' : 'ended')}
          >
            {!isCaller && status === 'ringing' ? 'Decline' : 'End Call'}
          </button>
        </div>
      </div>
    </div>
  )
}
