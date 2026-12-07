import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { localizeTextGenerationResult } from '@/lib/text-generation/text-generation-error-copy'
import { forgeCredentialTarget } from '@/runtime/source-control/forge/forge-credential-target'
import type {
  GitLabWorkItem,
  GitLabWorkItemDetails
} from '../../../../../shared/gitlab/gitlab-types'
import type { ReviewGuideGenerationContext } from '../../../../../shared/review-guide/review-guide-types'
import type { GitLabDialogRepoSelector } from '../gitlab-item-dialog-types'
import {
  loadReviewGuide,
  saveReviewGuide,
  type StoredReviewGuide
} from './gitlab-review-guide-storage'

type Args = {
  storageKey: string
  item: GitLabWorkItem
  details: GitLabWorkItemDetails | null
  repoSelector: GitLabDialogRepoSelector | null
}

function isLocalRepo(selector: GitLabDialogRepoSelector): boolean {
  try {
    return forgeCredentialTarget(selector).kind === 'local'
  } catch {
    return false
  }
}

function generationContext(
  item: GitLabWorkItem,
  details: GitLabWorkItemDetails
): ReviewGuideGenerationContext {
  const branchName = details.item.branchName ?? item.branchName
  const baseRefName = details.item.baseRefName ?? item.baseRefName
  return {
    title: details.item.title || item.title,
    description: details.body,
    ...(branchName ? { sourceBranch: branchName } : {}),
    ...(baseRefName ? { targetBranch: baseRefName } : {}),
    files: (details.files ?? []).map((file) => ({
      path: file.path,
      ...(file.oldPath ? { oldPath: file.oldPath } : {}),
      status: file.status,
      additions: file.additions,
      deletions: file.deletions,
      isBinary: file.isBinary,
      ...(file.diff ? { diff: file.diff } : {})
    }))
  }
}

/** Guide state for one MR; the caller keys the owning component by `storageKey`. */
export function useGitLabReviewGuide({ storageKey, item, details, repoSelector }: Args) {
  const t = useTranslate()
  const [stored, setStored] = useState<StoredReviewGuide | null>(() => loadReviewGuide(storageKey))
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requestRef = useRef<string | null>(null)

  const commit = useCallback(
    (next: StoredReviewGuide | null) => {
      setStored(next)
      saveReviewGuide(storageKey, next)
    },
    [storageKey]
  )

  const cancel = useCallback(() => {
    const requestId = requestRef.current
    requestRef.current = null
    setGenerating(false)
    if (requestId) {
      void window.api.reviewGuide.cancel({ requestId }).catch(() => undefined)
    }
  }, [])

  // A guide still generating when the pane closes or switches MR is abandoned, not left running.
  useEffect(() => cancel, [cancel])

  const generate = useCallback(async () => {
    if (!details?.files?.length || !repoSelector) {
      return
    }
    if (!isLocalRepo(repoSelector)) {
      setError(
        t(
          'auto.components.GitLabItemDialog.guideLocalOnly',
          'Review guides currently run only for repositories on this computer.'
        )
      )
      return
    }
    const requestId = createNonSecureContextUuid()
    requestRef.current = requestId
    setGenerating(true)
    setError(null)
    try {
      const result = localizeTextGenerationResult(
        await window.api.reviewGuide.generate({
          repoPath: repoSelector.repoPath,
          repoId: repoSelector.repoId ?? null,
          requestId,
          headSha: details.headSha ?? null,
          context: generationContext(item, details)
        })
      )
      if (requestRef.current !== requestId) {
        return
      }
      if (result.success) {
        commit({
          guide: result.guide,
          visited: [],
          notes: {},
          currentStopId: result.guide.stops[0]?.id ?? null
        })
      } else if (!result.canceled) {
        setError(result.error)
      }
    } catch (caught) {
      if (requestRef.current === requestId) {
        setError(caught instanceof Error ? caught.message : String(caught))
      }
    } finally {
      if (requestRef.current === requestId) {
        requestRef.current = null
        setGenerating(false)
      }
    }
  }, [commit, details, item, repoSelector, t])

  const selectStop = useCallback(
    (stopId: string) => {
      if (stored) {
        commit({ ...stored, currentStopId: stopId })
      }
    },
    [commit, stored]
  )

  const setVisited = useCallback(
    (stopId: string, visited: boolean) => {
      if (!stored) {
        return
      }
      const others = stored.visited.filter((id) => id !== stopId)
      commit({ ...stored, visited: visited ? [...others, stopId] : others })
    },
    [commit, stored]
  )

  /** Marks a stop reviewed and moves on in one write, so neither change overwrites the other. */
  const completeStop = useCallback(
    (stopId: string, nextStopId: string | null) => {
      if (!stored) {
        return
      }
      const others = stored.visited.filter((id) => id !== stopId)
      commit({
        ...stored,
        visited: [...others, stopId],
        currentStopId: nextStopId ?? stopId
      })
    },
    [commit, stored]
  )

  const setNote = useCallback(
    (stopId: string, note: string) => {
      if (stored) {
        commit({ ...stored, notes: { ...stored.notes, [stopId]: note } })
      }
    },
    [commit, stored]
  )

  return {
    stored,
    generating,
    error,
    generate,
    cancel,
    selectStop,
    setVisited,
    completeStop,
    setNote,
    isStale: Boolean(
      stored?.guide.headSha && details?.headSha && stored.guide.headSha !== details.headSha
    )
  }
}

export type GitLabReviewGuideState = ReturnType<typeof useGitLabReviewGuide>
