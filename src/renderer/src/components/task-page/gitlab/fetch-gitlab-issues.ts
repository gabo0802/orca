import { gitLabApiFor } from '@/runtime/repository-gitlab/gitlab-owner-api'
import type { GitLabWorkItem } from '../../../../../shared/gitlab/gitlab-types'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { GitLabDialogRepoSelector } from '../../gitlab-item-dialog/gitlab-item-dialog-types'

/** Reads a repo's open issues for the Tasks list (moved out of the loading hook in the fork). */
export async function fetchGitLabIssues(
  repo: Repo,
  selector: GitLabDialogRepoSelector,
  assignedToMe: boolean
): Promise<{ repo: Repo; items: GitLabWorkItem[]; error?: { type?: string; message: string } }> {
  const result = await gitLabApiFor(selector).listIssues({
    ...selector,
    state: 'opened',
    assignee: assignedToMe ? '@me' : undefined,
    limit: 50
  })
  // Non-GitLab repos in mixed selections return not_found; omit them without a false failure banner.
  const error = result.error?.type === 'not_found' ? undefined : result.error
  return { repo, items: result.items, error }
}
