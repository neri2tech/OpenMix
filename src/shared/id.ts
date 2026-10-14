/** Stable id generation. Prefers crypto.randomUUID, falls back for old runtimes. */

let counter = 0

export function createId(prefix: string): string {
  const uuid =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random()
          .toString(36)
          .slice(2, 10)}`
  return `${prefix}_${uuid.replace(/-/g, '').slice(0, 12)}`
}
