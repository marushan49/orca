import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { activateTabAndFocusPane } from '@/lib/workspace/tabs/activate-tab-and-focus-pane'
import { activateAiVaultStructuredSession } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import { findOriginalAiVaultSessionPane } from '@/components/right-sidebar/ai-vault/session-actions/ai-vault-original-pane'
import { openAiVaultSessionLogInOrca } from '@/components/right-sidebar/ai-vault/session-actions/ai-vault-session-log-open'
import { resumeAiVaultSessionInNewChat } from '@/components/right-sidebar/ai-vault/session-actions/ai-vault-session-resume-in-chat-launch'
import { adoptsCliConversations } from '../../../../../../shared/agent-session/view/structured-agent-cli-conversation-adoption'
import { createNonSecureContextUuid } from '../../../../../../shared/identifiers/non-secure-context-uuid'
import type { AiVaultSession } from '../../../../../../shared/ai-vault/contracts/ai-vault-types'
import { recentSessionOpenMode } from './recent-session-open-mode'

function openSessionHistory(worktreeId: string): void {
  activateAndRevealWorkspace(worktreeId)
  const { setRightSidebarTab, setRightSidebarOpen } = useAppStore.getState()
  setRightSidebarTab('vault')
  setRightSidebarOpen(true)
}

/** Opens exactly this session: its open tab if any, else its log when it is running elsewhere, else a resumed chat. */
export async function openRecentWorktreeSession(
  session: AiVaultSession,
  worktreeId: string
): Promise<void> {
  if (session.structuredSession) {
    await activateAiVaultStructuredSession(session)
    return
  }
  const pane = findOriginalAiVaultSessionPane(useAppStore.getState(), session)
  if (pane && activateAndRevealWorkspace(pane.worktreeId) !== false) {
    useAppStore.getState().setActiveTabType('terminal', pane.worktreeId)
    activateTabAndFocusPane(pane.tabId, pane.leafId, { flashFocusedPane: true })
    return
  }
  if (!adoptsCliConversations(session.agent)) {
    openSessionHistory(worktreeId)
    return
  }
  if (recentSessionOpenMode(session, Date.now()) === 'read-only') {
    activateAndRevealWorkspace(worktreeId)
    if (await openAiVaultSessionLogInOrca(session)) {
      toast.info(
        translate(
          'worktreeCard.recentSessions.runningElsewhere',
          'This session was just active elsewhere, so its log opens read-only.'
        )
      )
      return
    }
    openSessionHistory(worktreeId)
    return
  }
  await resumeAiVaultSessionInNewChat(
    session,
    session.agent,
    worktreeId,
    createNonSecureContextUuid()
  )
}
