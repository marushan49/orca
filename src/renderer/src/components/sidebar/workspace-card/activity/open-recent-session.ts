import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { activateTabAndFocusPane } from '@/lib/workspace/tabs/activate-tab-and-focus-pane'
import { activateAiVaultStructuredSession } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import {
  activateStructuredAgentSessionTab,
  findStructuredAgentSessionTab
} from '@/lib/agent-session/structured-agent-session-tab-activation'
import { structuredLaunchStates } from '@/lib/agent-session/launch/structured-agent-session-launch-state-store'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { ipcOrRuntimeTargetForHostId } from '@/runtime/rpc/targets/runtime-client-target'
import { toRuntimeWorktreeSelector } from '@/runtime/rpc/targets/runtime-worktree-selector'
import { findOriginalAiVaultSessionPane } from '@/components/right-sidebar/ai-vault/session-actions/ai-vault-original-pane'
import { openAiVaultSessionLogInOrca } from '@/components/right-sidebar/ai-vault/session-actions/ai-vault-session-log-open'
import { resumeAiVaultSessionInNewChat } from '@/components/right-sidebar/ai-vault/session-actions/ai-vault-session-resume-in-chat-launch'
import { adoptsCliConversations } from '../../../../../../shared/agent-session/view/structured-agent-cli-conversation-adoption'
import { createNonSecureContextUuid } from '../../../../../../shared/identifiers/non-secure-context-uuid'
import {
  parseRoutableExecutionHostId,
  type ExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import { detectLanguage } from '../../../../../../shared/editor-language/editor-language-detect'
import { aiVaultSessionLogFilePath } from '../../../../../../shared/ai-vault/session-display/ai-vault-session-log-resource'
import type { RuntimeTerminalPathResolution } from '../../../../../../shared/terminal/runtime-terminal-file-path'
import type { AiVaultSession } from '../../../../../../shared/ai-vault/contracts/ai-vault-types'
import { holdNativeChatForPandaOs } from '@/components/native-chat/session/structured/native-chat-pandaos-hold'
import { isPandaOsSessionFile, recentSessionOpenMode } from './recent-session-open-mode'

const opening = new Set<string>()
const resumedChats = new Map<string, { worktreeId: string; sessionId: string }>()

function openSessionHistory(worktreeId: string): void {
  activateAndRevealWorkspace(worktreeId)
  const { setRightSidebarTab, setRightSidebarOpen } = useAppStore.getState()
  setRightSidebarTab('vault')
  setRightSidebarOpen(true)
}

function sessionKey(session: AiVaultSession): string {
  return `${session.executionHostId ?? ''}\n${session.sessionId}`
}

function focusChat(
  worktreeId: string,
  sessionId: string,
  executionHostId?: ExecutionHostId
): boolean {
  const tab = findStructuredAgentSessionTab(useAppStore.getState().unifiedTabsByWorktree, {
    workspaceId: worktreeId,
    sessionId
  })
  return Boolean(
    tab &&
    activateAndRevealWorkspace(worktreeId, executionHostId ? { executionHostId } : undefined) !==
      false &&
    activateStructuredAgentSessionTab({ worktreeId, tabId: tab.id, flashPane: true })
  )
}

/** The chat an earlier click resumed this session in, failed, still starting or open; its id when focused. */
function focusResumedChat(session: AiVaultSession): string | null {
  const known = resumedChats.get(sessionKey(session))
  if (known && focusChat(known.worktreeId, known.sessionId)) {
    return known.sessionId
  }
  const hostId = parseRoutableExecutionHostId(session.executionHostId)?.id
  for (const { intent } of structuredLaunchStates()) {
    if (
      intent.params.resumeFrom?.providerSessionId === session.sessionId &&
      intent.executionHostId === hostId &&
      focusChat(intent.worktreeId, intent.sessionId, intent.executionHostId)
    ) {
      return intent.sessionId
    }
  }
  return null
}

/** A runtime host's log opens through the read grant its host issues for files outside workspaces. */
async function openHostSessionLog(session: AiVaultSession, worktreeId: string): Promise<boolean> {
  const filePath = aiVaultSessionLogFilePath(session)
  const target = ipcOrRuntimeTargetForHostId(session.executionHostId)
  if (!filePath || target?.kind !== 'environment') {
    return false
  }
  const resolved = await callRuntimeRpc<RuntimeTerminalPathResolution>(
    target,
    'files.resolveTerminalPath',
    { worktree: toRuntimeWorktreeSelector(worktreeId), pathText: filePath }
  ).catch(() => null)
  const grant = resolved?.openTarget
  if (grant?.kind !== 'absolute-file') {
    return false
  }
  useAppStore.getState().openFile(
    {
      filePath: grant.absolutePath,
      relativePath: grant.absolutePath,
      worktreeId,
      runtimeEnvironmentId: target.environmentId,
      terminalArtifactGrantId: grant.grantId,
      language: detectLanguage(grant.absolutePath),
      mode: 'edit',
      readOnly: true
    },
    { preview: false }
  )
  return true
}

async function openSessionLog(
  session: AiVaultSession,
  worktreeId: string,
  notice: string
): Promise<void> {
  activateAndRevealWorkspace(worktreeId)
  if (
    (await openAiVaultSessionLogInOrca(session)) ||
    (await openHostSessionLog(session, worktreeId))
  ) {
    toast.info(notice)
    return
  }
  openSessionHistory(worktreeId)
}

async function openSession(session: AiVaultSession, worktreeId: string): Promise<void> {
  const mode = recentSessionOpenMode(session, Date.now())
  const hold = (chatSessionId: string): void => {
    if (isPandaOsSessionFile(session.filePath)) {
      holdNativeChatForPandaOs(chatSessionId, mode === 'pandaos')
    }
  }
  if (session.structuredSession) {
    hold(session.structuredSession.sessionId)
    await activateAiVaultStructuredSession(session)
    return
  }
  const pane = findOriginalAiVaultSessionPane(useAppStore.getState(), session)
  if (pane && activateAndRevealWorkspace(pane.worktreeId) !== false) {
    useAppStore.getState().setActiveTabType('terminal', pane.worktreeId)
    activateTabAndFocusPane(pane.tabId, pane.leafId, { flashFocusedPane: true })
    return
  }
  const focused = focusResumedChat(session)
  if (focused) {
    hold(focused)
    return
  }
  if (!adoptsCliConversations(session.agent)) {
    openSessionHistory(worktreeId)
    return
  }
  if (mode === 'read-only') {
    await openSessionLog(
      session,
      worktreeId,
      translate(
        'worktreeCard.recentSessions.runningElsewhere',
        'This session was just active elsewhere, so its log opens read-only.'
      )
    )
    return
  }
  await resumeAiVaultSessionInNewChat(
    session,
    session.agent,
    worktreeId,
    createNonSecureContextUuid(),
    undefined,
    (tabId) => {
      const tab = useAppStore.getState().getTab(tabId)
      if (tab?.contentType === 'agent-session') {
        resumedChats.set(sessionKey(session), {
          worktreeId: tab.worktreeId,
          sessionId: tab.entityId
        })
        hold(tab.entityId)
      }
    }
  )
}

/** Opens exactly this session: its open tab if any, else its log when it runs elsewhere, else a resumed chat (held read-only while PandaOS writes it). */
export async function openRecentWorktreeSession(
  session: AiVaultSession,
  worktreeId: string
): Promise<void> {
  const key = sessionKey(session)
  if (opening.has(key)) {
    return
  }
  opening.add(key)
  try {
    await openSession(session, worktreeId)
  } finally {
    opening.delete(key)
  }
}
