import { translate } from '@/i18n/i18n'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import { gitLabApiFor } from '@/runtime/repository-gitlab/gitlab-owner-api'
import { mapSettledWithConcurrency } from '../../../../../../shared/concurrency/map-with-concurrency'
import { getRepoExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type {
  GitLabWorkItem,
  ListMergeRequestsResult
} from '../../../../../../shared/gitlab/gitlab-types'
import type { TaskPageComposerActionsModel } from '../../use-task-page-composer-actions'
import { isGitLabMRFilter } from '../../task-page-source-context'
import {
  GITLAB_TASK_FETCH_CONCURRENCY,
  gitLabTaskRepoSelector
} from '../use-task-page-gitlab-loading'
import {
  GITLAB_MR_PAGE_SIZE,
  getMRPagination,
  updateMRPagination,
  useMRPagination,
  type MRRepoPage
} from './gitlab-mr-pagination-store'

function rowKey(item: GitLabWorkItem): string {
  return `${item.repoId}:${item.repoHostId ?? ''}:${item.id}`
}

export function useGitLabMRPagination(model: TaskPageComposerActionsModel) {
  const pagination = useMRPagination()
  const { gitlabListQueryKey, activeGitlabFilter, gitlabMRInvolvement, gitlabMRDraft } = model
  // Pages recorded for an older query (filters changed, refetch in flight) are not offered.
  const current = pagination.queryKey === gitlabListQueryKey
  const withMore = current ? pagination.repos.filter((entry) => entry.page < entry.totalPages) : []
  const totalCount = current
    ? pagination.repos.reduce((sum, entry) => sum + entry.totalCount, 0)
    : 0

  const loadMore = async (): Promise<void> => {
    const queryKey = pagination.queryKey
    if (pagination.loadingMore || withMore.length === 0 || !isGitLabMRFilter(activeGitlabFilter)) {
      return
    }
    updateMRPagination({ loadingMore: true, error: null })
    const results = await mapSettledWithConcurrency(
      withMore,
      GITLAB_TASK_FETCH_CONCURRENCY,
      (entry) => {
        const selector = gitLabTaskRepoSelector(entry.repo)
        const page = entry.page + 1
        return gitLabApiFor(selector)
          .listMRs({
            ...selector,
            state: activeGitlabFilter,
            ...(gitlabMRInvolvement ? { involvement: gitlabMRInvolvement } : {}),
            ...(gitlabMRDraft ? { draft: gitlabMRDraft } : {}),
            page,
            perPage: GITLAB_MR_PAGE_SIZE
          })
          .then((result: ListMergeRequestsResult) => ({ entry, page, result }))
      }
    )
    // A refetch with other filters while this page loaded owns the list now.
    if (getMRPagination().queryKey !== queryKey) {
      return
    }
    const added: GitLabWorkItem[] = []
    const advanced = new Map<MRRepoPage, MRRepoPage>()
    let error: string | null = null
    for (const settled of results) {
      if (settled.status !== 'fulfilled') {
        error ??=
          readIpcErrorDetail(settled.reason) ??
          translate(
            'auto.components.TaskPage.gitlabBoardLoadMoreFailed',
            'Could not load more merge requests. Try again.'
          )
        continue
      }
      const { entry, page, result } = settled.value
      if (result.error) {
        error ??= result.error.message
        continue
      }
      const repoHostId = getRepoExecutionHostId(entry.repo)
      for (const item of result.items) {
        added.push({ ...item, repoId: entry.repo.id, repoHostId })
      }
      advanced.set(entry, {
        ...entry,
        page,
        totalPages: Math.max(result.totalPages, page),
        totalCount: result.totalCount || entry.totalCount
      })
    }
    model.setGitlabItems((previous) => {
      const seen = new Set(previous.map(rowKey))
      const merged = [...previous, ...added.filter((item) => !seen.has(rowKey(item)))]
      return merged.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
    })
    updateMRPagination({
      repos: getMRPagination().repos.map((entry) => advanced.get(entry) ?? entry),
      loadingMore: false,
      error
    })
  }

  return {
    hasMore: withMore.length > 0,
    loadingMore: current && pagination.loadingMore,
    error: current ? pagination.error : null,
    totalCount,
    loadMore
  }
}
