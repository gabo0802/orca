// GitLab has no per-viewer "viewed" API, so marks live on this device, keyed by MR and file patch.
const STORAGE_KEY = 'orca.gitlab.mr-viewed-files.v1'
// Bound storage: keep the most recently touched merge requests only.
const MAX_STORED_MERGE_REQUESTS = 200

type ViewedEntry = { touchedAt: number; files: Record<string, string> }
type ViewedStore = Record<string, ViewedEntry>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readStore(): ViewedStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : undefined
    if (!isRecord(parsed)) {
      return {}
    }
    const store: ViewedStore = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (!isRecord(value) || typeof value.touchedAt !== 'number' || !isRecord(value.files)) {
        continue
      }
      const files: Record<string, string> = {}
      for (const [path, fingerprint] of Object.entries(value.files)) {
        if (typeof fingerprint === 'string') {
          files[path] = fingerprint
        }
      }
      store[key] = { touchedAt: value.touchedAt, files }
    }
    return store
  } catch {
    return {}
  }
}

/** Viewed files of one MR: path → patch fingerprint at the time it was marked. */
export function loadGitLabViewedFiles(mrKey: string): Record<string, string> {
  return readStore()[mrKey]?.files ?? {}
}

export function saveGitLabViewedFiles(mrKey: string, files: Record<string, string>): void {
  try {
    const store = readStore()
    if (Object.keys(files).length === 0) {
      delete store[mrKey]
    } else {
      store[mrKey] = { touchedAt: Date.now(), files }
    }
    const kept = Object.entries(store)
      .sort(([, a], [, b]) => b.touchedAt - a.touchedAt)
      .slice(0, MAX_STORED_MERGE_REQUESTS)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(kept)))
  } catch {
    // Marks still work for this session when browser storage is unavailable or full.
  }
}
