import { describe, expect, it } from 'vitest'
import {
  LIVE_SESSION_WINDOW_MS,
  PANDAOS_LIVE_SESSION_WINDOW_MS,
  recentSessionOpenMode
} from './recent-session-open-mode'

const now = Date.parse('2026-12-09T12:00:00.000Z')
const ago = (ms: number) => new Date(now - ms).toISOString()
const filePath = '/home/u/.claude/projects/-repo/a.jsonl'

describe('recentSessionOpenMode', () => {
  it('opens read-only while the session file is still being written', () => {
    expect(recentSessionOpenMode({ filePath, modifiedAt: ago(30_000), updatedAt: null }, now)).toBe(
      'read-only'
    )
    expect(
      recentSessionOpenMode(
        { filePath, modifiedAt: ago(LIVE_SESSION_WINDOW_MS + 1), updatedAt: ago(1_000) },
        now
      )
    ).toBe('read-only')
  })

  it('resumes once the session has been quiet for the whole window', () => {
    expect(
      recentSessionOpenMode(
        {
          filePath,
          modifiedAt: ago(LIVE_SESSION_WINDOW_MS + 1),
          updatedAt: ago(LIVE_SESSION_WINDOW_MS + 1)
        },
        now
      )
    ).toBe('resume')
    expect(recentSessionOpenMode({ filePath, modifiedAt: 'garbage', updatedAt: null }, now)).toBe(
      'resume'
    )
  })

  it('holds a PandaOS transcript while PandaOS may still be in a turn, then resumes it', () => {
    for (const path of [
      '/home/u/.pandaos/provider-accounts/claude-team/projects/-repo/a.jsonl',
      'C:\\Users\\u\\.pandaos\\provider-accounts\\claude-team\\projects\\a.jsonl'
    ]) {
      expect(
        recentSessionOpenMode(
          { filePath: path, modifiedAt: ago(12 * 60_000), updatedAt: null },
          now
        )
      ).toBe('pandaos')
      expect(
        recentSessionOpenMode(
          { filePath: path, modifiedAt: ago(PANDAOS_LIVE_SESSION_WINDOW_MS + 1), updatedAt: null },
          now
        )
      ).toBe('resume')
    }
  })
})
