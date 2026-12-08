import type {
  GitLabAssignableUser,
  GitLabWorkItemDetails
} from '../../../shared/gitlab/gitlab-types'
import {
  derivePipelineStatus,
  mapMRToWorkItem,
  settleManualPipelineStatus
} from '../requests/gitlab-response-mapping'
import { mapGitLabUser, type GitLabRawUser } from '../projects/gitlab-assignable-user-mapping'
import { gitLabRunTimes } from '../pipelines/gitlab-run-times'
import type { ProjectRef } from '../projects/project-ref-parser'

type GitLabRawPipeline = {
  id?: number
  status?: string
  web_url?: string | null
  sha?: string | null
  ref?: string | null
  started_at?: string | null
  finished_at?: string | null
}

export type GitLabRawMR = Parameters<typeof mapMRToWorkItem>[0] & {
  description?: string | null
  sha?: string
  diff_refs?: { base_sha?: string; head_sha?: string; start_sha?: string } | null
  head_pipeline?: GitLabRawPipeline | null
  pipeline?: GitLabRawPipeline | null
  reviewers?: GitLabRawUser[] | null
}

export function headPipelineId(mrRaw: GitLabRawMR): number | undefined {
  return (mrRaw.head_pipeline ?? mrRaw.pipeline)?.id
}

/** The reviewers the MR reply itself lists. */
export function reviewersFromReply(mrRaw: GitLabRawMR): GitLabAssignableUser[] {
  return (mrRaw.reviewers ?? []).map(mapGitLabUser).filter((u): u is GitLabAssignableUser => !!u)
}

/** Everything the MR reply alone says: the item, its description, its SHAs and its head pipeline's verdict. */
export function summarizeMergeRequestReply(
  mrRaw: GitLabRawMR,
  projectRef: ProjectRef
): Omit<GitLabWorkItemDetails, 'comments'> {
  // The renderer supplies Orca repoId; main knows only the repository path.
  const { repoId: _repoId, ...item } = mapMRToWorkItem(mrRaw, projectRef.path, projectRef)
  const rawPipeline = mrRaw.head_pipeline ?? mrRaw.pipeline
  const pipelineId = rawPipeline?.id
  return {
    item,
    body: mrRaw.description ?? '',
    headSha: mrRaw.sha,
    baseSha: mrRaw.diff_refs?.base_sha,
    startSha: mrRaw.diff_refs?.start_sha,
    ...(typeof pipelineId === 'number'
      ? {
          pipeline: {
            id: pipelineId,
            status: rawPipeline?.status ?? '',
            // The MR aggregate's own rule on this same reply, so both read one verdict.
            checkStatus: settleManualPipelineStatus(mrRaw, derivePipelineStatus(rawPipeline)),
            webUrl: rawPipeline?.web_url ?? null,
            ...(rawPipeline?.sha ? { sha: rawPipeline.sha } : {}),
            ...(rawPipeline?.ref ? { ref: rawPipeline.ref } : {}),
            ...(rawPipeline ? gitLabRunTimes(rawPipeline) : {})
          }
        }
      : {})
  }
}
