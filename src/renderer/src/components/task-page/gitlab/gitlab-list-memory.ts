import type { GitLabWorkItem } from '../../../../../shared/gitlab/gitlab-types'

// The Tasks page unmounts whenever another view shows, and its GitLab rows lived only in its state, so coming back
// (or flipping back to a filter) waited on a full reload with an empty list. The last rows each list query showed
// are kept here for the session; a load shows them at once and replaces them when the refresh lands.

const MAX_REMEMBERED_LISTS = 12
const listsByQueryKey = new Map<string, GitLabWorkItem[]>()

export function recallGitLabList(queryKey: string): GitLabWorkItem[] | null {
  return listsByQueryKey.get(queryKey) ?? null
}

export function rememberGitLabList(queryKey: string, items: GitLabWorkItem[]): void {
  listsByQueryKey.delete(queryKey)
  listsByQueryKey.set(queryKey, items)
  while (listsByQueryKey.size > MAX_REMEMBERED_LISTS) {
    const oldest = listsByQueryKey.keys().next().value
    if (oldest === undefined) {
      return
    }
    listsByQueryKey.delete(oldest)
  }
}

/** Shows what a query showed last while it loads again, instead of an empty list. */
export function showRememberedGitLabList(
  queryKey: string,
  setItems: (items: GitLabWorkItem[]) => void,
  setItemsQueryKey: (queryKey: string) => void
): void {
  const remembered = recallGitLabList(queryKey)
  if (remembered) {
    setItems(remembered)
    setItemsQueryKey(queryKey)
  }
}

/** Only a complete answer stands in for the next load; a partial one would hide a failed project's rows. */
export function rememberCompleteGitLabList(
  queryKey: string,
  items: GitLabWorkItem[],
  errors: readonly string[]
): void {
  if (errors.length === 0) {
    rememberGitLabList(queryKey, items)
  }
}

/** @internal - tests only */
export function forgetGitLabListMemory(): void {
  listsByQueryKey.clear()
}
