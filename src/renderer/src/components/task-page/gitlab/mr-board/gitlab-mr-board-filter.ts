import type {
  GitLabMRDraftFilter,
  GitLabMRInvolvement,
  GitLabWorkItem
} from '../../../../../../shared/gitlab/gitlab-types'
import type { GitLabTaskFilter } from '../../task-page-localized-options'

export type MRPipelineFilter = 'any' | 'failed' | 'running' | 'success'
export type MRApprovalFilter = 'any' | 'needs-mine' | 'pending' | 'approved'
export type MRBoardSort = 'updated' | 'size'

/** Server-side filters (state, who, drafts) plus the ones applied to the loaded rows. */
export type MRBoardFilters = {
  state: GitLabTaskFilter
  involvement: GitLabMRInvolvement | null
  draft: GitLabMRDraftFilter | null
  pipeline: MRPipelineFilter
  approval: MRApprovalFilter
}

export type MRSavedView = { id: string; name: string; filters: MRBoardFilters }

export const DEFAULT_MR_BOARD_FILTERS: MRBoardFilters = {
  state: 'opened',
  involvement: null,
  draft: null,
  pipeline: 'any',
  approval: 'any'
}

const FILTER_KEYS = ['state', 'involvement', 'draft', 'pipeline', 'approval'] as const

export function sameMRBoardFilters(a: MRBoardFilters, b: MRBoardFilters): boolean {
  return FILTER_KEYS.every((key) => a[key] === b[key])
}

function matchesPipeline(item: GitLabWorkItem, filter: MRPipelineFilter): boolean {
  if (filter === 'any') {
    return true
  }
  const status = item.listInsights?.pipeline
  return filter === 'running' ? status === 'running' || status === 'pending' : status === filter
}

function matchesApproval(item: GitLabWorkItem, filter: MRApprovalFilter): boolean {
  if (filter === 'any') {
    return true
  }
  const insights = item.listInsights
  if (!insights) {
    return false
  }
  if (filter === 'needs-mine') {
    return insights.viewerIsReviewer && !insights.approvedByViewer
  }
  const { approvalsGiven: given, approvalsRequired: required } = insights
  // Without a required count (GitLab Free), any approval counts as approved.
  const approved = required === null ? given > 0 : given >= required && given + required > 0
  return filter === 'approved' ? approved : !approved
}

export function matchesMRSearch(item: GitLabWorkItem, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) {
    return true
  }
  return [
    item.title,
    `!${item.number}`,
    item.branchName,
    item.baseRefName,
    item.author,
    item.projectRef?.path
  ].some((field) => field?.toLowerCase().includes(needle))
}

export function mrChangeSize(item: GitLabWorkItem): number {
  return (item.listInsights?.additions ?? 0) + (item.listInsights?.deletions ?? 0)
}

/** Narrows the loaded MR rows by the client-side filters and search, then sorts them. */
export function filterAndSortMRs(
  items: readonly GitLabWorkItem[],
  filters: Pick<MRBoardFilters, 'pipeline' | 'approval'>,
  query: string,
  sort: MRBoardSort
): GitLabWorkItem[] {
  const rows = items.filter(
    (item) =>
      matchesPipeline(item, filters.pipeline) &&
      matchesApproval(item, filters.approval) &&
      matchesMRSearch(item, query)
  )
  return sort === 'size'
    ? rows.sort((a, b) => mrChangeSize(b) - mrChangeSize(a))
    : rows.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
}
