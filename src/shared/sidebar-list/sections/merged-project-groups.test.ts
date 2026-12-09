import { describe, expect, it } from 'vitest'
import type { ProjectGroup } from '../../project/groups/project-group-types'
import { planMergedProjectGroups } from './merged-project-groups'

function group(id: string, name: string, host: string, parentGroupId: string | null = null) {
  return {
    id,
    name,
    parentPath: null,
    executionHostId: host,
    parentGroupId,
    createdFrom: 'manual',
    tabOrder: 0,
    isCollapsed: false,
    color: null,
    createdAt: 0,
    updatedAt: 0
  } as ProjectGroup
}

const noRepos = new Map<string, { projectGroupId?: string | null }>()

describe('planMergedProjectGroups', () => {
  it('shows same-named groups of different hosts once, children included', () => {
    const merged = planMergedProjectGroups(
      [
        group('a-work', ' 9elf26 ', 'host-a'),
        group('b-work', '9ELF26', 'host-b'),
        group('a-sub', 'Apps', 'host-a', 'a-work'),
        group('b-sub', 'apps', 'host-b', 'b-work')
      ],
      noRepos
    )
    expect(merged.groups.map((entry) => entry.id)).toEqual(['a-work', 'a-sub'])
    expect(merged.groupIdOf({ repo: { projectGroupId: 'b-sub' }, repoIds: new Set() })).toBe(
      'a-sub'
    )
  })

  it('keeps same-named groups of one host and different parents apart', () => {
    const groups = [
      group('p1', 'Privat', 'host-a'),
      group('p2', 'Privat', 'host-a'),
      group('x', 'X', 'host-a'),
      group('x-privat', 'Privat', 'host-b', 'x')
    ]
    expect(planMergedProjectGroups(groups, noRepos).groups).toBe(groups)
  })

  it('files a merged card under the group of the first host registration that has one', () => {
    const repoMap = new Map([
      ['ags2-a', { projectGroupId: null }],
      ['ags2-b', { projectGroupId: 'b-work' }]
    ])
    const merged = planMergedProjectGroups(
      [group('a-work', '9elf26', 'host-a'), group('b-work', '9elf26', 'host-b')],
      repoMap
    )
    expect(
      merged.groupIdOf({ repo: repoMap.get('ags2-a'), repoIds: new Set(['ags2-a', 'ags2-b']) })
    ).toBe('a-work')
  })
})
