/**
 * OpenMix session/project file naming.
 *
 * Sessions are saved as `.openmix` files. The content is plain JSON, so older
 * `.json` sessions remain readable and are still accepted wherever a session
 * can be opened.
 */

export const PROJECT_EXTENSION = 'openmix'
export const LEGACY_PROJECT_EXTENSION = 'json'

/** Dialog filters for choosing a session file. */
export const PROJECT_FILE_FILTER = { name: 'OpenMix Session', extensions: [PROJECT_EXTENSION] }
export const PROJECT_OPEN_FILTERS = [
  { name: 'OpenMix Session', extensions: [PROJECT_EXTENSION, LEGACY_PROJECT_EXTENSION] },
  { name: 'All Files', extensions: ['*'] }
]

const lower = (path: string): string => path.trim().toLowerCase()

export function isProjectFile(path: string): boolean {
  return lower(path).endsWith(`.${PROJECT_EXTENSION}`)
}

export function isLegacyProjectFile(path: string): boolean {
  return lower(path).endsWith(`.${LEGACY_PROJECT_EXTENSION}`)
}

/** True for either the current or the legacy session extension. */
export function isOpenableProjectFile(path: string): boolean {
  return isProjectFile(path) || isLegacyProjectFile(path)
}

/** Append `.openmix` unless the name already carries it. */
export function ensureProjectExtension(path: string): string {
  return isProjectFile(path) ? path : `${path}.${PROJECT_EXTENSION}`
}

/** File name without the session extension (current or legacy). */
export function projectStem(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? ''
  return name.replace(/\.(openmix|json)$/i, '')
}
