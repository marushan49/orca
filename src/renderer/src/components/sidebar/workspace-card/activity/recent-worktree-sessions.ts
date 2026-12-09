import {
  aiVaultSessionInScope,
  createAiVaultScopeCwdMatcher
} from '../../../../../../shared/ai-vault/scanning/ai-vault-scope-cwd-match'
import type { AiVaultSession } from '../../../../../../shared/ai-vault/contracts/ai-vault-types'

export const RECENT_SESSIONS_SHOWN = 3
export const RECENT_SESSIONS_FETCH_LIMIT = 15

export function sessionActivityTime(session: AiVaultSession): number {
  const time = Date.parse(session.updatedAt ?? session.createdAt ?? session.modifiedAt)
  return Number.isFinite(time) ? time : 0
}

/** Newest named sessions inside the workspace, leaving out those that belong to a workspace nested in it. */
export function selectRecentWorktreeSessions(
  sessions: readonly AiVaultSession[],
  workspacePath: string,
  nestedWorkspacePaths: readonly string[] = [],
  shown = RECENT_SESSIONS_SHOWN
): AiVaultSession[] {
  const inWorkspace = createAiVaultScopeCwdMatcher([workspacePath])
  const inNested =
    nestedWorkspacePaths.length > 0 ? createAiVaultScopeCwdMatcher(nestedWorkspacePaths) : null
  return sessions
    .filter(
      (session) =>
        session.titleKind !== 'fallback' &&
        session.title.trim().length > 0 &&
        aiVaultSessionInScope(inWorkspace, session) &&
        !(inNested && aiVaultSessionInScope(inNested, session))
    )
    .sort((a, b) => sessionActivityTime(b) - sessionActivityTime(a))
    .slice(0, shown)
}
