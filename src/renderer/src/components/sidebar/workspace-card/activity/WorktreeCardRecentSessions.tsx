import React from 'react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { getTranslatedExecutionHostLabel } from '@/runtime/hosts/display/execution-host-label'
import { useAppStore } from '@/store/index'
import { useNow } from '@/lib/window-activity/use-now'
import { sessionModelLabel } from '../../../../../../shared/ai-vault/session-display/ai-vault-session-display'
import { sessionActivityTime } from './recent-worktree-sessions'
import { useWorktreeRecentSessions } from './use-worktree-recent-sessions'

type Props = {
  worktreeId: string
  path: string
  hostLabel?: string
  className?: string
}

function openSessionHistory(worktreeId: string): void {
  activateAndRevealWorkspace(worktreeId)
  const { setRightSidebarTab, setRightSidebarOpen } = useAppStore.getState()
  setRightSidebarTab('vault')
  setRightSidebarOpen(true)
}

export default React.memo(function WorktreeCardRecentSessions({
  worktreeId,
  path,
  hostLabel,
  className
}: Props) {
  const t = useTranslate()
  const locale = useIntlLocale()
  const sessions = useWorktreeRecentSessions(worktreeId, path)
  const now = useNow(60_000, sessions.length > 0)
  if (sessions.length === 0) {
    return null
  }
  return (
    <div
      className={cn('flex min-w-0 flex-col gap-0.5', className)}
      aria-label={t('worktreeCard.recentSessions.label', 'Recent sessions')}
    >
      {sessions.map((session) => {
        const meta = [
          sessionModelLabel(session),
          hostLabel ?? getTranslatedExecutionHostLabel(session.executionHostId, t),
          formatUiShortTimeAgo(sessionActivityTime(session), locale, now)
        ].filter(Boolean)
        return (
          <button
            key={session.id}
            type="button"
            className="flex min-w-0 flex-col rounded-sm px-1 py-0.5 text-left hover:bg-sidebar-accent"
            onClick={(event) => {
              event.stopPropagation()
              openSessionHistory(worktreeId)
            }}
          >
            <span className="flex min-w-0 items-center gap-1 text-xs text-foreground">
              <AgentIcon agent={session.agent} size={12} />
              <span className="min-w-0 truncate">{session.title}</span>
            </span>
            <span className="truncate text-3xs text-muted-foreground">{meta.join(' · ')}</span>
          </button>
        )
      })}
    </div>
  )
})
