import type { GitLabMRFile, GitLabMRFileContents } from '../../../shared/gitlab/gitlab-types'
import type { IssueSourcePreference } from '../../../shared/repository/repo-types'
import { acquire, release } from '../requests/glab-request-admission'
import { glabHostnameArgs, glabRepoExecOptions } from '../projects/gitlab-project-ref-resolution'
import { glabExecFileAsync } from '../../git/command-runner/hosted-cli/glab-exec-file'
import type { LocalGitExecOptions } from '../projects/gitlab-known-host-probe'
import type { ProjectRef } from '../projects/project-ref-parser'
import { encodedProject } from '../projects/project-path-encoding'
import { isMaxBufferOverflowError } from '../../git/command-runner/process-capture/max-buffer-overflow'
import { withProjectRef } from './merge-request-project-resolution'

// Both sides travel in one runtime RPC frame (1 MB cap), so bound each side well below half of it.
const GITLAB_RAW_FILE_MAX_BYTES = 256 * 1024

type SideContent = { content: string; isBinary: boolean; tooLarge?: boolean }

const EMPTY_SIDE: SideContent = { content: '', isBinary: false }

export const EMPTY_GITLAB_MR_FILE_CONTENTS: GitLabMRFileContents = {
  original: '',
  modified: '',
  originalIsBinary: false,
  modifiedIsBinary: false
}

async function fetchRawFileAtRef(args: {
  repoPath: string
  connectionId?: string | null
  localGitOptions: LocalGitExecOptions
  projectRef: ProjectRef
  path: string
  ref: string
}): Promise<SideContent> {
  try {
    const { stdout } = await glabExecFileAsync(
      [
        'api',
        ...glabHostnameArgs(args.projectRef, args.connectionId),
        // GitLab expects the whole file path as one encoded segment, slashes included.
        `projects/${encodedProject(args.projectRef.path)}/repository/files/${encodeURIComponent(args.path)}/raw?ref=${encodeURIComponent(args.ref)}`
      ],
      {
        ...glabRepoExecOptions(args.repoPath, args.connectionId, args.localGitOptions),
        maxBuffer: GITLAB_RAW_FILE_MAX_BYTES
      }
    )
    if (stdout.slice(0, 2048).includes('\u0000')) {
      return { content: '', isBinary: true }
    }
    return { content: stdout, isBinary: false }
  } catch (error) {
    if (isMaxBufferOverflowError(error)) {
      return { content: '', isBinary: false, tooLarge: true }
    }
    throw error
  }
}

/** Reads one MR file at its diff base and head so the renderer can show a full-file diff. */
export async function getMRFileContents(
  repoPath: string,
  file: Pick<GitLabMRFile, 'path' | 'oldPath' | 'status'>,
  refs: { baseSha: string; headSha: string },
  preference?: IssueSourcePreference,
  connectionId?: string | null,
  projectRef?: ProjectRef | null,
  localGitOptions: LocalGitExecOptions = {}
): Promise<GitLabMRFileContents> {
  return withProjectRef<GitLabMRFileContents>(
    repoPath,
    preference,
    connectionId,
    projectRef,
    async (resolvedProjectRef) => {
      const read = (path: string, ref: string): Promise<SideContent> =>
        fetchRawFileAtRef({
          repoPath,
          connectionId,
          localGitOptions,
          projectRef: resolvedProjectRef,
          path,
          ref
        })
      await acquire()
      try {
        const [original, modified] = await Promise.all([
          file.status === 'added' ? EMPTY_SIDE : read(file.oldPath ?? file.path, refs.baseSha),
          file.status === 'removed' ? EMPTY_SIDE : read(file.path, refs.headSha)
        ])
        return {
          original: original.content,
          modified: modified.content,
          originalIsBinary: original.isBinary,
          modifiedIsBinary: modified.isBinary,
          originalTooLarge: original.tooLarge,
          modifiedTooLarge: modified.tooLarge
        }
      } finally {
        release()
      }
    },
    EMPTY_GITLAB_MR_FILE_CONTENTS,
    localGitOptions
  )
}
