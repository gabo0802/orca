import { translate } from '@/i18n/i18n'
import { gitLabApiFor } from '@/runtime/repository-gitlab/gitlab-owner-api'
import { useEffect } from 'react'
import type { GitLabWorkItem, GitLabWorkItemDetails } from '../../../../shared/gitlab/gitlab-types'
import type { GitLabDialogRepoSelector } from './gitlab-item-dialog-types'
import type { GitLabItemDialogState } from './use-gitlab-item-dialog-state'

function withoutPartialDetails(shown: GitLabWorkItemDetails | null): GitLabWorkItemDetails | null {
  return shown?.partial ? null : shown
}

/**
 * Fork: the MR reply alone usually lands well before comments, pipeline jobs and files, so it shows first.
 * It only fills an empty dialog: details already showing (remembered, or the full read) are never replaced.
 */
function showMergeRequestSummary(
  item: GitLabWorkItem,
  repoSelector: GitLabDialogRepoSelector,
  setDetails: GitLabItemDialogState['setDetails'],
  isStale: () => boolean
): void {
  gitLabApiFor(repoSelector)
    .workItemDetails({ ...repoSelector, iid: item.number, type: 'mr', summaryOnly: true })
    .then(
      (summary) => {
        if (summary && !isStale()) {
          setDetails((shown) => shown ?? summary)
        }
      },
      // The full read reports failures; a missing summary only means waiting for it.
      () => {}
    )
}

export function useGitLabItemDetailsEffect(
  item: GitLabWorkItem | null,
  repoSelector: GitLabDialogRepoSelector | null,
  state: GitLabItemDialogState
): void {
  const { refreshNonce, setDetails, setEditingDetails, setError, setLoading } = state
  useEffect(() => {
    if (!item || !repoSelector) {
      setDetails(null)
      setLoading(false)
      setError(null)
      setEditingDetails(false)
      return
    }
    let stale = false
    setLoading(true)
    setError(null)
    if (item.type === 'mr') {
      showMergeRequestSummary(item, repoSelector, setDetails, () => stale)
    }
    void gitLabApiFor(repoSelector)
      .workItemDetails({ ...repoSelector, iid: item.number, type: item.type })
      .then((data) => {
        if (stale) {
          return
        }
        if (!data) {
          // A summary shown meanwhile would leave its tabs empty; the error shows instead.
          setDetails(withoutPartialDetails)
          // Main returns null for any failed read, not only a missing item.
          setError(
            translate(
              'auto.components.GitLabItemDialog.itemLoadFailed',
              'Could not load this item. Refresh to try again.'
            )
          )
          return
        }
        setDetails(data as GitLabWorkItemDetails)
      })
      .catch((err) => {
        if (!stale) {
          setDetails(withoutPartialDetails)
          setError(err instanceof Error ? err.message : String(err))
        }
      })
      .finally(() => {
        if (!stale) {
          setLoading(false)
        }
      })
    return () => {
      stale = true
    }
  }, [item, refreshNonce, repoSelector, setDetails, setEditingDetails, setError, setLoading])
}

export function useGitLabItemScopeResetEffect(
  detailsOwner: string | null,
  state: GitLabItemDialogState
): void {
  const {
    setActionInFlight,
    setBodyDraft,
    setCommentSubmitting,
    setDetailsSaving,
    setEditingDetails,
    setExpandedJobId,
    setJobTraceById,
    setLabelDraft,
    setLabelOptions,
    setLabelOptionsLoading,
    setRetryingJobId,
    setReviewerDraftId,
    setReviewerOptions,
    setReviewerOptionsLoading,
    setReviewerUpdating,
    setTitleDraft
  } = state
  // Reset item-scoped provider state here; render already resets the top-level draft before paint.
  // Busy flags too: a write for the previous target no longer releases them once the target changes.
  useEffect(() => {
    setEditingDetails(false)
    setDetailsSaving(false)
    setActionInFlight(null)
    setCommentSubmitting(false)
    setTitleDraft('')
    setBodyDraft('')
    setLabelDraft('')
    setLabelOptions(null)
    setLabelOptionsLoading(false)
    setReviewerOptions(null)
    setReviewerOptionsLoading(false)
    setReviewerUpdating(false)
    setReviewerDraftId('')
    setExpandedJobId(null)
    setJobTraceById({})
    setRetryingJobId(null)
  }, [
    detailsOwner,
    setActionInFlight,
    setBodyDraft,
    setCommentSubmitting,
    setDetailsSaving,
    setEditingDetails,
    setExpandedJobId,
    setJobTraceById,
    setLabelDraft,
    setLabelOptions,
    setLabelOptionsLoading,
    setRetryingJobId,
    setReviewerDraftId,
    setReviewerOptions,
    setReviewerOptionsLoading,
    setReviewerUpdating,
    setTitleDraft
  ])
}
