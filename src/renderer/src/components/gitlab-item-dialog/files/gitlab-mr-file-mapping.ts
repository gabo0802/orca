import type { DecoratedDiffComment } from '@/components/diff-comments/decorated-diff-comment'
import { formatRelativeTime } from '@/components/github/work-item-state-presentation'
import type {
  GitLabMRFile,
  GitLabMRFileContents,
  MRComment
} from '../../../../../shared/gitlab/gitlab-types'
import type { GitHubPRFile } from '../../../../../shared/github/pull-requests/pull-request-types'

const HUNK_HEADER_RE = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/

function patchRows(diff: string | undefined): string[] {
  const rows = diff?.split('\n') ?? []
  if (rows.at(-1) === '') {
    rows.pop()
  }
  return rows
}

/** New-side line numbers inside the MR's hunks: the lines GitLab accepts a `new_line` position on. */
export function getGitLabCommentableLineNumbers(diff: string | undefined): number[] {
  const lines: number[] = []
  let newLine: number | null = null
  for (const row of patchRows(diff)) {
    const hunk = HUNK_HEADER_RE.exec(row)
    if (hunk) {
      newLine = Number(hunk[2])
      continue
    }
    if (newLine === null || row.startsWith('\\') || row.startsWith('-')) {
      continue
    }
    lines.push(newLine)
    newLine++
  }
  return lines
}

/**
 * Rebuilds both sides from the patch alone, keeping every line at its real line number so
 * comments and gutters stay correct; lines outside the hunks are left blank.
 */
export function reconstructGitLabFileContentsFromPatch(
  diff: string | undefined
): GitLabMRFileContents {
  const original: string[] = []
  const modified: string[] = []
  let oldLine = 0
  let newLine = 0
  const padTo = (side: string[], line: number): void => {
    while (side.length < line - 1) {
      side.push('')
    }
  }
  for (const row of patchRows(diff)) {
    const hunk = HUNK_HEADER_RE.exec(row)
    if (hunk) {
      oldLine = Number(hunk[1])
      newLine = Number(hunk[2])
      continue
    }
    if ((oldLine === 0 && newLine === 0) || row.startsWith('\\')) {
      continue
    }
    const text = row.slice(1)
    if (!row.startsWith('+')) {
      padTo(original, oldLine)
      original.push(text)
      oldLine++
    }
    if (!row.startsWith('-')) {
      padTo(modified, newLine)
      modified.push(text)
      newLine++
    }
  }
  return {
    original: original.join('\n'),
    modified: modified.join('\n'),
    originalIsBinary: false,
    modifiedIsBinary: false
  }
}

/** Cheap stable fingerprint of a file's patch; a viewed mark only survives while it matches. */
export function getGitLabFileDiffFingerprint(file: Pick<GitLabMRFile, 'diff' | 'path'>): string {
  const text = `${file.path}\0${file.diff ?? ''}`
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

export function gitLabMRFileToReviewFile(file: GitLabMRFile, viewed: boolean): GitHubPRFile {
  return {
    path: file.path,
    ...(file.oldPath ? { oldPath: file.oldPath } : {}),
    status: file.status,
    additions: file.additions,
    deletions: file.deletions,
    isBinary: file.isBinary,
    reviewCommentLineNumbers: getGitLabCommentableLineNumbers(file.diff),
    viewerViewedState: viewed ? 'VIEWED' : 'UNVIEWED'
  }
}

export function gitLabMRDiffScopeId(repoId: string, iid: number): string {
  return `gitlab-mr:${repoId}:${iid}`
}

export function buildGitLabInlineReviewComments(
  comments: readonly MRComment[],
  diffScopeId: string,
  intlLocale?: string
): DecoratedDiffComment[] {
  return comments.flatMap((comment): DecoratedDiffComment[] => {
    if (!comment.path || typeof comment.line !== 'number') {
      return []
    }
    const createdAtMs = new Date(comment.createdAt).getTime()
    return [
      {
        id: `gitlab-mr-comment:${comment.id}`,
        worktreeId: diffScopeId,
        filePath: comment.path,
        source: 'diff',
        startLine: comment.startLine,
        lineNumber: comment.line,
        body: comment.body,
        createdAt: Number.isFinite(createdAtMs) ? createdAtMs : Date.now(),
        side: 'modified',
        author: comment.author,
        authorAvatarUrl: comment.authorAvatarUrl,
        createdAtLabel: formatRelativeTime(comment.createdAt, intlLocale),
        url: comment.url,
        canDelete: false,
        canEdit: false
      }
    ]
  })
}
