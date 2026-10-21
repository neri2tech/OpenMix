/**
 * Recording Safety & Disk Quota Watchdog.
 *
 * Continuously polls storage volume while recording. Emits pre-flight soft warnings
 * when free disk space is low (< 5GB / 10%), and automatically initiates graceful
 * recording finalization when disk space drops into critical territory (< 1GB / 2%)
 * before out-of-disk write failures corrupt the takes.
 */

import { statfsSync, existsSync } from 'node:fs'
import type { DiskSpaceInfo } from '@shared/bridge'
import { logger } from './logger'

export interface WatchdogThresholds {
  /** Soft warning free space in MB (default: 2000 MB = 2GB) */
  warningMb?: number
  /** Emergency stop free space in MB (default: 300 MB) */
  emergencyMb?: number
  /** Soft warning free percentage (default: 5%) */
  warningPercent?: number
  /** Emergency stop free percentage (default: 1%) */
  emergencyPercent?: number
}

export class RecordingWatchdog {
  private timer: NodeJS.Timeout | null = null
  private pollIntervalMs: number
  private thresholds: Required<WatchdogThresholds>
  private activeDirectory: string | null = null
  private onWarningCallback: ((info: DiskSpaceInfo) => void) | null = null
  private onEmergencyStopCallback: ((info: DiskSpaceInfo) => Promise<void> | void) | null = null
  private hasWarned = false
  private hasTriggeredEmergency = false

  constructor(thresholds: WatchdogThresholds = {}, pollIntervalMs = 2000) {
    this.pollIntervalMs = pollIntervalMs
    this.thresholds = {
      warningMb: thresholds.warningMb ?? 2000,
      emergencyMb: thresholds.emergencyMb ?? 300,
      warningPercent: thresholds.warningPercent ?? 5,
      emergencyPercent: thresholds.emergencyPercent ?? 1
    }
  }

  public checkDisk(dirPath: string): DiskSpaceInfo | null {
    try {
      if (!existsSync(dirPath)) return null
      const stat = statfsSync(dirPath)
      const freeBytes = stat.bavail * stat.bsize
      const totalBytes = stat.blocks * stat.bsize
      const freeGb = Math.round((freeBytes / (1024 * 1024 * 1024)) * 10) / 10
      const totalGb = Math.round((totalBytes / (1024 * 1024 * 1024)) * 10) / 10
      const percentFree = totalBytes > 0 ? Math.round((freeBytes / totalBytes) * 100) : 0
      const estimatedRecordMinutes = Math.floor(freeBytes / (75 * 1024 * 1024))
      return { freeBytes, totalBytes, freeGb, totalGb, percentFree, estimatedRecordMinutes }
    } catch {
      return null
    }
  }

  public start(
    dirPath: string,
    callbacks: {
      onWarning?: (info: DiskSpaceInfo) => void
      onEmergencyStop?: (info: DiskSpaceInfo) => Promise<void> | void
    }
  ): void {
    this.stop()
    this.activeDirectory = dirPath
    this.onWarningCallback = callbacks.onWarning ?? null
    this.onEmergencyStopCallback = callbacks.onEmergencyStop ?? null
    this.hasWarned = false
    this.hasTriggeredEmergency = false

    this.timer = setInterval(() => {
      this.tick()
    }, this.pollIntervalMs)
    this.tick()
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    this.activeDirectory = null
    this.onWarningCallback = null
    this.onEmergencyStopCallback = null
  }

  public isRunning(): boolean {
    return this.timer !== null
  }

  private tick(): void {
    if (!this.activeDirectory) return
    const info = this.checkDisk(this.activeDirectory)
    if (!info) return

    const freeMb = info.freeBytes / (1024 * 1024)

    // Emergency condition: only stop when physical storage is critically low (< 300MB, or <= 500MB with <= 1% free)
    // Percentage alone should NEVER stop recording if there is still physical room to write!
    if (
      !this.hasTriggeredEmergency &&
      (freeMb <= this.thresholds.emergencyMb || (freeMb <= 500 && info.percentFree <= this.thresholds.emergencyPercent))
    ) {
      this.hasTriggeredEmergency = true
      logger.error(
        'RecordingWatchdog',
        `CRITICAL DISK SPACE: Only ${info.freeGb}GB (${info.percentFree}%) left in ${this.activeDirectory}. Initiating emergency recording stop.`
      )
      if (this.onEmergencyStopCallback) {
        void this.onEmergencyStopCallback(info)
      }
      return
    }

    // Soft warning condition: informative warning when space drops below 2GB, never halts recording
    if (
      !this.hasWarned &&
      !this.hasTriggeredEmergency &&
      (freeMb <= this.thresholds.warningMb || (freeMb <= 5000 && info.percentFree <= this.thresholds.warningPercent))
    ) {
      this.hasWarned = true
      logger.warn(
        'RecordingWatchdog',
        `Low disk space warning: ${info.freeGb}GB (${info.percentFree}%) remaining (~${info.estimatedRecordMinutes} mins).`
      )
      if (this.onWarningCallback) {
        this.onWarningCallback(info)
      }
    }
  }
}

export const recordingWatchdog = new RecordingWatchdog()
