import type { ProjectGroup } from '../../project/groups/project-group-types'
import { getDistinctProjectGroups } from '../../project/groups/project-groups'
import { compareCodePoints, compareSidebarText } from '../sorting/text-order'
import type { RenderableFolderWorkspace } from '../folders/folder-workspace-lanes'
import { LOCAL_EXECUTION_HOST_ID } from '../../execution-host/execution-host'

type MergedProjectGroups = {
  /** One group per name and parent chain; the host copies it absorbed are gone. */
  groups: readonly ProjectGroup[]
  canonicalIdOf: (groupId: string) => string
}

type Cluster = { id: string; hosts: Set<string> }

/** Display-only merge: same-named groups under the same parent on different hosts show as one group. */
function mergeProjectGroupsByName(projectGroups: readonly ProjectGroup[]): MergedProjectGroups {
  const distinct = getDistinctProjectGroups(projectGroups)
  const byId = new Map(distinct.map((group) => [group.id, group]))
  const depthOf = (group: ProjectGroup): number => {
    const seen = new Set<string>([group.id])
    let depth = 0
    let parent = group.parentGroupId ? byId.get(group.parentGroupId) : undefined
    while (parent && !seen.has(parent.id)) {
      seen.add(parent.id)
      depth += 1
      parent = parent.parentGroupId ? byId.get(parent.parentGroupId) : undefined
    }
    return depth
  }
  const depthById = new Map(distinct.map((group) => [group.id, depthOf(group)]))
  const sorted = [...distinct].sort(
    (left, right) =>
      depthById.get(left.id)! - depthById.get(right.id)! ||
      left.tabOrder - right.tabOrder ||
      compareSidebarText(left.name, right.name) ||
      compareCodePoints(left.executionHostId ?? '', right.executionHostId ?? '') ||
      compareCodePoints(left.id, right.id)
  )
  const canonicalById = new Map<string, string>()
  const clustersByKey = new Map<string, Cluster[]>()
  let merged = false
  for (const group of sorted) {
    const parentId =
      group.parentGroupId && byId.has(group.parentGroupId) ? group.parentGroupId : null
    const parentKey = parentId ? (canonicalById.get(parentId) ?? parentId) : ''
    const key = `${parentKey}\u0000${group.name.trim().toLowerCase()}`
    const host = group.executionHostId ?? ''
    const clusters = clustersByKey.get(key) ?? []
    const cluster = clusters.find((candidate) => !candidate.hosts.has(host))
    if (cluster) {
      cluster.hosts.add(host)
      canonicalById.set(group.id, cluster.id)
      merged = true
    } else {
      clusters.push({ id: group.id, hosts: new Set([host]) })
      clustersByKey.set(key, clusters)
      canonicalById.set(group.id, group.id)
    }
  }
  if (!merged) {
    return { groups: projectGroups, canonicalIdOf: (groupId) => groupId }
  }
  const groups = distinct
    .filter((group) => canonicalById.get(group.id) === group.id)
    .map((group) => {
      const parentId = group.parentGroupId ? canonicalById.get(group.parentGroupId) : undefined
      return parentId && parentId !== group.parentGroupId
        ? { ...group, parentGroupId: parentId }
        : group
    })
  return { groups, canonicalIdOf: (groupId) => canonicalById.get(groupId) ?? groupId }
}

/** The group a project card belongs to: its anchor repo's, else the first host registration that has one. */
function getProjectSectionGroupId(
  entry: {
    repo?: { projectGroupId?: string | null }
    repoIds: ReadonlySet<string>
  },
  repoMap: ReadonlyMap<string, { projectGroupId?: string | null }>,
  canonicalIdOf: (groupId: string) => string
): string | null {
  let groupId = entry.repo?.projectGroupId ?? null
  if (!groupId) {
    for (const repoId of entry.repoIds) {
      groupId = repoMap.get(repoId)?.projectGroupId ?? null
      if (groupId) {
        break
      }
    }
  }
  return groupId ? canonicalIdOf(groupId) : null
}

function remapFolderWorkspaceGroups(
  pairs: readonly RenderableFolderWorkspace[],
  merged: MergedProjectGroups
): RenderableFolderWorkspace[] {
  const groupById = new Map(merged.groups.map((group) => [group.id, group]))
  return pairs.map((pair) => {
    const canonicalId = merged.canonicalIdOf(pair.folderWorkspace.projectGroupId)
    const projectGroup = groupById.get(canonicalId)
    if (canonicalId === pair.folderWorkspace.projectGroupId || !projectGroup) {
      return pair
    }
    return {
      folderWorkspace: {
        ...pair.folderWorkspace,
        projectGroupId: canonicalId,
        executionHostId: pair.folderWorkspace.executionHostId ?? LOCAL_EXECUTION_HOST_ID
      },
      projectGroup
    }
  })
}

export function planMergedProjectGroups(
  storedGroups: readonly ProjectGroup[],
  repoMap: ReadonlyMap<string, { projectGroupId?: string | null }>
) {
  const merged = mergeProjectGroupsByName(storedGroups)
  return {
    groups: merged.groups,
    groupIdOf: (entry: Parameters<typeof getProjectSectionGroupId>[0]) =>
      getProjectSectionGroupId(entry, repoMap, merged.canonicalIdOf),
    remapFolders: (pairs: readonly RenderableFolderWorkspace[]) =>
      remapFolderWorkspaceGroups(pairs, merged)
  }
}
