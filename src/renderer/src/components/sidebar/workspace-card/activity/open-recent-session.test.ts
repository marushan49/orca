import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiVaultSession } from '../../../../../../shared/ai-vault/contracts/ai-vault-types'

const mocks = vi.hoisted(() => ({
  launches: [] as { intent: Record<string, unknown> }[],
  resume: vi.fn(),
  openLog: vi.fn(),
  activateChatTab: vi.fn(() => true),
  hold: vi.fn(),
  openTabs: new Map<string, { id: string; worktreeId: string; entityId: string }>()
}))

vi.mock('sonner', () => ({ toast: { info: vi.fn(), error: vi.fn() } }))
vi.mock('@/i18n/i18n', () => ({ translate: (_key: string, text: string) => text }))
vi.mock('@/store/index', () => ({
  useAppStore: {
    getState: () => ({
      unifiedTabsByWorktree: {},
      getTab: (tabId: string) =>
        [...mocks.openTabs.values()]
          .filter((tab) => tab.id === tabId)
          .map((tab) => ({ ...tab, contentType: 'agent-session' }))[0] ?? null,
      setRightSidebarTab: vi.fn(),
      setRightSidebarOpen: vi.fn(),
      openFile: vi.fn()
    })
  }
}))
vi.mock('@/lib/workspace/activation/worktree-activation', () => ({
  activateAndRevealWorkspace: () => true
}))
vi.mock('@/lib/workspace/tabs/activate-tab-and-focus-pane', () => ({
  activateTabAndFocusPane: vi.fn()
}))
vi.mock('@/lib/agent-session/open/activate-ai-vault-structured-session', () => ({
  activateAiVaultStructuredSession: vi.fn()
}))
vi.mock('@/lib/agent-session/structured-agent-session-tab-activation', () => ({
  findStructuredAgentSessionTab: (_tabs: unknown, args: { sessionId: string }) =>
    mocks.openTabs.get(args.sessionId) ?? null,
  activateStructuredAgentSessionTab: mocks.activateChatTab
}))
vi.mock('@/lib/agent-session/launch/structured-agent-session-launch-state-store', () => ({
  structuredLaunchStates: () => mocks.launches.values()
}))
vi.mock('@/components/native-chat/session/structured/native-chat-pandaos-hold', () => ({
  holdNativeChatForPandaOs: mocks.hold
}))
vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({ callRuntimeRpc: vi.fn() }))
vi.mock('@/components/right-sidebar/ai-vault/session-actions/ai-vault-original-pane', () => ({
  findOriginalAiVaultSessionPane: () => null
}))
vi.mock('@/components/right-sidebar/ai-vault/session-actions/ai-vault-session-log-open', () => ({
  openAiVaultSessionLogInOrca: mocks.openLog
}))
vi.mock(
  '@/components/right-sidebar/ai-vault/session-actions/ai-vault-session-resume-in-chat-launch',
  () => ({ resumeAiVaultSessionInNewChat: mocks.resume })
)

const { openRecentWorktreeSession } = await import('./open-recent-session')

const quiet = new Date(Date.now() - 60 * 60_000).toISOString()

function claudeSession(filePath: string): AiVaultSession {
  return {
    id: 'row-1',
    agent: 'claude',
    sessionId: 'provider-1',
    executionHostId: 'local',
    filePath,
    modifiedAt: quiet,
    updatedAt: quiet
  } as AiVaultSession
}

describe('openRecentWorktreeSession', () => {
  beforeEach(() => {
    mocks.launches.length = 0
    mocks.resume.mockReset()
    mocks.openLog.mockReset()
    mocks.activateChatTab.mockClear()
    mocks.hold.mockClear()
    mocks.openTabs.clear()
  })

  it('opens a running PandaOS session as a held chat and focuses that chat on the next click', async () => {
    const session = {
      ...claudeSession('/home/u/.pandaos/provider-accounts/claude-team/projects/-r/a.jsonl'),
      modifiedAt: new Date().toISOString()
    }
    mocks.resume.mockImplementation(
      async (...args: [unknown, unknown, unknown, unknown, unknown, (tabId: string) => void]) => {
        mocks.openTabs.set('chat-p', { id: 'tab-p', worktreeId: 'wt-1', entityId: 'chat-p' })
        args[5]('tab-p')
      }
    )
    await openRecentWorktreeSession(session, 'wt-1')
    expect(mocks.openLog).not.toHaveBeenCalled()
    expect(mocks.hold).toHaveBeenLastCalledWith('chat-p', true)
    await openRecentWorktreeSession(session, 'wt-1')
    expect(mocks.resume).toHaveBeenCalledTimes(1)
    expect(mocks.activateChatTab).toHaveBeenCalledWith(
      expect.objectContaining({ worktreeId: 'wt-1', tabId: 'tab-p' })
    )
    await openRecentWorktreeSession({ ...session, modifiedAt: quiet, updatedAt: quiet }, 'wt-1')
    expect(mocks.hold).toHaveBeenLastCalledWith('chat-p', false)
  })

  it('launches once however often the row is clicked while the launch runs', async () => {
    let settle: () => void = () => undefined
    mocks.resume.mockReturnValue(new Promise<void>((resolve) => (settle = resolve)))
    const session = claudeSession('/home/u/.claude/projects/-r/a.jsonl')
    const clicks = [1, 2, 3].map(() => openRecentWorktreeSession(session, 'wt-1'))
    settle()
    await Promise.all(clicks)
    expect(mocks.resume).toHaveBeenCalledTimes(1)
  })

  it('focuses the chat an earlier click resumed, even a failed one, instead of opening another', async () => {
    mocks.openTabs.set('chat-1', { id: 'tab-chat-1', worktreeId: 'wt-1', entityId: 'chat-1' })
    mocks.launches.push({
      intent: {
        sessionId: 'chat-1',
        worktreeId: 'wt-1',
        executionHostId: 'local',
        params: { resumeFrom: { providerSessionId: 'provider-1' } }
      }
    })
    await openRecentWorktreeSession(claudeSession('/home/u/.claude/projects/-r/a.jsonl'), 'wt-1')
    expect(mocks.activateChatTab).toHaveBeenCalledWith(
      expect.objectContaining({ worktreeId: 'wt-1', tabId: 'tab-chat-1' })
    )
    expect(mocks.resume).not.toHaveBeenCalled()
  })
})
