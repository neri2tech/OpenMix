import { join } from 'node:path'
import { existsSync, mkdirSync, statSync, renameSync, appendFileSync } from 'node:fs'

export interface LogEntry {
  timestamp: string
  level: 'info' | 'warn' | 'error' | 'debug'
  category: string
  message: string
  data?: unknown
}

function resolveUserDataDir(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron')
    if (typeof electron === 'object' && electron?.app?.getPath) {
      return electron.app.getPath('userData')
    }
  } catch {
    // Running outside Electron (e.g. unit tests)
  }
  return process.cwd()
}

const MAX_LOG_SIZE_BYTES = 5 * 1024 * 1024 // 5 MB per file
const MAX_BACKUP_FILES = 3

class RotatingLogger {
  private logDir: string = ''
  private primaryLogPath: string = ''
  private initialized: boolean = false
  private recentEntries: string[] = []
  private readonly maxMemoryEntries = 100

  public init(userDataPath?: string): void {
    try {
      const baseDir = userDataPath || resolveUserDataDir()
      this.logDir = join(baseDir, 'logs')
      if (!existsSync(this.logDir)) {
        mkdirSync(this.logDir, { recursive: true })
      }
      this.primaryLogPath = join(this.logDir, 'openmix.log')
      this.initialized = true
      this.info('System', 'Rotating file logger initialized', { path: this.primaryLogPath })
    } catch (err) {
      console.error('[Logger] Failed to initialize file logger:', err)
    }
  }

  /**
   * Redacts sensitive data such as stream keys, passwords, and user home directory names.
   */
  public redact(text: string): string {
    if (!text) return ''
    let scrubbed = text

    // Redact stream keys: rtmp://.../live/<KEY> or live_... or sk_...
    scrubbed = scrubbed.replace(/(live_[a-zA-Z0-9_\-]+)/gi, '[REDACTED_STREAM_KEY]')
    scrubbed = scrubbed.replace(/(sk_[a-zA-Z0-9_\-]+)/gi, '[REDACTED_KEY]')
    scrubbed = scrubbed.replace(/([?&](?:key|secret|token|pass|password)=)([^&\s]+)/gi, '$1[REDACTED]')
    scrubbed = scrubbed.replace(/((?:key|secret|password|token)\s*[:=]\s*["']?)([^"',\s]+)(["']?)/gi, '$1[REDACTED]$3')
    
    // Redact user profile directory paths to prevent leaking username
    scrubbed = scrubbed.replace(/([a-zA-Z]:\\Users\\)[^\\]+/gi, '$1[USER]')
    scrubbed = scrubbed.replace(/(\/home\/)[^\/]+/gi, '$1[USER]')
    scrubbed = scrubbed.replace(/(\/Users\/)[^\/]+/gi, '$1[USER]')

    return scrubbed
  }

  public log(level: 'info' | 'warn' | 'error' | 'debug', category: string, message: string, data?: unknown): void {
    const timestamp = new Date().toISOString()
    const safeMsg = this.redact(message)
    let serializedData = ''
    if (data !== undefined) {
      try {
        serializedData = ' ' + this.redact(JSON.stringify(data))
      } catch {
        serializedData = ' [unserializable data]'
      }
    }

    const line = `[${timestamp}] [${level.toUpperCase()}] [${category}] ${safeMsg}${serializedData}\n`

    // Keep recent lines in memory for fast diagnostics export
    this.recentEntries.push(line.trim())
    if (this.recentEntries.length > this.maxMemoryEntries) {
      this.recentEntries.shift()
    }

    // Console output
    if (level === 'error') {
      console.error(line.trim())
    } else if (level === 'warn') {
      console.warn(line.trim())
    } else {
      console.log(line.trim())
    }

    if (!this.initialized) return

    try {
      if (!existsSync(this.logDir)) {
        mkdirSync(this.logDir, { recursive: true })
      }
      this.rotateIfNeeded()
      appendFileSync(this.primaryLogPath, line, 'utf8')
    } catch (err) {
      console.error('[Logger] Failed writing to log file:', err)
    }
  }

  public info(category: string, message: string, data?: unknown): void {
    this.log('info', category, message, data)
  }

  public warn(category: string, message: string, data?: unknown): void {
    this.log('warn', category, message, data)
  }

  public error(category: string, message: string, data?: unknown): void {
    this.log('error', category, message, data)
  }

  public debug(category: string, message: string, data?: unknown): void {
    this.log('debug', category, message, data)
  }

  public getRecentLogs(): string[] {
    return [...this.recentEntries]
  }

  private rotateIfNeeded(): void {
    try {
      if (!existsSync(this.primaryLogPath)) return
      const stat = statSync(this.primaryLogPath)
      if (stat.size < MAX_LOG_SIZE_BYTES) return

      // Shift older backup logs (e.g., .2 -> .3, .1 -> .2)
      for (let i = MAX_BACKUP_FILES - 1; i >= 1; i--) {
        const fromPath = join(this.logDir, `openmix.${i}.log`)
        const toPath = join(this.logDir, `openmix.${i + 1}.log`)
        if (existsSync(fromPath)) {
          try {
            renameSync(fromPath, toPath)
          } catch {
            // Best effort
          }
        }
      }

      // Move current to .1
      const firstBackup = join(this.logDir, 'openmix.1.log')
      renameSync(this.primaryLogPath, firstBackup)
    } catch (err) {
      console.error('[Logger] Log rotation failed:', err)
    }
  }
}

export const logger = new RotatingLogger()
