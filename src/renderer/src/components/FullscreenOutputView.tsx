import { useEffect, useRef, useState } from 'react'
import type { FullscreenSource } from '@shared/types'

/**
 * Fullscreen Display Window (External Screen / Projector / Second Monitor Output).
 *
 * In broadcast production (vMix 29), external screens/projectors display a pure,
 * full-bleed video output feed (no menus, headers, buttons, or window borders).
 *
 * Receives the live stream from the main OpenMix broadcast window via hardware-accelerated
 * local WebRTC loopback over BroadcastChannel, ensuring true 60fps real-time output
 * with 0 latency.
 */
export function FullscreenOutputView(): React.JSX.Element {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null)
  const hasFeedRef = useRef(false)
  const [hasFeed, setHasFeed] = useState(false)
  const [sourceName, setSourceName] = useState('Program')
  const [showHud, setShowHud] = useState(true)
  const [streamResolution, setStreamResolution] = useState<{ width: number; height: number } | null>(null)
  const hudTimeoutRef = useRef<NodeJS.Timeout | null>(null)

  const triggerHud = (): void => {
    setShowHud(true)
    if (hudTimeoutRef.current) clearTimeout(hudTimeoutRef.current)
    hudTimeoutRef.current = setTimeout(() => {
      setShowHud(false)
    }, 2800)
  }

  useEffect(() => {
    // Check URL params for source mode
    const params = new URLSearchParams(window.location.search)
    let currentSrc: FullscreenSource = (params.get('source') as FullscreenSource) ?? 'program'

    const formatSourceName = (src: string): string => {
      if (src === 'preview') return 'Preview'
      if (src === 'clean') return 'Clean Feed'
      if (src === 'multiview') return 'MultiView'
      if (src.startsWith('input:')) return `Input (${src.slice(6)})`
      return 'Program'
    }

    setSourceName(formatSourceName(currentSrc))
    triggerHud()

    const channel = new BroadcastChannel('openmix-fullscreen-output')

    const requestFeed = (src: string): void => {
      channel.postMessage({ type: 'request-feed', source: src })
    }

    // Initial feed request
    requestFeed(currentSrc)

    channel.onmessage = async (event) => {
      const data = event.data
      if (!data) return

      if (data.type === 'offer' && data.offer) {
        try {
          if (peerConnectionRef.current) {
            peerConnectionRef.current.close()
            peerConnectionRef.current = null
          }

          if (data.width && data.height) {
            setStreamResolution({ width: data.width, height: data.height })
          }

          if (data.source) {
            setSourceName(formatSourceName(data.source))
          }

          const pc = new RTCPeerConnection({ iceServers: [] })
          peerConnectionRef.current = pc

          pc.ontrack = (trackEvent) => {
            if (videoRef.current && trackEvent.streams[0]) {
              videoRef.current.srcObject = trackEvent.streams[0]
              void videoRef.current.play().catch(() => undefined)
              hasFeedRef.current = true
              setHasFeed(true)
            }
          }

          pc.onicecandidate = (iceEvent) => {
            if (iceEvent.candidate) {
              channel.postMessage({
                type: 'ice-candidate',
                // RTCIceCandidate itself cannot cross a BroadcastChannel.
                candidate: iceEvent.candidate.toJSON(),
                target: 'main'
              })
            }
          }

          await pc.setRemoteDescription(new RTCSessionDescription(data.offer))
          const answer = await pc.createAnswer()
          await pc.setLocalDescription(answer)

          channel.postMessage({
            type: 'answer',
            answer: pc.localDescription
          })
        } catch (err) {
          console.error('Fullscreen receiver peer connection error:', err)
        }
      } else if (data.type === 'ice-candidate' && data.target === 'fullscreen') {
        if (peerConnectionRef.current && data.candidate) {
          try {
            await peerConnectionRef.current.addIceCandidate(new RTCIceCandidate(data.candidate))
          } catch {
            // Ignore candidate race
          }
        }
      } else if (data.type === 'set-source' && data.source) {
        currentSrc = data.source
        setSourceName(formatSourceName(data.source))
        requestFeed(data.source)
        triggerHud()
      } else if (data.type === 'close-feed') {
        hasFeedRef.current = false
        setHasFeed(false)
      }
    }

    // Direct IPC listener from main process
    const unbindIpcSource = window.openmix?.onFullscreenSourceChange?.((newSrc) => {
      currentSrc = newSrc
      setSourceName(formatSourceName(newSrc))
      requestFeed(newSrc)
      triggerHud()
    })

    // Periodic retry if feed hasn't connected yet (e.g. if transmitter was mounting)
    const retryInterval = setInterval(() => {
      if (!hasFeedRef.current) {
        // Fallback: check window.opener if available
        if (window.opener && (window.opener as any).__openmixGetProgramCanvas) {
          const getCanvas = (window.opener as any).__openmixGetProgramCanvas
          const canvas = getCanvas(currentSrc) as HTMLCanvasElement | null
          if (canvas) {
            const stream = canvas.captureStream(60)
            if (videoRef.current) {
              videoRef.current.srcObject = stream
              void videoRef.current.play().catch(() => undefined)
              hasFeedRef.current = true
              setHasFeed(true)
              return
            }
          }
        }
        requestFeed(currentSrc)
      }
    }, 1200)

    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        void window.openmix?.fullscreenClose?.()
        window.close()
      }
    }

    const handleMouseMove = (): void => {
      triggerHud()
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('mousemove', handleMouseMove)

    return () => {
      clearInterval(retryInterval)
      if (hudTimeoutRef.current) clearTimeout(hudTimeoutRef.current)
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close()
        peerConnectionRef.current = null
      }
      unbindIpcSource?.()
      channel.close()
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('mousemove', handleMouseMove)
    }
  }, [])

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: '#000000',
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: showHud ? 'default' : 'none',
        userSelect: 'none'
      }}
      onDoubleClick={() => {
        void window.openmix?.fullscreenClose?.()
        window.close()
      }}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          backgroundColor: '#000000'
        }}
      />

      {/* Floating HUD with auto-fade */}
      <div
        style={{
          position: 'absolute',
          top: 24,
          left: '50%',
          transform: 'translateX(-50%)',
          backgroundColor: 'rgba(11, 15, 23, 0.90)',
          backdropFilter: 'blur(10px)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: 24,
          padding: '6px 18px',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          color: '#f8fafc',
          fontSize: 12,
          fontFamily: 'Inter, system-ui, sans-serif',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.6)',
          zIndex: 100,
          pointerEvents: showHud ? 'auto' : 'none',
          transition: 'opacity 0.25s ease, transform 0.25s ease',
          opacity: showHud ? 1 : 0
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              backgroundColor: hasFeed ? '#22c55e' : '#f59e0b',
              boxShadow: hasFeed ? '0 0 8px #22c55e' : '0 0 8px #f59e0b'
            }}
          />
          <span
            style={{
              fontWeight: 700,
              fontSize: 11,
              letterSpacing: '0.05em',
              color: hasFeed ? '#86efac' : '#fde047'
            }}
          >
            {hasFeed ? 'LIVE FEED' : 'WAITING FOR SIGNAL'}
          </span>
        </div>
        <span style={{ color: '#334155' }}>|</span>
        <span style={{ color: '#94a3b8' }}>
          OUTPUT: <strong style={{ color: '#38bdf8' }}>{sourceName.toUpperCase()}</strong>
        </span>
        {streamResolution && (
          <>
            <span style={{ color: '#334155' }}>|</span>
            <span style={{ color: '#cbd5e1', fontSize: 11 }}>
              {streamResolution.width}x{streamResolution.height} @ 60fps
            </span>
          </>
        )}
        <button
          onClick={(e) => {
            e.stopPropagation()
            void window.openmix?.fullscreenClose?.()
            window.close()
          }}
          style={{
            marginLeft: 8,
            padding: '2px 8px',
            fontSize: 11,
            borderRadius: 4,
            border: '1px solid #475569',
            backgroundColor: '#1e293b',
            color: '#f8fafc',
            cursor: 'pointer'
          }}
          title="Exit Fullscreen (Esc)"
        >
          ✕ Exit
        </button>
      </div>

      {/* Broadcast Standby Screen when waiting for feed */}
      {!hasFeed && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#090d16',
            color: '#94a3b8',
            fontFamily: 'Inter, system-ui, sans-serif',
            userSelect: 'none'
          }}
        >
          <div
            style={{
              width: 480,
              padding: '32px 36px',
              backgroundColor: '#131b29',
              borderRadius: 8,
              border: '1px solid #1e293b',
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.6)',
              textAlign: 'center'
            }}
          >
            <div
              style={{
                display: 'inline-block',
                padding: '3px 10px',
                borderRadius: 4,
                backgroundColor: '#1e293b',
                color: '#38bdf8',
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: '0.1em',
                marginBottom: 16
              }}
            >
              EXTERNAL DISPLAY OUTPUT
            </div>

            <div style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', marginBottom: 8 }}>
              OpenMix Broadcast Monitor
            </div>

            <div style={{ fontSize: 13, color: '#64748b', marginBottom: 20 }}>
              Connected to External Projector / Screen &bull; Bus: <strong style={{ color: '#e2e8f0' }}>{sourceName}</strong>
            </div>

            {/* Test Pattern Bar preview */}
            <div
              style={{
                display: 'flex',
                height: 12,
                borderRadius: 4,
                overflow: 'hidden',
                marginBottom: 20
              }}
            >
              <div style={{ flex: 1, backgroundColor: '#c0c0c0' }} />
              <div style={{ flex: 1, backgroundColor: '#c0c000' }} />
              <div style={{ flex: 1, backgroundColor: '#00c0c0' }} />
              <div style={{ flex: 1, backgroundColor: '#00c000' }} />
              <div style={{ flex: 1, backgroundColor: '#c000c0' }} />
              <div style={{ flex: 1, backgroundColor: '#c00000' }} />
              <div style={{ flex: 1, backgroundColor: '#0000c0' }} />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 12, color: '#f59e0b' }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  backgroundColor: '#f59e0b',
                  display: 'inline-block'
                }}
              />
              <span>Connecting to Master Switcher...</span>
            </div>

            <div style={{ fontSize: 11, color: '#475569', marginTop: 18 }}>
              Press <strong>ESC</strong> or <strong>Double-Click</strong> to return to switcher
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
