import { useEffect, useState } from 'react'
import { useAppStore } from '@/store/index'
import { getAiVaultResumeWorkspaceExecutionHostId } from '@/lib/agent-session/resume/history/ai-vault-resume-target'
import { getIndexedAllWorktrees } from '@/store/slices/worktrees/listing/worktree-catalog-index'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { aiVaultSessionListArgs } from '@/components/right-sidebar/ai-vault/scanning/ai-vault-session-list-request'
import { aiVaultSessionResultCacheKey } from '@/components/right-sidebar/ai-vault/scanning/ai-vault-session-result-cache'
import { resolveAiVaultHostScopeDefaults } from '@/components/right-sidebar/ai-vault/scope/ai-vault-host-scope'
import type { AiVaultSession } from '../../../../../../shared/ai-vault/contracts/ai-vault-types'
import { createNonSecureContextUuid } from '../../../../../../shared/identifiers/non-secure-context-uuid'
import { isPathInsideOrEqual } from '../../../../../../shared/file-access/cross-platform-path'
import {
  RECENT_SESSIONS_FETCH_LIMIT,
  selectRecentWorktreeSessions
} from './recent-worktree-sessions'

const CACHE_TTL_MS = 60_000
const EMPTY: readonly AiVaultSession[] = []
const cache = new Map<string, { at: number; sessions: readonly AiVaultSession[] }>()
const inFlight = new Map<string, Promise<readonly AiVaultSession[]>>()
let queue: Promise<unknown> = Promise.resolve()

function nestedWorkspacePaths(worktreeId: string, path: string): string[] {
  return getIndexedAllWorktrees(selectWorktreesByRepo(useAppStore.getState()))
    .filter(
      (other) =>
        other.id !== worktreeId && other.path !== path && isPathInsideOrEqual(path, other.path)
    )
    .map((other) => other.path)
}

function request(worktreeId: string, path: string) {
  const executionHostScope = resolveAiVaultHostScopeDefaults(
    getAiVaultResumeWorkspaceExecutionHostId(useAppStore.getState(), worktreeId),
    worktreeId
  ).defaultExecutionHostScope
  return {
    key: aiVaultSessionResultCacheKey(executionHostScope, [path], true),
    sessionRequest: {
      scopePaths: [path],
      scopeOnly: true,
      executionHostScope,
      sessionLimit: RECENT_SESSIONS_FETCH_LIMIT
    }
  }
}

function loadRecentSessions(worktreeId: string, path: string): Promise<readonly AiVaultSession[]> {
  const { key, sessionRequest } = request(worktreeId, path)
  const cached = cache.get(key)
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return Promise.resolve(cached.sessions)
  }
  const pending = inFlight.get(key)
  if (pending) {
    return pending
  }
  const run = queue
    .then(async () => {
      const result = await window.api.aiVault.listSessions(
        aiVaultSessionListArgs(sessionRequest, { requestToken: createNonSecureContextUuid() })
      )
      if (result.cancelled) {
        return EMPTY
      }
      const sessions = selectRecentWorktreeSessions(
        result.sessions,
        path,
        nestedWorkspacePaths(worktreeId, path)
      )
      cache.set(key, { at: Date.now(), sessions })
      return sessions
    })
    .catch(() => EMPTY)
    .finally(() => inFlight.delete(key))
  queue = run
  inFlight.set(key, run)
  return run
}

export function useWorktreeRecentSessions(
  worktreeId: string,
  path: string
): readonly AiVaultSession[] {
  const [sessions, setSessions] = useState<readonly AiVaultSession[]>(EMPTY)
  useEffect(() => {
    let current = true
    void loadRecentSessions(worktreeId, path).then((next) => {
      if (current) {
        setSessions(next)
      }
    })
    return () => {
      current = false
    }
  }, [worktreeId, path])
  return sessions
}
