import type { ReviewGuideChangedFile, ReviewGuideGenerationContext } from './review-guide-types'

/** Patch characters sent to the agent by default; files past the budget are listed by stats only. */
export const REVIEW_GUIDE_PATCH_BUDGET = 60_000
const PER_FILE_PATCH_LIMIT = 8_000
const DESCRIPTION_LIMIT = 6_000
export const REVIEW_GUIDE_MAX_STOPS = 8

function escapeTagValue(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function fileHeader(file: ReviewGuideChangedFile): string {
  const rename = file.oldPath && file.oldPath !== file.path ? ` (renamed from ${file.oldPath})` : ''
  const binary = file.isBinary ? ' [binary]' : ''
  return `${file.status} ${file.path}${rename} +${file.additions} -${file.deletions}${binary}`
}

function patchSection(files: readonly ReviewGuideChangedFile[], budget: number): string {
  let remaining = Math.max(0, budget)
  const parts: string[] = []
  // Small files first so the budget covers as many files as possible; output order stays the MR's.
  const order = files
    .map((file, index) => ({ file, index, size: file.diff?.length ?? 0 }))
    .sort((a, b) => a.size - b.size)
  const included = new Map<number, string>()
  for (const { file, index } of order) {
    const diff = file.diff?.trimEnd()
    if (!diff || file.isBinary || remaining <= 0) {
      continue
    }
    const clipped =
      diff.length > PER_FILE_PATCH_LIMIT
        ? `${diff.slice(0, PER_FILE_PATCH_LIMIT)}\n… (patch truncated)`
        : diff
    if (clipped.length > remaining) {
      continue
    }
    remaining -= clipped.length
    included.set(index, clipped)
  }
  files.forEach((file, index) => {
    const diff = included.get(index)
    parts.push(
      diff
        ? `<file path="${escapeTagValue(file.path)}">\n${diff}\n</file>`
        : `<file path="${escapeTagValue(file.path)}" patch="omitted" />`
    )
  })
  return parts.join('\n')
}

export function buildReviewGuidePrompt(
  context: ReviewGuideGenerationContext,
  patchBudget: number = REVIEW_GUIDE_PATCH_BUDGET
): string {
  const description = context.description.trim().slice(0, DESCRIPTION_LIMIT)
  const branches =
    context.sourceBranch && context.targetBranch
      ? `Branches: ${context.sourceBranch} → ${context.targetBranch}`
      : ''
  return [
    'You are preparing a guided code review tour for a merge request.',
    'Group the changed files into an ordered list of review stops so a reviewer can read the change in a sensible order:',
    'start with the stops that carry the core behavior, then supporting changes, and put mechanical changes',
    '(renames, formatting, generated files, lockfiles, translations, snapshots) in a final stop.',
    `Use between 1 and ${REVIEW_GUIDE_MAX_STOPS} stops. Every changed file must appear in exactly one stop.`,
    'Write in the same language as the merge request description.',
    '',
    'Do not run tools or read other files: everything you need is below.',
    'Output ONLY a JSON object, with no markdown fences and no commentary: start with { and end with }.',
    'Escape double quotes and newlines inside strings. The object must match this shape:',
    '{"overview": string, "stops": [{"title": string, "summary": string,',
    ' "kind": "core" | "supporting" | "mechanical", "risk": "low" | "medium" | "high",',
    ' "files": [{"path": string, "note": string}], "lookFor": string[], "questions": string[]}]}',
    '- overview: two or three sentences on what the change does and how the tour is ordered.',
    '- summary: what this stop changes and why, in two or three sentences.',
    '- note: one short line on what changed in that file.',
    '- lookFor: up to four concrete things to verify in this stop (edge cases, invariants, missing tests).',
    '- questions: up to three questions a reviewer could ask the author; empty when nothing is unclear.',
    '- Use the file paths exactly as listed below.',
    '',
    `Title: <title>${escapeTagValue(context.title.trim())}</title>`,
    branches,
    description
      ? `Description:\n<description>\n${escapeTagValue(description)}\n</description>`
      : '',
    '',
    'Changed files:',
    context.files.map(fileHeader).join('\n'),
    '',
    'Patches:',
    patchSection(context.files, patchBudget)
  ]
    .filter((line, index, lines) => line !== '' || lines[index - 1] !== '')
    .join('\n')
}
