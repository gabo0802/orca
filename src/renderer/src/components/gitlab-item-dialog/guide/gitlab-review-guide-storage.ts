import type {
  ReviewGuide,
  ReviewGuideFileRef,
  ReviewGuideRisk,
  ReviewGuideStop,
  ReviewGuideStopKind
} from '../../../../../shared/review-guide/review-guide-types'

// Guides and tour progress stay on this device, keyed by repo and MR.
const STORAGE_KEY = 'orca.gitlab.review-guides.v1'
const MAX_STORED_GUIDES = 40

export type StoredReviewGuide = {
  guide: ReviewGuide
  visited: string[]
  notes: Record<string, string>
  currentStopId: string | null
}

type StoreEntry = StoredReviewGuide & { touchedAt: number }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : []
}

function parseFiles(value: unknown): ReviewGuideFileRef[] {
  if (!Array.isArray(value)) {
    return []
  }
  return value.flatMap((entry): ReviewGuideFileRef[] =>
    isRecord(entry) && typeof entry.path === 'string'
      ? [
          typeof entry.note === 'string'
            ? { path: entry.path, note: entry.note }
            : { path: entry.path }
        ]
      : []
  )
}

function parseStop(value: unknown): ReviewGuideStop | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.title !== 'string') {
    return null
  }
  const kind: ReviewGuideStopKind =
    value.kind === 'supporting' || value.kind === 'mechanical' ? value.kind : 'core'
  const risk: ReviewGuideRisk =
    value.risk === 'low' || value.risk === 'high' ? value.risk : 'medium'
  return {
    id: value.id,
    title: value.title,
    summary: typeof value.summary === 'string' ? value.summary : '',
    kind,
    risk,
    files: parseFiles(value.files),
    lookFor: strings(value.lookFor),
    questions: strings(value.questions)
  }
}

function parseGuide(value: unknown): ReviewGuide | null {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.stops)) {
    return null
  }
  const stops = value.stops.flatMap((stop) => {
    const parsed = parseStop(stop)
    return parsed ? [parsed] : []
  })
  if (stops.length === 0) {
    return null
  }
  return {
    version: 1,
    headSha: typeof value.headSha === 'string' ? value.headSha : null,
    generatedAt: typeof value.generatedAt === 'number' ? value.generatedAt : 0,
    ...(typeof value.agentLabel === 'string' ? { agentLabel: value.agentLabel } : {}),
    overview: typeof value.overview === 'string' ? value.overview : '',
    stops
  }
}

function parseEntry(value: unknown): StoreEntry | null {
  if (!isRecord(value) || typeof value.touchedAt !== 'number') {
    return null
  }
  const guide = parseGuide(value.guide)
  if (!guide) {
    return null
  }
  const notes: Record<string, string> = {}
  if (isRecord(value.notes)) {
    for (const [stopId, note] of Object.entries(value.notes)) {
      if (typeof note === 'string') {
        notes[stopId] = note
      }
    }
  }
  return {
    touchedAt: value.touchedAt,
    guide,
    visited: strings(value.visited),
    notes,
    currentStopId: typeof value.currentStopId === 'string' ? value.currentStopId : null
  }
}

function readStore(): Record<string, StoreEntry> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : undefined
    if (!isRecord(parsed)) {
      return {}
    }
    const store: Record<string, StoreEntry> = {}
    for (const [key, value] of Object.entries(parsed)) {
      const entry = parseEntry(value)
      if (entry) {
        store[key] = entry
      }
    }
    return store
  } catch {
    return {}
  }
}

export function loadReviewGuide(key: string): StoredReviewGuide | null {
  const entry = readStore()[key]
  if (!entry) {
    return null
  }
  const { touchedAt: _touchedAt, ...stored } = entry
  return stored
}

export function saveReviewGuide(key: string, stored: StoredReviewGuide | null): void {
  try {
    const store = readStore()
    if (stored) {
      store[key] = { ...stored, touchedAt: Date.now() }
    } else {
      delete store[key]
    }
    const kept = Object.entries(store)
      .sort(([, a], [, b]) => b.touchedAt - a.touchedAt)
      .slice(0, MAX_STORED_GUIDES)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(kept)))
  } catch {
    // The guide still works for this session when browser storage is unavailable or full.
  }
}
