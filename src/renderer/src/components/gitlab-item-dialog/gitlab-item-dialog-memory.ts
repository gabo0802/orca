import { useCallback, useState } from 'react'
import type { GitLabWorkItemDetails } from '../../../../shared/gitlab/gitlab-types'

// Why: the Tasks page unmounts when another view opens. Remembering the last few items' details and
// tab lets a reopened item paint at once (then refresh) on the tab it was left on.
const MAX_REMEMBERED = 20
const detailsByOwner = new Map<string, GitLabWorkItemDetails>()
const tabByOwner = new Map<string, string>()

function remember<T>(map: Map<string, T>, owner: string, value: T): void {
  map.delete(owner)
  map.set(owner, value)
  if (map.size > MAX_REMEMBERED) {
    const oldest = map.keys().next().value
    if (oldest !== undefined) {
      map.delete(oldest)
    }
  }
}

export function recallGitLabDetails(owner: string | null): GitLabWorkItemDetails | null {
  return owner ? (detailsByOwner.get(owner) ?? null) : null
}

export function rememberGitLabDetails(owner: string | null, details: GitLabWorkItemDetails): void {
  if (owner) {
    remember(detailsByOwner, owner, details)
  }
}

export function useRememberedGitLabTab(
  owner: string | null,
  fallback: string
): [string, (tab: string) => void] {
  const [tab, setTabState] = useState(() => (owner ? tabByOwner.get(owner) : undefined) ?? fallback)
  const setTab = useCallback(
    (next: string): void => {
      setTabState(next)
      if (owner) {
        remember(tabByOwner, owner, next)
      }
    },
    [owner]
  )
  return [tab, setTab]
}

export function forgetGitLabItemDialogMemory(): void {
  detailsByOwner.clear()
  tabByOwner.clear()
}
