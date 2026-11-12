import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { ProjectState, StreamChannelConfig } from '../../shared/types'
import { logger } from './logger'

function getSafeStorage(): any {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron')
    if (typeof electron === 'object' && electron?.safeStorage) {
      return electron.safeStorage
    }
  } catch {
    // Running outside Electron (e.g. unit tests)
  }
  return null
}

function getUserDataDir(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron')
    if (electron?.app?.getPath) {
      return electron.app.getPath('userData')
    }
  } catch {
    // Running outside Electron
  }
  return process.cwd()
}

const ENCRYPTION_PREFIX = 'enc:v1:'

export class CredentialStore {
  private static memorySecrets = new Map<string, string>()
  /**
   * Check if OS-level encryption is available on the current platform.
   */
  public static isAvailable(): boolean {
    try {
      const storage = getSafeStorage()
      return Boolean(storage && typeof storage.isEncryptionAvailable === 'function' && storage.isEncryptionAvailable())
    } catch {
      return false
    }
  }

  /**
   * Encrypt a sensitive string (e.g. stream key or auth token).
   */
  public static encrypt(plainText: string): string {
    if (!plainText) return ''
    if (plainText.startsWith(ENCRYPTION_PREFIX)) {
      // Already encrypted
      return plainText
    }

    try {
      const storage = getSafeStorage()
      if (storage && typeof storage.encryptString === 'function' && this.isAvailable()) {
        const buffer = storage.encryptString(plainText)
        return ENCRYPTION_PREFIX + buffer.toString('base64')
      }
    } catch (err) {
      logger.warn('Security', 'safeStorage encryption failed, falling back to plaintext marker', err)
    }

    // Fallback: return as-is if encryption unavailable
    return plainText
  }

  /**
   * Decrypt a sensitive string.
   */
  public static decrypt(cipherText: string): string {
    if (!cipherText) return ''
    if (!cipherText.startsWith(ENCRYPTION_PREFIX)) {
      // Unencrypted string
      return cipherText
    }

    try {
      const storage = getSafeStorage()
      if (storage && typeof storage.decryptString === 'function' && this.isAvailable()) {
        const base64Data = cipherText.slice(ENCRYPTION_PREFIX.length)
        const buffer = Buffer.from(base64Data, 'base64')
        return storage.decryptString(buffer)
      }
    } catch (err) {
      logger.error('Security', 'Failed to decrypt credentials with safeStorage', err)
    }

    return ''
  }

  /**
   * Prepare a project state for persisting to disk: encrypts all stream keys and passwords.
   */
  public static secureProjectState(project: ProjectState): ProjectState {
    const copy = JSON.parse(JSON.stringify(project)) as ProjectState

    // Encrypt primary stream key if present
    if (copy.stream && copy.stream.streamKey) {
      copy.stream.streamKey = this.encrypt(copy.stream.streamKey)
    }

    // Encrypt multi-channel stream keys
    if (copy.streams && Array.isArray(copy.streams)) {
      copy.streams = copy.streams.map((ch: StreamChannelConfig) => {
        if (ch.streamKey) {
          return { ...ch, streamKey: this.encrypt(ch.streamKey) }
        }
        return ch
      })
    }

    // Encrypt keys inside saved streaming profiles
    if (copy.streamProfiles && Array.isArray(copy.streamProfiles)) {
      copy.streamProfiles = copy.streamProfiles.map((profile) => ({
        ...profile,
        channels: profile.channels.map((ch: StreamChannelConfig) => {
          if (ch.streamKey) {
            return { ...ch, streamKey: this.encrypt(ch.streamKey) }
          }
          return ch
        })
      }))
    }

    return copy
  }

  /**
   * Restore credentials when loading a project from disk.
   */
  public static unsecureProjectState(project: ProjectState): ProjectState {
    const copy = JSON.parse(JSON.stringify(project)) as ProjectState

    // Decrypt primary stream key if present
    if (copy.stream && copy.stream.streamKey) {
      copy.stream.streamKey = this.decrypt(copy.stream.streamKey)
    }

    // Decrypt multi-channel stream keys
    if (copy.streams && Array.isArray(copy.streams)) {
      copy.streams = copy.streams.map((ch: StreamChannelConfig) => {
        if (ch.streamKey) {
          return { ...ch, streamKey: this.decrypt(ch.streamKey) }
        }
        return ch
      })
    }

    // Decrypt keys inside saved streaming profiles
    if (copy.streamProfiles && Array.isArray(copy.streamProfiles)) {
      copy.streamProfiles = copy.streamProfiles.map((profile) => ({
        ...profile,
        channels: profile.channels.map((ch: StreamChannelConfig) => {
          if (ch.streamKey) {
            return { ...ch, streamKey: this.decrypt(ch.streamKey) }
          }
          return ch
        })
      }))
    }

    return copy
  }

  /**
   * Clean project state for public sharing or export:
   * Strips all stream keys, credentials, and local machine-specific absolute user paths.
   */
  public static stripSecretsForExport(project: ProjectState): ProjectState {
    const copy = JSON.parse(JSON.stringify(project)) as ProjectState

    if (copy.stream) {
      copy.stream.streamKey = ''
    }

    if (copy.streams && Array.isArray(copy.streams)) {
      copy.streams = copy.streams.map((ch: StreamChannelConfig) => ({
        ...ch,
        streamKey: ''
      }))
    }

    if (copy.streamProfiles && Array.isArray(copy.streamProfiles)) {
      copy.streamProfiles = copy.streamProfiles.map((profile) => ({
        ...profile,
        channels: profile.channels.map((ch: StreamChannelConfig) => ({
          ...ch,
          streamKey: ''
        }))
      }))
    }

    // Strip personal home directory paths from file sources
    if (copy.inputs && Array.isArray(copy.inputs)) {
      copy.inputs = copy.inputs.map((input) => {
        if (input.kind === 'file' && input.source && input.source.filePath) {
          const fileName = input.source.filePath.split(/[/\\]/).pop() || ''
          return {
            ...input,
            source: {
              ...input.source,
              filePath: fileName // Leave only filename, strip machine directory
            }
          }
        }
        return input
      })
    }

    return copy
  }

  /**
   * Retrieve an individual secret (e.g. API.Bible key) from encrypted persistence.
   */
  public static async getSecret(key: string): Promise<string | null> {
    if (this.memorySecrets.has(key)) {
      const val = this.memorySecrets.get(key)!
      return this.decrypt(val)
    }
    try {
      const file = join(getUserDataDir(), 'secrets.json')
      if (existsSync(file)) {
        const raw = readFileSync(file, 'utf8')
        const data = JSON.parse(raw)
        if (data && typeof data[key] === 'string') {
          return this.decrypt(data[key])
        }
      }
    } catch (err) {
      logger.warn('Security', `Failed to read secret ${key}`, err)
    }
    return null
  }

  /**
   * Persist an individual secret (e.g. API.Bible key) with safeStorage encryption.
   */
  public static async setSecret(key: string, value: string): Promise<void> {
    const encrypted = this.encrypt(value)
    this.memorySecrets.set(key, encrypted)
    try {
      const dir = getUserDataDir()
      if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true })
      }
      const file = join(dir, 'secrets.json')
      let data: Record<string, string> = {}
      if (existsSync(file)) {
        try {
          data = JSON.parse(readFileSync(file, 'utf8'))
        } catch {}
      }
      data[key] = encrypted
      writeFileSync(file, JSON.stringify(data, null, 2), 'utf8')
    } catch (err) {
      logger.warn('Security', `Failed to persist secret ${key}`, err)
    }
  }
}

export const credentialStore = CredentialStore

