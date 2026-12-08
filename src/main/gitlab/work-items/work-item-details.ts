import type { GitLabWorkItem, GitLabWorkItemDetails } from '../../../shared/gitlab/gitlab-types'
import type { IssueSourcePreference } from '../../../shared/repository/repo-types'
import { mapIssueToWorkItem } from '../requests/gitlab-response-mapping'
import {
  headPipelineId,
  reviewersFromReply,
  summarizeMergeRequestReply,
  type GitLabRawMR
} from './merge-request-reply-summary'
import { encodedProject } from '../projects/project-path-encoding'
import { fetchDiscussionComments } from '../merge-requests/mr-discussion-notes'
import { fetchMRFiles } from '../merge-requests/mr-file-diffs'
import {
  fetchMRApprovalState,
  fetchMRReviewers
} from '../merge-requests/mr-reviewers-and-approvals'
import { fetchPipelineJobs } from '../pipelines/pipeline-job-graph'
import { GitLabIncompletePaginationError } from '../requests/gitlab-paginated-list'
import { acquire, release } from '../requests/glab-request-admission'
import { getGlabKnownHosts, type LocalGitExecOptions } from '../projects/gitlab-known-host-probe'
import { glabHostnameArgs, glabRepoExecOptions } from '../projects/gitlab-project-ref-resolution'
import { glabExecFileAsync } from '../../git/command-runner/hosted-cli/glab-exec-file'
import { resolveIssueSource } from '../issues/gitlab-issue-source-resolution'
import type { ProjectRef } from '../projects/project-ref-parser'

type GitLabRawIssue = Parameters<typeof mapIssueToWorkItem>[0] & {
  description?: string | null
  assignees?: { username?: string | null }[] | null
}

/** Return null for unresolved/unloadable items; include discussion, pipeline and optional review metadata. */
export async function getWorkItemDetails(
  repoPath: string,
  iid: number,
  type: 'issue' | 'mr',
  preference?: IssueSourcePreference,
  connectionId?: string | null,
  projectRefOverride?: ProjectRef | null,
  localGitOptions: LocalGitExecOptions = {},
  options: {
    includeReviewDetails?: boolean
    markViewerComments?: boolean
    summaryOnly?: boolean
  } = {}
): Promise<GitLabWorkItemDetails | null> {
  // Retain the list row's selected project to avoid same-number fork/upstream collisions.
  const projectRef =
    projectRefOverride ??
    (
      await resolveIssueSource(
        repoPath,
        preference,
        await getGlabKnownHosts(connectionId, localGitOptions),
        connectionId,
        localGitOptions
      )
    ).source
  if (!projectRef) {
    return null
  }
  await acquire()
  try {
    if (type === 'issue') {
      return await fetchIssueDetails(
        repoPath,
        projectRef,
        iid,
        connectionId,
        localGitOptions,
        options.markViewerComments !== false
      )
    }
    if (options.summaryOnly) {
      return await fetchMRSummary(repoPath, projectRef, iid, connectionId, localGitOptions)
    }
    return await fetchMRDetails(repoPath, projectRef, iid, connectionId, localGitOptions, options)
  } catch {
    return null
  } finally {
    release()
  }
}

async function fetchIssueDetails(
  repoPath: string,
  projectRef: ProjectRef,
  iid: number,
  connectionId?: string | null,
  localGitOptions: LocalGitExecOptions = {},
  markViewerComments = true
): Promise<GitLabWorkItemDetails | null> {
  const [issueRes, comments] = await Promise.all([
    glabExecFileAsync(
      [
        'api',
        ...glabHostnameArgs(projectRef, connectionId),
        `projects/${encodedProject(projectRef.path)}/issues/${iid}`
      ],
      glabRepoExecOptions(repoPath, connectionId, localGitOptions)
    ),
    fetchDiscussionComments(
      repoPath,
      projectRef,
      'issue',
      iid,
      connectionId,
      localGitOptions,
      markViewerComments
    )
  ])
  const issueRaw = JSON.parse(issueRes.stdout) as GitLabRawIssue
  const item: Omit<GitLabWorkItem, 'repoId'> = (() => {
    const full = mapIssueToWorkItem(issueRaw, projectRef.path, projectRef)
    // The renderer supplies Orca repoId; main knows only the repository path.
    const { repoId: _repoId, ...rest } = full
    return rest
  })()
  return {
    item,
    body: issueRaw.description ?? '',
    comments,
    assignees: (issueRaw.assignees ?? [])
      .map((a) => a?.username)
      .filter((u): u is string => typeof u === 'string')
  }
}

