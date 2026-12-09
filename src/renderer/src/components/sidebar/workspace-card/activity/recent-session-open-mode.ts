import type { AiVaultSession } from '../../../../../../shared/ai-vault/contracts/ai-vault-types'

export const LIVE_SESSION_WINDOW_MS = 5 * 60_000
/** Longer than Claude's 10-minute Bash timeout, during which a running turn writes nothing. */
export const PANDAOS_LIVE_SESSION_WINDOW_MS = 15 * 60_000

export type RecentSessionOpenMode = 'resume' | 'read-only' | 'pandaos'

export function isPandaOsSessionFile(filePath: string): boolean {
  return filePath.replace(/\\/g, '/').includes('/.pandaos/provider-accounts/')
}

/** A session file written within the window is treated as running elsewhere, where a second writer would corrupt it. */
export function recentSessionOpenMode(
  session: Pick<AiVaultSession, 'filePath' | 'modifiedAt' | 'updatedAt'>,
  now: number
): RecentSessionOpenMode {
  const lastWrite = Math.max(
    Date.parse(session.modifiedAt),
    Date.parse(session.updatedAt ?? '') || 0
  )
  const quietFor = Number.isFinite(lastWrite) ? now - lastWrite : Number.POSITIVE_INFINITY
  if (isPandaOsSessionFile(session.filePath)) {
    return quietFor < PANDAOS_LIVE_SESSION_WINDOW_MS ? 'pandaos' : 'resume'
  }
  return quietFor < LIVE_SESSION_WINDOW_MS ? 'read-only' : 'resume'
}
