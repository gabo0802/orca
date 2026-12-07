import {
  gitLabApiFor,
  type GitLabCapabilityChecks
} from '@/runtime/repository-gitlab/gitlab-owner-api'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type {
  GitLabMRDraftFilter,
  GitLabMRInvolvement,
  GitLabWorkItem,
  ListMergeRequestsResult,
  MRListState
} from '../../../../../../shared/gitlab/gitlab-types'
import type { GitLabDialogRepoSelector } from '../../../gitlab-item-dialog/gitlab-item-dialog-types'
import { GITLAB_MR_PAGE_SIZE, type MRRepoPage } from './gitlab-mr-pagination-store'

export type GitLabMRFirstPageQuery = {
  state: MRListState
  involvement: GitLabMRInvolvement | null
  draft: GitLabMRDraftFilter | null
}

/** Reads a repo's first MR page and notes its page count so the board's Load more can continue it. */
export function fetchGitLabMRFirstPage(
  repo: Repo,
  selector: GitLabDialogRepoSelector,
  query: GitLabMRFirstPageQuery,
  capabilityChecks: GitLabCapabilityChecks,
  firstPages: MRRepoPage[]
): Promise<{ repo: Repo; items: GitLabWorkItem[]; error?: { type?: string; message: string } }> {
  return gitLabApiFor(selector, { capabilityChecks })
    .listMRs({
      ...selector,
      state: query.state,
      ...(query.involvement ? { involvement: query.involvement } : {}),
      ...(query.draft ? { draft: query.draft } : {}),
      page: 1,
      perPage: GITLAB_MR_PAGE_SIZE
    })
    .then((result: ListMergeRequestsResult) => {
      firstPages.push({
        repo,
        page: 1,
        totalPages: result.totalPages || 1,
        totalCount: result.totalCount || 0
      })
      // Non-GitLab repos in mixed selections return not_found; omit them without a false failure banner.
      const error = result.error?.type === 'not_found' ? undefined : result.error
      return { repo, items: result.items, error }
    })
}
