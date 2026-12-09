import { describe, expect, it } from 'vitest'
import type { AiVaultSession } from '../../../../../../shared/ai-vault/contracts/ai-vault-types'
import { selectRecentWorktreeSessions } from './recent-worktree-sessions'

function session(id: string, over: Partial<AiVaultSession>): AiVaultSession {
  return {
    id,
    title: id,
    cwd: '/repo',
    updatedAt: '2026-01-01T00:00:00.000Z',
    modifiedAt: '2026-01-01T00:00:00.000Z',
    ...over
  } as AiVaultSession
}

describe('selectRecentWorktreeSessions', () => {
  it('keeps newest named sessions of the workspace and drops fallback titles and nested workspaces', () => {
    const picked = selectRecentWorktreeSessions(
      [
        session('old', { updatedAt: '2026-01-01T00:00:00.000Z', titleKind: 'named' }),
        session('new', { updatedAt: '2026-03-01T00:00:00.000Z' }),
        session('system-text', { updatedAt: '2026-04-01T00:00:00.000Z', titleKind: 'fallback' }),
        session('nested', { cwd: '/repo/.worktrees/x', updatedAt: '2026-05-01T00:00:00.000Z' }),
        session('elsewhere', { cwd: '/other', updatedAt: '2026-06-01T00:00:00.000Z' }),
        session('blank', { title: '  ', updatedAt: '2026-07-01T00:00:00.000Z' })
      ],
      '/repo',
      ['/repo/.worktrees/x']
    )
    expect(picked.map((s) => s.id)).toEqual(['new', 'old'])
  })

  it('caps the list at three', () => {
    const many = [1, 2, 3, 4].map((n) =>
      session(`s${n}`, { updatedAt: `2026-0${n}-01T00:00:00.000Z` })
    )
    expect(selectRecentWorktreeSessions(many, '/repo').map((s) => s.id)).toEqual(['s4', 's3', 's2'])
  })
})
