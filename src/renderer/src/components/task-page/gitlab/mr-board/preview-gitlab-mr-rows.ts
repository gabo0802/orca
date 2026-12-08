import { gitLabApiFor } from '@/runtime/repository-gitlab/gitlab-owner-api'
import { mapSettledWithConcurrency } from '../../../../../../shared/concurrency/map-with-concurrency'
import { getRepoExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { GitLabWorkItem } from '../../../../../../shared/gitlab/gitlab-types'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { GitLabDialogRepoSelector } from '../../../gitlab-item-dialog/gitlab-item-dialog-types'
import type { MRBoardPrefs } from './gitlab-mr-board-prefs'
import { readMRBoardPrefs } from './gitlab-mr-board-store'
import type { GitLabMRFirstPageQuery } from './fetch-gitlab-mr-first-page'
import { GITLAB_MR_PAGE_SIZE } from './gitlab-mr-pagination-store'

// Fork: the board's pipeline, approval and size columns come from a GraphQL read that runs after the MR list.
// A second list read without them usually lands a round earlier, so its rows show first and the full list
// replaces them. Both reads start together; the preview is dropped whenever it could mislead.

const PREVIEW_CONCURRENCY = 6

/** Pipeline and approval filters and the size sort read the columns, so rows without them would sort or hide wrongly. */
export function boardNeedsListInsights(
  prefs: Pick<MRBoardPrefs, 'pipeline' | 'approval' | 'sort'>
): boolean {
  return prefs.pipeline !== 'any' || prefs.approval !== 'any' || prefs.sort === 'size'
}

export function previewGitLabMRRows(
  repos: readonly Repo[],
  selectorFor: (repo: Repo) => GitLabDialogRepoSelector,
  query: GitLabMRFirstPageQuery,
  show: (rows: GitLabWorkItem[]) => void
): void {
  if (repos.length === 0 || boardNeedsListInsights(readMRBoardPrefs())) {
    return
  }
  void mapSettledWithConcurrency(repos, PREVIEW_CONCURRENCY, async (repo) => {
    const selector = selectorFor(repo)
    const result = await gitLabApiFor(selector).listMRs({
      ...selector,
      state: query.state,
      ...(query.involvement ? { involvement: query.involvement } : {}),
      ...(query.draft ? { draft: query.draft } : {}),
      page: 1,
      perPage: GITLAB_MR_PAGE_SIZE,
      skipInsights: true
    })
    // A failed project would vanish from a preview; the full read reports it, so skip the preview instead.
    if (result.error && result.error.type !== 'not_found') {
      throw new Error(result.error.message)
    }
    const repoHostId = getRepoExecutionHostId(repo)
    return result.items.map((item) => ({ ...item, repoId: repo.id, repoHostId }))
  }).then((results) => {
    const rows: GitLabWorkItem[] = []
    for (const result of results) {
      if (result.status !== 'fulfilled') {
        return
      }
      rows.push(...result.value)
    }
    // The filters may have changed while the reads ran.
    if (boardNeedsListInsights(readMRBoardPrefs())) {
      return
    }
    show(rows.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')))
  })
}
