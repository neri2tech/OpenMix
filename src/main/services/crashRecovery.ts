import { join } from 'node:path'
import { existsSync, writeFileSync, unlinkSync, readFileSync, renameSync, readdirSync, statSync } from 'node:fs'
import { spawn } from 'node:child_process'
import type { ProjectState } from '../../shared/types'
import { normaliseProject } from '../../engine/project'
import { logger } from './logger'
import { CredentialStore } from './credentialStore'

function resolveUserDataDir(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron')
    if (typeof electron === 'object' && electron?.app?.getPath) {
      return electron.app.getPath('userData')
    }
  } catch {
    // Running outside Electron
  }
  return process.cwd()
}

export interface CrashSessionInfo {
  hasCrash: boolean
  lastCrashTime?: string
  autosaveTime?: string
  project?: ProjectState
}

export interface IncompleteRecording {
  filePath: string
  fileName: string
  sizeBytes: number
  modifiedTime: string
  suggestedRepairPath: string
}

export class CrashRecoveryService {
  private userDataDir: string = ''
  private lockFilePath: string = ''
  private autosavePath: string = ''
  private autosaveInterval: NodeJS.Timeout | null = null

  public init(userDataPath?: string): void {
    this.userDataDir = userDataPath || resolveUserDataDir()
    this.lockFilePath = join(this.userDataDir, 'session.active')
    this.autosavePath = join(this.userDataDir, 'autosave.json')

    // Mark session active
    try {
      writeFileSync(
        this.lockFilePath,
        JSON.stringify({ pid: process.pid, startTime: new Date().toISOString() }),
        'utf8'
      )
    } catch (err) {
      logger.warn('CrashRecovery', 'Failed writing session lock file', err)
    }
  }

  /**
   * Check if the prior launch exited unexpectedly and whether an autosave is available.
   */
  public checkCrashRecovery(): CrashSessionInfo {
    try {
      // If autosave exists and contains valid JSON, we can offer recovery
      if (existsSync(this.autosavePath)) {
        const raw = readFileSync(this.autosavePath, 'utf8')
        const parsed = JSON.parse(raw) as { savedAt?: string; project?: ProjectState }
        if (parsed.project) {
          const normalised = normaliseProject(parsed.project).project
          const unenc = CredentialStore.unsecureProjectState(normalised)
          return {
            hasCrash: true,
            lastCrashTime: parsed.savedAt || new Date().toISOString(),
            autosaveTime: parsed.savedAt,
            project: unenc
          }
        }
      }
    } catch (err) {
      logger.error('CrashRecovery', 'Failed checking crash recovery', err)
    }

    return { hasCrash: false }
  }

  /**
   * Autosave the current project state to autosave.json atomically.
   */
  public autosave(project: ProjectState): boolean {
    if (!project) return false

    try {
      const secured = CredentialStore.secureProjectState(project)
      const payload = JSON.stringify(
        {
          savedAt: new Date().toISOString(),
          project: secured
        },
        null,
        2
      )

      const tmpPath = this.autosavePath + '.tmp'
      writeFileSync(tmpPath, payload, 'utf8')
      renameSync(tmpPath, this.autosavePath)
      logger.debug('CrashRecovery', 'Autosave completed successfully')
      return true
    } catch (err) {
      logger.error('CrashRecovery', 'Autosave failed', err)
      return false
    }
  }

  /**
   * Start 60-second background autosave timer.
   */
  public startPeriodicAutosave(getProject: () => ProjectState | null): void {
    this.stopPeriodicAutosave()
    this.autosaveInterval = setInterval(() => {
      const current = getProject()
      if (current) {
        this.autosave(current)
      }
    }, 60000)
    this.autosaveInterval?.unref?.()
  }

  public stopPeriodicAutosave(): void {
    if (this.autosaveInterval) {
      clearInterval(this.autosaveInterval)
      this.autosaveInterval = null
    }
  }

  /**
   * Called during clean application shutdown to remove the lockfile.
   */
  public cleanShutdown(): void {
    this.stopPeriodicAutosave()
    try {
      if (existsSync(this.lockFilePath)) {
        unlinkSync(this.lockFilePath)
      }
      logger.info('CrashRecovery', 'Clean shutdown verified, session lock removed')
    } catch (err) {
      logger.warn('CrashRecovery', 'Failed removing session lock during shutdown', err)
    }
  }

  /**
   * Scan a recordings directory for unfinalized or interrupted files (.part, .tmp).
   */
  public scanIncompleteRecordings(recordingsDir: string): IncompleteRecording[] {
    const list: IncompleteRecording[] = []
    if (!existsSync(recordingsDir)) return list

    try {
      const files = readdirSync(recordingsDir)
      for (const file of files) {
        if (file.endsWith('.part') || file.endsWith('.tmp') || file.includes('.incomplete')) {
          const fullPath = join(recordingsDir, file)
          const stat = statSync(fullPath)
          const baseClean = file.replace(/\.(part|tmp|incomplete)$/i, '')
          const ext = baseClean.includes('.') ? '' : '.mp4'
          const repairName = `${baseClean}_repaired${ext}`
          list.push({
            filePath: fullPath,
            fileName: file,
            sizeBytes: stat.size,
            modifiedTime: stat.mtime.toISOString(),
            suggestedRepairPath: join(recordingsDir, repairName)
          })
        }
      }
    } catch (err) {
      logger.error('CrashRecovery', 'Failed scanning incomplete recordings', err)
    }

    return list
  }

  /**
   * Attempt to remux/repair a partially written recording file using FFmpeg copy mode.
   */
  public repairRecording(
    ffmpegPath: string,
    sourcePath: string,
    destinationPath: string
  ): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      if (!existsSync(sourcePath)) {
        return resolve({ ok: false, error: 'Source file not found' })
      }

      logger.info('CrashRecovery', `Attempting file repair: ${sourcePath} -> ${destinationPath}`)
      const args = [
        '-y',
        '-err_detect',
        'ignore_err',
        '-i',
        sourcePath,
        '-c',
        'copy',
        destinationPath
      ]

      try {
        const proc = spawn(ffmpegPath, args, { windowsHide: true })
        let stderr = ''

        proc.stderr?.on('data', (d) => {
          stderr += d.toString()
        })

        proc.on('close', (code) => {
          if (code === 0 && existsSync(destinationPath)) {
            logger.info('CrashRecovery', `Repair succeeded: ${destinationPath}`)
            resolve({ ok: true })
          } else {
            logger.error('CrashRecovery', `Repair failed with code ${code}: ${stderr.slice(-300)}`)
            resolve({ ok: false, error: `Repair exited with code ${code}` })
          }
        })

        proc.on('error', (err) => {
          logger.error('CrashRecovery', 'Repair process error', err)
          resolve({ ok: false, error: err.message })
        })
      } catch (err) {
        resolve({ ok: false, error: (err as Error).message })
      }
    })
  }
}

export const crashRecovery = new CrashRecoveryService()
