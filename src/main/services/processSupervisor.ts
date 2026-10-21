import { EventEmitter } from 'node:events'
import { logger } from './logger'

export type ProcessType = 'stream' | 'record' | 'ndi' | 'transcode'

export interface SupervisorOptions {
  id: string
  type: ProcessType
  name: string
  maxRestarts?: number
  heartbeatTimeoutMs?: number
  autoRestart?: boolean
}

export interface SupervisorState {
  id: string
  type: ProcessType
  name: string
  status: 'idle' | 'running' | 'stalled' | 'reconnecting' | 'failed'
  restartCount: number
  lastError: string | null
  lastHeartbeat: number
  uptimeMs: number
}

/**
 * Supervised process wrapper providing:
 * - Isolated crash boundaries
 * - Heartbeat watchdog (detects dead or frozen encoders)
 * - Exponential backoff reconnection for network outputs
 */
export class ProcessSupervisor extends EventEmitter {
  public readonly id: string
  public readonly type: ProcessType
  public readonly name: string
  private status: 'idle' | 'running' | 'stalled' | 'reconnecting' | 'failed' = 'idle'
  private restartCount = 0
  private maxRestarts: number
  private heartbeatTimeoutMs: number
  private autoRestart: boolean
  private startTime: number = 0
  private lastHeartbeatTime: number = 0
  private lastError: string | null = null
  private watchdogTimer: NodeJS.Timeout | null = null
  private restartTimer: NodeJS.Timeout | null = null
  private isDestroyed = false

  constructor(options: SupervisorOptions) {
    super()
    this.id = options.id
    this.type = options.type
    this.name = options.name
    this.maxRestarts = options.maxRestarts ?? 5
    this.heartbeatTimeoutMs = options.heartbeatTimeoutMs ?? 5000
    this.autoRestart = options.autoRestart ?? (options.type === 'stream')
  }

  public getState(): SupervisorState {
    return {
      id: this.id,
      type: this.type,
      name: this.name,
      status: this.status,
      restartCount: this.restartCount,
      lastError: this.lastError,
      lastHeartbeat: this.lastHeartbeatTime,
      uptimeMs: this.startTime > 0 && this.status === 'running' ? Date.now() - this.startTime : 0
    }
  }

  /**
   * Notify supervisor that the underlying process has successfully started.
   */
  public onStarted(): void {
    if (this.isDestroyed) return
    this.status = 'running'
    this.startTime = Date.now()
    this.lastHeartbeatTime = Date.now()
    this.lastError = null
    this.startWatchdog()
    this.emit('status', this.getState())
    logger.info('Supervisor', `Process started: ${this.name} (${this.id})`)
  }

  /**
   * Heartbeat to keep watchdog informed that media/frames are flowing.
   */
  public heartbeat(): void {
    this.lastHeartbeatTime = Date.now()
    if (this.status === 'stalled') {
      this.status = 'running'
      this.emit('status', this.getState())
      logger.info('Supervisor', `Process recovered from stall: ${this.name} (${this.id})`)
    }
  }

  /**
   * Report an error or unexpected exit from the child process.
   */
  public onError(errorMsg: string, isCrash: boolean = false): void {
    if (this.isDestroyed) return
    this.lastError = errorMsg
    logger.error('Supervisor', `Process error [${this.name}]: ${errorMsg}`)

    if (isCrash || this.status === 'running') {
      this.handleProcessFailure(errorMsg)
    }
  }

  /**
   * Cleanly stop the supervised process.
   */
  public stop(): void {
    this.stopWatchdog()
    if (this.restartTimer) {
      clearTimeout(this.restartTimer)
      this.restartTimer = null
    }
    this.status = 'idle'
    this.restartCount = 0
    this.emit('status', this.getState())
    logger.info('Supervisor', `Process stopped cleanly: ${this.name} (${this.id})`)
  }

  public destroy(): void {
    this.isDestroyed = true
    this.stop()
    this.removeAllListeners()
  }

  private startWatchdog(): void {
    this.stopWatchdog()
    this.watchdogTimer = setInterval(() => {
      this.checkHeartbeat()
    }, 1500)
    this.watchdogTimer?.unref?.()
  }

  private stopWatchdog(): void {
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer)
      this.watchdogTimer = null
    }
  }

  private checkHeartbeat(): void {
    if (this.status !== 'running') return
    const elapsed = Date.now() - this.lastHeartbeatTime
    if (elapsed > this.heartbeatTimeoutMs) {
      this.status = 'stalled'
      logger.warn('Supervisor', `Process stalled [${this.name}]: no heartbeat for ${elapsed}ms`)
      this.emit('stalled', this.getState())
      this.emit('status', this.getState())

      // If auto-restart is enabled and stall persists > 2x heartbeat timeout, trigger failure/restart
      if (this.autoRestart && elapsed > this.heartbeatTimeoutMs * 2) {
        this.handleProcessFailure(`Process stalled (unresponsive for ${Math.round(elapsed / 1000)}s)`)
      }
    }
  }

  private handleProcessFailure(reason: string): void {
    this.stopWatchdog()

    if (this.autoRestart && this.restartCount < this.maxRestarts) {
      this.restartCount++
      this.status = 'reconnecting'
      // Exponential backoff: 1s, 2s, 4s, 8s, up to 30s
      const delayMs = Math.min(30000, 1000 * Math.pow(2, this.restartCount - 1))
      logger.warn('Supervisor', `Scheduling reconnect ${this.restartCount}/${this.maxRestarts} for [${this.name}] in ${delayMs}ms (${reason})`)
      this.emit('reconnecting', { ...this.getState(), delayMs, reason })
      this.emit('status', this.getState())

      this.restartTimer = setTimeout(() => {
        this.restartTimer = null
        if (!this.isDestroyed && this.status === 'reconnecting') {
          this.emit('restart-needed', { id: this.id, reason, restartCount: this.restartCount })
        }
      }, delayMs)
      this.restartTimer?.unref?.()
    } else {
      this.status = 'failed'
      logger.error('Supervisor', `Process failed permanently [${this.name}]: ${reason}`)
      this.emit('failed', this.getState())
      this.emit('status', this.getState())
    }
  }
}
