import type React from 'react'
import type { DiffSection } from '@/components/editor/diff/sections/diff-section-types'
import {
  getStoredTextDiffContent,
  getStoredTextDiffResult
} from '@/components/editor/diff/large-files/large-diff-section-content'
import {
  getPRFileContentsRenderLimit,
  getPRFileDiffResult
} from '@/components/github/pr-file-diff-mapping'
import { gitLabApiFor } from '@/runtime/repository-gitlab/gitlab-owner-api'
import type {
  GitLabMRFile,
  GitLabMRFileContents,
  GitLabProjectRef
} from '../../../../../shared/gitlab/gitlab-types'
import type { GitLabDialogRepoSelector } from '../gitlab-item-dialog-types'
import { reconstructGitLabFileContentsFromPatch } from './gitlab-mr-file-mapping'

export type GitLabDiffSource = {
  repoSelector: GitLabDialogRepoSelector
  projectRef: GitLabProjectRef | null
  baseSha?: string
  headSha?: string
}

const BINARY_CONTENTS: GitLabMRFileContents = {
  original: '',
  modified: '',
  originalIsBinary: true,
  modifiedIsBinary: true
}

async function readGitLabFileContents(
  file: GitLabMRFile,
  { repoSelector, projectRef, baseSha, headSha }: GitLabDiffSource
): Promise<GitLabMRFileContents> {
  if (file.isBinary) {
    return BINARY_CONTENTS
  }
  if (!baseSha || !headSha) {
    return reconstructGitLabFileContentsFromPatch(file.diff)
  }
  try {
    const contents = await gitLabApiFor(repoSelector).mrFileContents({
      ...repoSelector,
      file: {
        path: file.path,
        ...(file.oldPath ? { oldPath: file.oldPath } : {}),
        status: file.status
      },
      baseSha,
      headSha,
      projectRef
    })
    // Files over the transport budget still show their hunks from the patch GitLab already sent.
    if (contents.originalTooLarge || contents.modifiedTooLarge) {
      return reconstructGitLabFileContentsFromPatch(file.diff)
    }
    return contents
  } catch {
    // Older Orca servers lack gitlab.mrFileContents; the patch keeps the file reviewable.
    return reconstructGitLabFileContentsFromPatch(file.diff)
  }
}

export function loadGitLabFilesDiffSection({
  index,
  sectionsRef,
  loadedIndicesRef,
  loadingIndicesRef,
  fileByPath,
  source,
  setSections
}: {
  index: number
  sectionsRef: { current: DiffSection[] }
  loadedIndicesRef: { current: Set<number> }
  loadingIndicesRef: { current: Set<number> }
  fileByPath: Map<string, GitLabMRFile>
  source: GitLabDiffSource
  setSections: React.Dispatch<React.SetStateAction<DiffSection[]>>
}): void {
  const section = sectionsRef.current[index]
  if (!section || section.collapsed) {
    return
  }
  if (loadedIndicesRef.current.has(index) || loadingIndicesRef.current.has(index)) {
    return
  }
  const file = fileByPath.get(section.path)
  if (!file) {
    return
  }
  loadingIndicesRef.current.add(index)
  void readGitLabFileContents(file, source).then((contents) => {
    loadingIndicesRef.current.delete(index)
    loadedIndicesRef.current.add(index)
    const result = getPRFileDiffResult(contents)
    const largeDiffRenderLimit =
      result.kind === 'text' ? getPRFileContentsRenderLimit(contents) : null
    const storedContent = getStoredTextDiffContent(result, largeDiffRenderLimit)
    const storedResult = getStoredTextDiffResult(result, largeDiffRenderLimit)
    setSections((prev) =>
      prev.map((current, currentIndex) =>
        currentIndex === index
          ? {
              ...current,
              diffResult: storedResult,
              originalContent: storedContent.originalContent,
              modifiedContent: storedContent.modifiedContent,
              loading: false,
              error: undefined,
              largeDiffRenderLimit
            }
          : current
      )
    )
  })
}
