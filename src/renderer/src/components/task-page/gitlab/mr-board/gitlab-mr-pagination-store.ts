import { useSyncExternalStore } from 'react'
import type { Repo } from '../../../../../../shared/repository/repo-types'

/** MRs read per repo and page; small pages keep the first paint and GraphQL enrichment quick. */
export const GITLAB_MR_PAGE_SIZE = 20

export type MRRepoPage = { repo: Repo; page: number; totalPages: number; totalCount: number }

export type MRPaginationSnapshot = {
  /** The list query these pages belong to; a refetch with other filters replaces them. */
  queryKey: string
  repos: MRRepoPage[]
  loadingMore: boolean
  error: string | null
}

let snapshot: MRPaginationSnapshot = { queryKey: '', repos: [], loadingMore: false, error: null }
const listeners = new Set<() => void>()

function publish(next: MRPaginationSnapshot): void {
  snapshot = next
  for (const listener of listeners) {
    listener()
  }
}

export function getMRPagination(): MRPaginationSnapshot {
  return snapshot
}

/** Called by the list loader after each first-page fetch. */
export function recordMRFirstPages(queryKey: string, repos: MRRepoPage[]): void {
  publish({ queryKey, repos, loadingMore: false, error: null })
}

export function updateMRPagination(patch: Partial<MRPaginationSnapshot>): void {
  publish({ ...snapshot, ...patch })
}

export function useMRPagination(): MRPaginationSnapshot {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getMRPagination,
    getMRPagination
  )
}
