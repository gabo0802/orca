import { useMemo } from 'react'
import { createNonSecureContextUuid } from '../../../../../../shared/identifiers/non-secure-context-uuid'
import type { TaskPageComposerActionsModel } from '../../use-task-page-composer-actions'
import { isGitLabMRFilter } from '../../task-page-source-context'
import {
  DEFAULT_MR_BOARD_FILTERS,
  filterAndSortMRs,
  sameMRBoardFilters,
  type MRBoardFilters,
  type MRBoardSort
} from './gitlab-mr-board-filter'
import { setMRBoardPrefs, setMRBoardQuery, useMRBoardSnapshot } from './gitlab-mr-board-store'

export function useGitLabMRBoard(model: TaskPageComposerActionsModel) {
  const { prefs, query } = useMRBoardSnapshot()
  const {
    activeGitlabFilter,
    gitlabMRInvolvement,
    gitlabMRDraft,
    displayedGitLabItems,
    setGitlabFilter,
    setGitlabMRInvolvement,
    setGitlabMRDraft,
    setGitlabRefreshNonce
  } = model
  const filters: MRBoardFilters = {
    state: isGitLabMRFilter(activeGitlabFilter) ? activeGitlabFilter : 'opened',
    involvement: gitlabMRInvolvement,
    draft: gitlabMRDraft,
    pipeline: prefs.pipeline,
    approval: prefs.approval
  }

  const setFilters = (next: MRBoardFilters): void => {
    let refetch = false
    if (next.state !== filters.state) {
      setGitlabFilter(next.state)
      refetch = true
    }
    if (next.involvement !== filters.involvement) {
      setGitlabMRInvolvement(next.involvement)
      refetch = true
    }
    if (next.draft !== filters.draft) {
      setGitlabMRDraft(next.draft)
      refetch = true
    }
    if (refetch) {
      setGitlabRefreshNonce((nonce) => nonce + 1)
    }
    if (next.pipeline !== prefs.pipeline || next.approval !== prefs.approval) {
      setMRBoardPrefs({ ...prefs, pipeline: next.pipeline, approval: next.approval })
    }
  }

  const rows = useMemo(
    () =>
      filterAndSortMRs(
        displayedGitLabItems,
        { pipeline: prefs.pipeline, approval: prefs.approval },
        query,
        prefs.sort
      ),
    [displayedGitLabItems, prefs.approval, prefs.pipeline, prefs.sort, query]
  )

  return {
    filters,
    query,
    sort: prefs.sort,
    views: prefs.views,
    rows,
    loadedCount: displayedGitLabItems.length,
    hasInsights: displayedGitLabItems.some((item) => item.listInsights),
    activeViewId: prefs.views.find((view) => sameMRBoardFilters(view.filters, filters))?.id ?? null,
    isDefault: sameMRBoardFilters(filters, DEFAULT_MR_BOARD_FILTERS),
    setFilters,
    patchFilters: (patch: Partial<MRBoardFilters>) => setFilters({ ...filters, ...patch }),
    reset: () => setFilters(DEFAULT_MR_BOARD_FILTERS),
    setQuery: setMRBoardQuery,
    setSort: (sort: MRBoardSort) => setMRBoardPrefs({ ...prefs, sort }),
    saveView: (name: string) =>
      setMRBoardPrefs({
        ...prefs,
        views: [...prefs.views, { id: createNonSecureContextUuid(), name, filters }]
      }),
    removeView: (id: string) =>
      setMRBoardPrefs({ ...prefs, views: prefs.views.filter((view) => view.id !== id) })
  }
}

export type GitLabMRBoard = ReturnType<typeof useGitLabMRBoard>
