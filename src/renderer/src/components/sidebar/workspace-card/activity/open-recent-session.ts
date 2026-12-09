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
import { parseRoutableExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import { detectLanguage } from '../../../../../../shared/editor-language/editor-language-detect'
import { aiVaultSessionLogFilePath } from '../../../../../../shared/ai-vault/session-display/ai-vault-session-log-resource'
import type { RuntimeTerminalPathResolution } from '../../../../../../shared/terminal/runtime-terminal-file-path'
import type { AiVaultSession } from '../../../../../../shared/ai-vault/contracts/ai-vault-types'
import { recentSessionOpenMode } from './recent-session-open-mode'

const opening = new Set<string>()

function openSessionHistory(worktreeId: string): void {
  activateAndRevealWorkspace(worktreeId)
  const { setRightSidebarTab, setRightSidebarOpen } = useAppStore.getState()
  setRightSidebarTab('vault')
  setRightSidebarOpen(true)
}

/** A chat an earlier click resumed this session in, failed or still starting. */
function focusResumedChat(session: AiVaultSession): boolean {
  const hostId = parseRoutableExecutionHostId(session.executionHostId)?.id
  const { unifiedTabsByWorktree } = useAppStore.getState()
  for (const { intent } of structuredLaunchStates()) {
    if (
      intent.params.resumeFrom?.providerSessionId !== session.sessionId ||
      intent.executionHostId !== hostId
    ) {
      continue
    }
    const tab = findStructuredAgentSessionTab(unifiedTabsByWorktree, {
      workspaceId: intent.worktreeId,
      sessionId: intent.sessionId
    })
    if (
      tab &&
      activateAndRevealWorkspace(intent.worktreeId, { executionHostId: intent.executionHostId }) !==
        false
    ) {
      return activateStructuredAgentSessionTab({
        worktreeId: intent.worktreeId,
        tabId: tab.id,
        flashPane: true
      })
    }
  }
  return false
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
  const mode = recentSessionOpenMode(session, Date.now())
  if (mode === 'pandaos') {
    await openSessionLog(
      session,
      worktreeId,
      translate(
        'worktreeCard.recentSessions.runsInPandaOs',
        'This session runs in PandaOS, so Orca opens its log read-only.'
      )
    )
    return
  }
  if (focusResumedChat(session)) {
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
    createNonSecureContextUuid()
  )
}

/** Opens exactly this session: its open tab if any, else its log when it runs elsewhere, else a resumed chat. */
export async function openRecentWorktreeSession(
  session: AiVaultSession,
  worktreeId: string
): Promise<void> {
  const key = `${session.executionHostId ?? ''}\n${session.sessionId}`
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