// Fork: the MR reply alone, so the dialog can show the description while the other reads finish.
async function fetchMRSummary(
  repoPath: string,
  projectRef: ProjectRef,
  iid: number,
  connectionId?: string | null,
  localGitOptions: LocalGitExecOptions = {}
): Promise<GitLabWorkItemDetails> {
  const { stdout } = await glabExecFileAsync(
    [
      'api',
      ...glabHostnameArgs(projectRef, connectionId),
      `projects/${encodedProject(projectRef.path)}/merge_requests/${iid}`
    ],
    glabRepoExecOptions(repoPath, connectionId, localGitOptions)
  )
  const mrRaw: GitLabRawMR = JSON.parse(stdout)
  return {
    ...summarizeMergeRequestReply(mrRaw, projectRef),
    comments: [],
    reviewers: reviewersFromReply(mrRaw),
    partial: true
  }
}

async function fetchMRDetails(
  repoPath: string,
  projectRef: ProjectRef,
  iid: number,
  connectionId?: string | null,
  localGitOptions: LocalGitExecOptions = {},
  options: { includeReviewDetails?: boolean; markViewerComments?: boolean } = {}
): Promise<GitLabWorkItemDetails | null> {
  const execOptions = glabRepoExecOptions(repoPath, connectionId, localGitOptions)
  // Only the pipeline jobs need the MR reply (its head_pipeline ID); every other read needs just the iid,
  // so all of them start now and the dialog waits for the slowest one instead of three rounds in a row.
  const mrRequest = glabExecFileAsync(
    [
      'api',
      ...glabHostnameArgs(projectRef, connectionId),
      `projects/${encodedProject(projectRef.path)}/merge_requests/${iid}`
    ],
    execOptions
  ).then((res): GitLabRawMR => JSON.parse(res.stdout))
  const commentsRequest = fetchDiscussionComments(
    repoPath,
    projectRef,
    'mr',
    iid,
    connectionId,
    localGitOptions,
    // Checks polling never reads viewerDidAuthor, so it skips the viewer lookup with the other review details.
    options.markViewerComments ?? options.includeReviewDetails !== false
  )
  const pipelineJobsRequest = mrRequest.then((mrRaw) => {
    const pipelineId = headPipelineId(mrRaw)
    return typeof pipelineId === 'number'
      ? fetchPipelineJobs(repoPath, projectRef, pipelineId, connectionId, localGitOptions).catch(
          (error: unknown) => {
            // A partial job list must fail the read so Checks and the dialog keep what they showed.
            if (error instanceof GitLabIncompletePaginationError) {
              throw error
            }
            return []
          }
        )
      : undefined
  })
  // Checks needs pipeline/discussion data without the dialog's optional review enrichment.
  const includeReviewDetails = options.includeReviewDetails !== false
  const reviewRequest = Promise.all([
    includeReviewDetails
      ? fetchMRReviewers(repoPath, projectRef, iid, connectionId, localGitOptions).catch(() =>
          // The MR reply's own reviewer list stands in; never rejects, so a failed MR read stays its own error.
          mrRequest.then(reviewersFromReply, () => [])
        )
      : [],
    includeReviewDetails
      ? fetchMRApprovalState(repoPath, projectRef, iid, connectionId, localGitOptions).catch(
          () => undefined
        )
      : undefined,
    includeReviewDetails
      ? fetchMRFiles(repoPath, projectRef, iid, connectionId, localGitOptions).catch(() => [])
      : []
  ])
  const [mrRaw, comments, pipelineJobs, [reviewers, approvalState, files]] = await Promise.all([
    mrRequest,
    commentsRequest,
    pipelineJobsRequest,
    reviewRequest
  ])
  return {
    ...summarizeMergeRequestReply(mrRaw, projectRef),
    comments,
    files,
    ...(pipelineJobs !== undefined ? { pipelineJobs } : {}),
    reviewers,
    ...(approvalState ? { approvalState } : {})
  }
}
