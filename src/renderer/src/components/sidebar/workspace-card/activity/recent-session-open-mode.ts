import type { AiVaultSession } from '../../../../../../shared/ai-vault/contracts/ai-vault-types'

export const LIVE_SESSION_WINDOW_MS = 5 * 60_000

export type RecentSessionOpenMode = 'resume' | 'read-only'

/** A session file written within the window is treated as running elsewhere, where a second writer would corrupt it. */
export function recentSessionOpenMode(
  session: Pick<AiVaultSession, 'modifiedAt' | 'updatedAt'>,
  now: number
): RecentSessionOpenMode {
  const lastWrite = Math.max(
    Date.parse(session.modifiedAt),
    Date.parse(session.updatedAt ?? '') || 0
  )
  return Number.isFinite(lastWrite) && now - lastWrite < LIVE_SESSION_WINDOW_MS
    ? 'read-only'
    : 'resume'
}
