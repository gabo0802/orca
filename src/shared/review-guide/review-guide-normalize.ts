import { REVIEW_GUIDE_MAX_STOPS } from './review-guide-prompt'
import { joinWrappedJsonStrings } from './review-guide-json-repair'
import type {
  ReviewGuide,
  ReviewGuideChangedFile,
  ReviewGuideFileRef,
  ReviewGuideRisk,
  ReviewGuideStop,
  ReviewGuideStopKind
} from './review-guide-types'

const KINDS: readonly ReviewGuideStopKind[] = ['core', 'supporting', 'mechanical']
const RISKS: readonly ReviewGuideRisk[] = ['low', 'medium', 'high']
const MAX_LIST_ITEMS = 4
const MAX_TEXT = 600

type DraftStop = Omit<ReviewGuideStop, 'id'>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown, limit = MAX_TEXT): string {
  return typeof value === 'string' ? value.trim().slice(0, limit) : ''
}

function textList(value: unknown): string[] {
  return Array.isArray(value)
    ? value
        .map((entry) => text(entry, 300))
        .filter(Boolean)
        .slice(0, MAX_LIST_ITEMS)
    : []
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.find((entry) => entry === value) ?? fallback
}

const MAX_JSON_CANDIDATES = 40

/** End index of the balanced object starting at `start`, skipping braces inside strings. */
function objectEnd(raw: string, start: number): number {
  let depth = 0
  let inString = false
  for (let index = start; index < raw.length; index++) {
    const char = raw[index]
    if (inString) {
      if (char === '\\') {
        index++
      } else if (char === '"') {
        inString = false
      }
    } else if (char === '"') {
      inString = true
    } else if (char === '{') {
      depth++
    } else if (char === '}') {
      depth--
      if (depth === 0) {
        return index
      }
    }
  }
  return -1
}

function withoutTrailingCommas(source: string): string {
  return source.replace(/,(\s*[}\]])/g, '$1')
}

function parseLenient(candidate: string): unknown {
  const unwrapped = joinWrappedJsonStrings(candidate)
  for (const source of [
    candidate,
    withoutTrailingCommas(candidate),
    unwrapped,
    withoutTrailingCommas(unwrapped)
  ]) {
    try {
      const parsed: unknown = JSON.parse(source)
      return parsed
    } catch {
      // try the next repair
    }
  }
  return undefined
}

/**
 * Pulls the guide object out of an agent reply that may wrap it in fences or prose. Prose can
 * quote code with braces, so every balanced object is tried and one with `stops` wins.
 */
export function extractReviewGuideJson(raw: string): unknown {
  let fallback: unknown
  let tried = 0
  for (
    let start = raw.indexOf('{');
    start !== -1 && tried < MAX_JSON_CANDIDATES;
    start = raw.indexOf('{', start + 1)
  ) {
    const end = objectEnd(raw, start)
    if (end === -1) {
      continue
    }
    tried++
    const parsed = parseLenient(raw.slice(start, end + 1))
    if (isRecord(parsed) && Array.isArray(parsed.stops)) {
      return parsed
    }
    fallback ??= isRecord(parsed) ? parsed : undefined
  }
  return fallback
}

