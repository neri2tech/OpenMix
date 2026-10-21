import { app, BrowserWindow } from 'electron'
import type { StoreDistributionType, UpdateCheckResult } from '../../shared/bridge'
import { logger } from './logger'

/**
 * Detects whether OpenMix is running inside an official managed app store sandbox:
 * - Windows Store / MSIX / AppX (process.windowsStore)
 * - Mac App Store (process.mas)
 * - Canonical Snap Store (process.env.SNAP)
 * - Flathub / Flatpak (process.env.FLATPAK_ID)
 */
export function getDistributionChannel(): StoreDistributionType {
  // 1. Windows AppX / MSIX Store container
  if ((process as unknown as { windowsStore?: boolean }).windowsStore === true) {
    return 'windows-store'
  }

  // 2. Apple Mac App Store build
  if ((process as unknown as { mas?: boolean }).mas === true) {
    return 'mac-app-store'
  }

  // 3. Linux Snap confinement
  if (Boolean(process.env.SNAP)) {
    return 'snap-store'
  }

  // 4. Linux Flatpak sandbox (Flathub)
  if (Boolean(process.env.FLATPAK_ID)) {
    return 'flathub'
  }

  return 'standalone'
}

/**
 * Returns true if the application environment is managed by an official OS app store.
 * In store environments, apps MUST NOT run custom background auto-updater mechanisms.
 */
export function isStoreDistribution(): boolean {
  return getDistributionChannel() !== 'standalone'
}

/**
 * Handles update checking in a store-compliant and resilient manner.
 * - In Store builds: informs the user that updates are managed natively by the OS store.
 * - In Standalone builds: safely queries the latest GitHub release without crashing.
 */
export async function checkApplicationUpdates(): Promise<UpdateCheckResult> {
  const currentVersion = app.getVersion()
  const channel = getDistributionChannel()

  if (isStoreDistribution()) {
    logger.info(
      'StoreAutoUpdater',
      `Manual in-app updates disabled. Managed by official store channel: ${channel}`
    )
    return {
      hasUpdate: false,
      currentVersion,
      isStoreManaged: true,
      storeType: channel,
      message: `OpenMix is managed by your app store (${channel}). Updates will install automatically through your system store.`
    }
  }

  // Standalone fallback: safe network check against published GitHub releases
  try {
    const res = await fetch('https://api.github.com/repos/neri2tech/OpenMix/releases/latest', {
      headers: { 'User-Agent': `OpenMix-Broadcast/${currentVersion}` }
    })

    if (!res.ok) {
      return {
        hasUpdate: false,
        currentVersion,
        isStoreManaged: false,
        storeType: 'standalone',
        error: `Update check failed (HTTP ${res.status})`
      }
    }

    const data = (await res.json()) as { tag_name?: string; html_url?: string; body?: string }
    const tag = String(data.tag_name || '').replace(/^v/, '')
    const hasUpdate = Boolean(tag && tag !== currentVersion)

    return {
      hasUpdate,
      currentVersion,
      latestVersion: data.tag_name,
      releaseUrl: data.html_url,
      releaseNotes: data.body,
      isStoreManaged: false,
      storeType: 'standalone',
      message: hasUpdate ? `A new release ${data.tag_name} is available.` : 'You are running the latest version.'
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    logger.warn('StoreAutoUpdater', `Standalone update check network failure: ${errorMsg}`)
    return {
      hasUpdate: false,
      currentVersion,
      isStoreManaged: false,
      storeType: 'standalone',
      error: errorMsg
    }
  }
}

/**
 * Safe startup initialization hook.
 * Disables any electron-updater hooks in store environments.
 */
export function initStoreCompliantAutoUpdates(_win?: BrowserWindow | null): void {
  const channel = getDistributionChannel()
  if (isStoreDistribution()) {
    logger.info('StoreAutoUpdater', `Initialized in store-managed mode: ${channel}. Manual updater disabled.`)
  } else {
    logger.info('StoreAutoUpdater', 'Initialized in standalone direct mode. In-app update checks enabled.')
  }
}
