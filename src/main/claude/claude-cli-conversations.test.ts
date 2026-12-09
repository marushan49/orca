import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { installClaudeObservedConfigDirs } from '../claude-accounts/profiles/routing/claude-profile-installed-router'
import { ClaudeObservedConfigDirs } from '../claude-accounts/profiles/routing/claude-observed-config-dirs'
import type { StructuredAgentTranscriptImportSettings } from '../native-chat/conversation-adoption/structured-agent-cli-conversations'
import { CLAUDE_CLI_CONVERSATIONS } from './claude-cli-conversations'

describe('Claude resume account homes', () => {
  let root: string | undefined
  afterEach(() => {
    installClaudeObservedConfigDirs(undefined)
    if (root) {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('looks for a resumed conversation in config folders Orca saw Claude use elsewhere', async () => {
    root = mkdtempSync(join(tmpdir(), 'orca-claude-observed-'))
    const wrapperHome = join(root, '.pandaos', 'provider-accounts', 'claude-team')
    mkdirSync(join(wrapperHome, 'projects'), { recursive: true })
    const observedFile = join(root, 'observed.json')
    writeFileSync(observedFile, JSON.stringify([wrapperHome]))
    installClaudeObservedConfigDirs(new ClaudeObservedConfigDirs(observedFile, () => ({})))
    const candidates = await CLAUDE_CLI_CONVERSATIONS.transcriptImport!.accountHomeCandidates({
      settings: {} as StructuredAgentTranscriptImportSettings,
      selectedAccountHome: { variable: 'CLAUDE_CONFIG_DIR', path: join(root, 'selected') }
    })
    expect(candidates).toContainEqual({ variable: 'CLAUDE_CONFIG_DIR', path: wrapperHome })
  })
})
