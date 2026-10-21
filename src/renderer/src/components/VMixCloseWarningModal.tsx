import React, { useState } from 'react'
import { IconAlert, IconCheck, IconClose } from './icons/UntitledIcons'

export interface VMixCloseWarningModalProps {
  isOpen: boolean
  sessionName: string
  hasPresetPath: boolean
  activeInputsCount: number
  isRecording?: boolean
  isStreaming?: boolean
  onSaveAndClose: () => Promise<void> | void
  onCloseWithoutSaving: () => void
  onCancel: () => void
}

export function VMixCloseWarningModal({
  isOpen,
  sessionName,
  hasPresetPath,
  activeInputsCount,
  isRecording = false,
  isStreaming = false,
  onSaveAndClose,
  onCloseWithoutSaving,
  onCancel
}: VMixCloseWarningModalProps): React.JSX.Element | null {
  const [saving, setSaving] = useState(false)

  if (!isOpen) return null

  const handleSave = async (): Promise<void> => {
    setSaving(true)
    try {
      await onSaveAndClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="vmix-modal-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(5, 9, 17, 0.78)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 2147483640,
        animation: 'vmix-fade-in 0.18s ease-out'
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onCancel()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !saving) onCancel()
      }}
      tabIndex={-1}
    >
      <div
        className="vmix-close-warning-dialog"
        style={{
          width: 480,
          maxWidth: '92vw',
          background: '#101827',
          border: '1px solid #334155',
          borderRadius: 10,
          boxShadow: '0 20px 48px rgba(0,0,0,0.85), 0 0 0 1px rgba(255,255,255,0.06)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          color: '#f8fafc',
          fontFamily: 'inherit'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 18px',
            background: 'linear-gradient(180deg, #1e293b 0%, #151f30 100%)',
            borderBottom: '1px solid #283548',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: '50%',
                background: 'rgba(245, 158, 11, 0.18)',
                border: '1px solid rgba(245, 158, 11, 0.45)',
                color: '#f59e0b',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <IconAlert size={16} />
            </div>
            <span style={{ fontSize: 14, fontWeight: 700, letterSpacing: '0.01em' }}>
              Unsaved Session Changes
            </span>
          </div>
          <button
            type="button"
            className="vmix-modal-close-x"
            onClick={onCancel}
            disabled={saving}
            title="Cancel and continue working (Escape)"
            style={{
              background: 'transparent',
              border: 'none',
              color: '#94a3b8',
              cursor: saving ? 'not-allowed' : 'pointer',
              padding: 4
            }}
          >
            <IconClose size={14} />
          </button>
        </div>

        {/* Content Body */}
        <div style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Active broadcast warning */}
          {(isRecording || isStreaming) && (
            <div
              style={{
                padding: '10px 14px',
                borderRadius: 6,
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.4)',
                color: '#fca5a5',
                fontSize: 12,
                lineHeight: 1.45,
                display: 'flex',
                alignItems: 'center',
                gap: 10
              }}
            >
              <span style={{ fontSize: 16 }}>🔴</span>
              <div>
                <strong>Broadcast in progress:</strong> Closing OpenMix now will immediately stop all active{' '}
                {isRecording && isStreaming
                  ? 'recordings and live streams'
                  : isRecording
                    ? 'recordings'
                    : 'live streams'}
                .
              </div>
            </div>
          )}

          <div style={{ fontSize: 13, color: '#cbd5e1', lineHeight: 1.5 }}>
            Do you want to save changes to session{' '}
            <strong style={{ color: '#ffffff' }}>"{sessionName || 'Untitled Session'}"</strong> before closing?
          </div>

          {/* Session Overview Card */}
          <div
            style={{
              background: '#151f30',
              border: '1px solid #243247',
              borderRadius: 6,
              padding: '10px 14px',
              fontSize: 11.5,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              color: '#94a3b8'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Session Type:</span>
              <span style={{ color: '#f1f5f9', fontWeight: 600 }}>
                {hasPresetPath ? 'Saved Preset Session' : 'New / Untitled Session'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Configured Inputs:</span>
              <span style={{ color: '#06b6f0', fontWeight: 600 }}>{activeInputsCount} Inputs</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Action:</span>
              <span style={{ color: '#f59e0b' }}>Unsaved adjustments will be lost if closed now</span>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div
          style={{
            padding: '14px 18px',
            background: '#0d131f',
            borderTop: '1px solid #202d40',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 10
          }}
        >
          <button
            type="button"
            className="om-btn om-btn-secondary"
            onClick={onCancel}
            disabled={saving}
            style={{ height: 32, fontSize: 12, padding: '0 14px' }}
          >
            Cancel
          </button>

          <button
            type="button"
            className="om-btn"
            onClick={onCloseWithoutSaving}
            disabled={saving}
            style={{
              height: 32,
              fontSize: 12,
              padding: '0 14px',
              background: 'transparent',
              border: '1px solid #ef4444',
              color: '#f87171'
            }}
            title="Discard changes and exit OpenMix"
          >
            Close Without Saving
          </button>

          <button
            type="button"
            className="om-btn om-btn-primary"
            onClick={handleSave}
            disabled={saving}
            style={{
              height: 32,
              fontSize: 12,
              padding: '0 16px',
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
            title="Save changes and exit OpenMix (Enter)"
          >
            {saving ? (
              'Saving...'
            ) : (
              <>
                <IconCheck size={13} /> Save and Close
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
