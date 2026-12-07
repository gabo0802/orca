import type { TextGenerationFailureFields } from '../text-generation/text-generation-failure-copy'

// Review guides walk a reviewer through a change as an ordered tour of stops.
// The idea follows T3 Code's "Review guides (beta)" (MIT); this is an independent implementation.

export type ReviewGuideStopKind = 'core' | 'supporting' | 'mechanical'
export type ReviewGuideRisk = 'low' | 'medium' | 'high'

export type ReviewGuideFileRef = {
  path: string
  /** Why this file belongs to the stop, in one short line. */
  note?: string
}

export type ReviewGuideStop = {
  id: string
  title: string
  summary: string
  kind: ReviewGuideStopKind
  risk: ReviewGuideRisk
  /** Every changed file appears in exactly one stop. */
  files: ReviewGuideFileRef[]
  lookFor: string[]
  questions: string[]
}

export type ReviewGuide = {
  version: 1
  /** The MR head the guide was generated against; a newer head makes it stale. */
  headSha: string | null
  generatedAt: number
  agentLabel?: string
  overview: string
  stops: ReviewGuideStop[]
}

export type ReviewGuideChangedFile = {
  path: string
  oldPath?: string
  status: string
  additions: number
  deletions: number
  isBinary?: boolean
  diff?: string
}

export type ReviewGuideGenerationContext = {
  title: string
  description: string
  sourceBranch?: string
  targetBranch?: string
  files: ReviewGuideChangedFile[]
}

export type ReviewGuideGenerationResult =
  | { success: true; guide: ReviewGuide }
  | ({ success: false; canceled?: boolean } & TextGenerationFailureFields)

export type ReviewGuideGenerationRequest = {
  repoPath: string
  repoId?: string | null
  requestId: string
  headSha?: string | null
  context: ReviewGuideGenerationContext
}

export type ReviewGuideGenerationCancellation = { requestId: string }
