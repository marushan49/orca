import { describe, expect, it } from 'vitest'
import { LIVE_SESSION_WINDOW_MS, recentSessionOpenMode } from './recent-session-open-mode'

const now = Date.parse('2026-12-09T12:00:00.000Z')
const ago = (ms: number) => new Date(now - ms).toISOString()

describe('recentSessionOpenMode', () => {
  it('opens read-only while the session file is still being written', () => {
    expect(recentSessionOpenMode({ modifiedAt: ago(30_000), updatedAt: null }, now)).toBe(
      'read-only'
    )
    expect(
      recentSessionOpenMode(
        { modifiedAt: ago(LIVE_SESSION_WINDOW_MS + 1), updatedAt: ago(1_000) },
        now
      )
    ).toBe('read-only')
  })

  it('resumes once the session has been quiet for the whole window', () => {
    expect(
      recentSessionOpenMode(
        { modifiedAt: ago(LIVE_SESSION_WINDOW_MS + 1), updatedAt: ago(LIVE_SESSION_WINDOW_MS + 1) },
        now
      )
    ).toBe('resume')
    expect(recentSessionOpenMode({ modifiedAt: 'garbage', updatedAt: null }, now)).toBe('resume')
  })
})
