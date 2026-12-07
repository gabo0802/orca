import {
  DEFAULT_MR_BOARD_FILTERS,
  type MRApprovalFilter,
  type MRBoardFilters,
  type MRBoardSort,
  type MRPipelineFilter,
  type MRSavedView
} from './gitlab-mr-board-filter'

// Per-device board preferences; the server-side filters keep their own task-view storage.
const STORAGE_KEY = 'orca.gitlab.mr-board.v1'
const MAX_VIEWS = 12

export type MRBoardPrefs = {
  pipeline: MRPipelineFilter
  approval: MRApprovalFilter
  sort: MRBoardSort
  views: MRSavedView[]
}

export function defaultMRSavedViews(names: {
  needsReview: string
  myOpen: string
  failing: string
}): MRSavedView[] {
  return [
    {
      id: 'needs-my-review',
      name: names.needsReview,
      filters: {
        ...DEFAULT_MR_BOARD_FILTERS,
        involvement: 'reviewing',
        draft: 'exclude',
        approval: 'needs-mine'
      }
    },
    {
      id: 'my-open',
      name: names.myOpen,
      filters: { ...DEFAULT_MR_BOARD_FILTERS, involvement: 'authored' }
    },
    {
      id: 'failing-pipelines',
      name: names.failing,
      filters: { ...DEFAULT_MR_BOARD_FILTERS, pipeline: 'failed' }
    }
  ]
}

const PIPELINES: readonly MRPipelineFilter[] = ['any', 'failed', 'running', 'success']
const APPROVALS: readonly MRApprovalFilter[] = ['any', 'needs-mine', 'pending', 'approved']
const STATES: readonly MRBoardFilters['state'][] = ['opened', 'merged', 'closed', 'all']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function pick<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.find((entry) => entry === value) ?? fallback
}

function parseFilters(value: unknown): MRBoardFilters | null {
  if (!isRecord(value)) {
    return null
  }
  return {
    state: pick(value.state, STATES, 'opened'),
    involvement: pick(value.involvement, ['authored', 'reviewing', null], null),
    draft: pick(value.draft, ['only', 'exclude', null], null),
    pipeline: pick(value.pipeline, PIPELINES, 'any'),
    approval: pick(value.approval, APPROVALS, 'any')
  }
}

function parseViews(value: unknown): MRSavedView[] | null {
  if (!Array.isArray(value)) {
    return null
  }
  return value
    .flatMap((entry): MRSavedView[] => {
      if (!isRecord(entry) || typeof entry.id !== 'string' || typeof entry.name !== 'string') {
        return []
      }
      const filters = parseFilters(entry.filters)
      return filters ? [{ id: entry.id, name: entry.name.slice(0, 60), filters }] : []
    })
    .slice(0, MAX_VIEWS)
}

export function loadMRBoardPrefs(defaultViews: MRSavedView[]): MRBoardPrefs {
  const fallback: MRBoardPrefs = {
    pipeline: 'any',
    approval: 'any',
    sort: 'updated',
    views: defaultViews
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : undefined
    if (!isRecord(parsed)) {
      return fallback
    }
    return {
      pipeline: pick(parsed.pipeline, PIPELINES, 'any'),
      approval: pick(parsed.approval, APPROVALS, 'any'),
      sort: pick(parsed.sort, ['updated', 'size'], 'updated'),
      views: parseViews(parsed.views) ?? defaultViews
    }
  } catch {
    return fallback
  }
}

export function saveMRBoardPrefs(prefs: MRBoardPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // Preferences still apply for this session when storage is unavailable.
  }
}