function cleanPath(value: string): string {
  return value
    .trim()
    .replace(/^[`'"]+|[`'"]+$/g, '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^[ab]\//, '')
    .replace(/^\/+/, '')
}

function pathResolver(files: readonly ReviewGuideChangedFile[]): (value: unknown) => string | null {
  const exact = new Map<string, string>()
  const folded = new Map<string, string>()
  for (const file of files) {
    for (const name of file.oldPath ? [file.path, file.oldPath] : [file.path]) {
      exact.set(name, file.path)
      folded.set(name.toLowerCase(), file.path)
    }
  }
  const paths = files.map((file) => file.path)
  return (value) => {
    const raw = cleanPath(text(value, 1_000))
    if (!raw) {
      return null
    }
    const direct = exact.get(raw) ?? folded.get(raw.toLowerCase())
    if (direct) {
      return direct
    }
    // Agents sometimes shorten paths; accept a suffix only when it names one file.
    const lower = raw.toLowerCase()
    const matches = paths.filter((path) => {
      const candidate = path.toLowerCase()
      return candidate.endsWith(`/${lower}`) || lower.endsWith(`/${candidate}`)
    })
    return matches.length === 1 ? matches[0] : null
  }
}

function fileRefs(
  value: unknown,
  resolvePath: (value: unknown) => string | null,
  claimed: Set<string>
): ReviewGuideFileRef[] {
  if (!Array.isArray(value)) {
    return []
  }
  const refs: ReviewGuideFileRef[] = []
  for (const entry of value) {
    const path = resolvePath(isRecord(entry) ? entry.path : entry)
    if (!path || claimed.has(path)) {
      continue
    }
    claimed.add(path)
    const note = isRecord(entry) ? text(entry.note, 200) : ''
    refs.push(note ? { path, note } : { path })
  }
  return refs
}

function draftStops(
  rawStops: unknown,
  files: readonly ReviewGuideChangedFile[],
  claimed: Set<string>
): DraftStop[] {
  if (!Array.isArray(rawStops)) {
    return []
  }
  const resolvePath = pathResolver(files)
  const stops: DraftStop[] = []
  for (const raw of rawStops) {
    if (!isRecord(raw)) {
      continue
    }
    const stopFiles = fileRefs(raw.files, resolvePath, claimed)
    if (stopFiles.length === 0) {
      continue
    }
    stops.push({
      title: text(raw.title, 120) || stopFiles[0].path,
      summary: text(raw.summary),
      kind: pick(raw.kind, KINDS, 'core'),
      risk: pick(raw.risk, RISKS, 'medium'),
      files: stopFiles,
      lookFor: textList(raw.lookFor),
      questions: textList(raw.questions)
    })
  }
  return stops
}

/**
 * Turns an agent reply into a guide that always covers the change: unknown paths are dropped,
 * each file lands in one stop, overflow and unassigned files go to a final mechanical stop.
 */
export function normalizeReviewGuide(
  parsed: unknown,
  files: readonly ReviewGuideChangedFile[],
  meta: { headSha: string | null; generatedAt: number; agentLabel?: string }
): ReviewGuide | null {
  if (!isRecord(parsed)) {
    return null
  }
  const claimed = new Set<string>()
  const drafted = draftStops(parsed.stops, files, claimed)
  if (drafted.length === 0) {
    return null
  }
  // Mechanical stops close the tour; overflow past the cap folds into the closing stop.
  const ordered = [
    ...drafted.filter((stop) => stop.kind !== 'mechanical'),
    ...drafted.filter((stop) => stop.kind === 'mechanical')
  ]
  const kept = ordered.slice(0, REVIEW_GUIDE_MAX_STOPS)
  const overflow = ordered.slice(REVIEW_GUIDE_MAX_STOPS).flatMap((stop) => stop.files)
  const unassigned = files
    .filter((file) => !claimed.has(file.path))
    .map((file): ReviewGuideFileRef => ({ path: file.path }))
  const leftovers = [...overflow, ...unassigned]
  const tail = kept.at(-1)
  if (leftovers.length > 0 && tail) {
    if (tail.kind === 'mechanical' || kept.length >= REVIEW_GUIDE_MAX_STOPS) {
      kept[kept.length - 1] = { ...tail, files: [...tail.files, ...leftovers] }
    } else {
      kept.push({
        title: 'Remaining changes',
        summary: 'Files the guide did not place in an earlier stop.',
        kind: 'mechanical',
        risk: 'low',
        files: leftovers,
        lookFor: [],
        questions: []
      })
    }
  }
  return {
    version: 1,
    headSha: meta.headSha,
    generatedAt: meta.generatedAt,
    ...(meta.agentLabel ? { agentLabel: meta.agentLabel } : {}),
    overview: text(parsed.overview, 1_200),
    stops: kept.map((stop, index) => ({ id: `stop-${index + 1}`, ...stop }))
  }
}
