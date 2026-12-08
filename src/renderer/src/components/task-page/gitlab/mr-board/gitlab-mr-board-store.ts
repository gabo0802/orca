import { useSyncExternalStore } from 'react'
import { translate } from '@/i18n/i18n'
import {
  defaultMRSavedViews,
  loadMRBoardPrefs,
  saveMRBoardPrefs,
  type MRBoardPrefs
} from './gitlab-mr-board-prefs'

// The filter bar sits in the page header and the table in the list column, so they share one store.
type BoardSnapshot = { prefs: MRBoardPrefs; query: string }

let snapshot: BoardSnapshot | null = null
const listeners = new Set<() => void>()

function current(): BoardSnapshot {
  snapshot ??= {
    prefs: loadMRBoardPrefs(
      defaultMRSavedViews({
        needsReview: translate(
          'auto.components.TaskPage.gitlabBoardViewNeedsReview',
          'Needs my review'
        ),
        myOpen: translate('auto.components.TaskPage.gitlabBoardViewMyOpen', 'My open MRs'),
        failing: translate('auto.components.TaskPage.gitlabBoardViewFailing', 'Failing pipelines')
      })
    ),
    query: ''
  }
  return snapshot
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function publish(next: BoardSnapshot): void {
  snapshot = next
  for (const listener of listeners) {
    listener()
  }
}

export function setMRBoardPrefs(prefs: MRBoardPrefs): void {
  saveMRBoardPrefs(prefs)
  publish({ ...current(), prefs })
}

/** The board's current preferences, for code outside React. */
export function readMRBoardPrefs(): MRBoardPrefs {
  return current().prefs
}

export function setMRBoardQuery(query: string): void {
  publish({ ...current(), query })
}

export function useMRBoardSnapshot(): BoardSnapshot {
  return useSyncExternalStore(subscribe, current, current)
}
