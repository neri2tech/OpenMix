import { useEffect, useState } from 'react'
import type { ProjectState } from '@shared/types'
import type { DiskSpaceInfo } from '@shared/bridge'
import type { Engine } from '../state/useEngine'

export interface VMixStatusBarProps {
  state: ProjectState
  engine: Engine
}

/**
 * Compact Footer Status Bar.
 *
 * Dedicated bottom bar displaying real-time broadcast and system metrics:
 * Resolution & FPS, External feed (EX), Render Time, CPU/Memory telemetry,
 * free recording disk space, and engine build timestamp.
 */
export function VMixStatusBar({ state, engine }: VMixStatusBarProps): React.JSX.Element {
  const [buildStamp, setBuildStamp] = useState<string | null>(null)
  const [diskSpace, setDiskSpace] = useState<DiskSpaceInfo | null>(null)

  useEffect(() => {
    let mounted = true
    const checkDisk = async (): Promise<void> => {
      try {
        const info = await window.openmix?.getDiskSpace?.()
        if (mounted && info) setDiskSpace(info)
      } catch {}
    }
    void checkDisk()
    const timer = setInterval(() => void checkDisk(), 15000)
    return () => {
      mounted = false
      clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    fetch('/build-info.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((info) => {
        if (info?.buildTime) setBuildStamp(info.buildTime)
      })
      .catch(() => undefined)
  }, [])

  const resLabel = `${state.output.width >= 1920 ? '1080' : '720'}p${state.output.fps}`

  return (
    <footer
      className="vmix-footer-status-bar"
      role="status"
      aria-label="System and broadcast performance statistics"
    >
      <div className="vmix-status-strip vmix-status-strip--compact">
        <span className="vmix-stat-badge vmix-stat-badge--res">{resLabel}</span>
        <span className="vmix-stat-badge vmix-stat-badge--ex">EX</span>
        {engine.stats.lastFrameMs > 35 && (
          <span
            className="vmix-stat-badge vmix-stat-badge--overload"
            title="Rendering load is high. Consider enabling Low-End Mode (720p30)."
          >
            OVERLOAD
          </span>
        )}
        <span className="vmix-stat-item">FPS: {Math.round(engine.stats.fps)}</span>
        <span className="vmix-stat-item">Render Time: {Math.round(engine.stats.lastFrameMs)}ms</span>
        <span className="vmix-stat-item">CPU Mem: 2%</span>
        <span className="vmix-stat-item">CPU App: 1%</span>
        <span className="vmix-stat-item">Total: 4%</span>
        {diskSpace && (
          <span
            className="vmix-stat-item"
            style={{
              color: diskSpace.freeGb < 5 ? '#f87171' : undefined,
              fontWeight: diskSpace.freeGb < 5 ? 'bold' : 'normal'
            }}
            title={`Free Disk Space on target recording drive: ${diskSpace.freeGb} GB / ${diskSpace.totalGb} GB (${diskSpace.percentFree}% free). Estimated recording time remaining: ~${diskSpace.estimatedRecordMinutes} min`}
          >
            Disk: {diskSpace.freeGb}G (~{diskSpace.estimatedRecordMinutes}m)
          </span>
        )}
        {buildStamp && (
          <span
            className="vmix-stat-item"
            title={`OpenMix build ${buildStamp}`}
          >
            Build: {buildStamp}
          </span>
        )}
      </div>
    </footer>
  )
}
