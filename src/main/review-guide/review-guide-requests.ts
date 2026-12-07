import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { getRepoRoutingConnectionId } from '../../shared/execution-host/execution-host'
import { getCommitMessageModelDiscoveryHostKey } from '../../shared/source-control/ai/generation/commit-message-host-key'
import { textGenerationFailureCodeFields } from '../../shared/text-generation/text-generation-failure-copy'
import {
  normalizeReviewGuide,
  extractReviewGuideJson
} from '../../shared/review-guide/review-guide-normalize'
import {
  buildReviewGuidePrompt,
  REVIEW_GUIDE_PATCH_BUDGET
} from '../../shared/review-guide/review-guide-prompt'
import type { ReviewGuideGenerationResult } from '../../shared/review-guide/review-guide-types'
import type { Store } from '../persistence/loading-store/store'
import { assertRegisteredRepo } from '../ipc/source-control/gitlab-repo-access'
import {
  getLocalAgentRuntimeTarget,
  getLocalTextGenerationTarget
} from '../ipc/filesystem/source-control/filesystem-source-control-ai-targets'
import { getLocalProjectWorktreeGitOptions } from '../workspaces/execution-host/project-runtime-git-options'
import { resolveCommitMessageSettings } from '../text-generation/commit-message-text-generation'
import {
  prepareLocalCommitMessageAgentEnv,
  type CommitMessageAgentEnvironmentResolvers
} from '../text-generation/execution/commit-message-agent-environment'
import { spawnSourceControlAgent } from '../text-generation/execution/source-control-agent-launch'
import { cancelLocalGeneration } from '../text-generation/execution/source-control-generation-lanes'
import { runGenerationRequest } from '../text-generation/agent-generation-request'
import { fitPromptToLocalCommandLine } from '../text-generation/requests/source-control-text-generation-requests'

// A tour reads the whole change, so it gets far longer than a commit message.
const REVIEW_GUIDE_TIMEOUT_MS = 240_000

const ChangedFile = lazyZodSchema(() =>
  z.object({
    path: z.string().min(1).max(4_096),
    oldPath: z.string().max(4_096).optional(),
    status: z.string().max(32),
    additions: z.number().int().nonnegative(),
    deletions: z.number().int().nonnegative(),
    isBinary: z.boolean().optional(),
    diff: z.string().max(2_000_000).optional()
  })
)

export const GenerateReviewGuideArgs = lazyZodSchema(() =>
  z.object({
    repoPath: z.string().min(1),
    repoId: z.string().nullish(),
    requestId: z.string().trim().min(1).max(128),
    headSha: z.string().max(128).nullish(),
    context: z.object({
      title: z.string().max(2_000),
      description: z.string().max(200_000),
      sourceBranch: z.string().max(1_000).optional(),
      targetBranch: z.string().max(1_000).optional(),
      files: z.array(ChangedFile).max(5_000)
    })
  })
)

export const CancelReviewGuideArgs = lazyZodSchema(() =>
  z.object({ requestId: z.string().trim().min(1).max(128) })
)

export type ReviewGuideHost = {
  store: Store
  agentEnvironment?: CommitMessageAgentEnvironmentResolvers
}

type ActiveRequest = { requestId: string; cwd: string }
// One tour per window: a new request replaces the window's previous one.
const activeRequests = new Map<string, ActiveRequest>()

const canceled = { success: false as const, error: 'Generation canceled.', canceled: true }

/** Keeps the last reply that failed to parse so a broken guide can be diagnosed. */
async function saveUnreadableReply(rawOutput: string): Promise<string | null> {
  try {
    const path = join(app.getPath('logs'), 'review-guide-last-reply.txt')
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, rawOutput, 'utf8')
    return path
  } catch {
    return null
  }
}

export function cancelReviewGuideRequest(owner: string, requestId?: string): void {
  const active = activeRequests.get(owner)
  if (active && (requestId === undefined || active.requestId === requestId)) {
    activeRequests.delete(owner)
    cancelLocalGeneration('review-guide', active.cwd)
  }
}

export async function generateReviewGuideRequest(
  host: ReviewGuideHost,
  owner: string,
  rawArgs: unknown
): Promise<ReviewGuideGenerationResult> {
  const args = GenerateReviewGuideArgs.parse(rawArgs)
  const repo = assertRegisteredRepo({ repoPath: args.repoPath, repoId: args.repoId }, host.store)
  if (getRepoRoutingConnectionId(repo)) {
    return {
      success: false,
      error: 'Review guides currently run only for repositories on this computer.'
    }
  }
  if (args.context.files.length === 0) {
    return { success: false, error: 'This merge request has no changed files to guide.' }
  }
  const resolved = resolveCommitMessageSettings(
    host.store.getSettings(),
    getCommitMessageModelDiscoveryHostKey(null),
    'pullRequest',
    repo
  )
  if (!resolved.ok) {
    return { success: false, error: resolved.error, ...textGenerationFailureCodeFields(resolved) }
  }
  const gitOptions = getLocalProjectWorktreeGitOptions(host.store, repo)
  cancelReviewGuideRequest(owner)
  const request: ActiveRequest = { requestId: args.requestId, cwd: repo.path }
  activeRequests.set(owner, request)
  try {
    const localEnv = await prepareLocalCommitMessageAgentEnv(
      resolved.params.agentId,
      host.agentEnvironment,
      getLocalAgentRuntimeTarget(gitOptions)
    )
    if (activeRequests.get(owner) !== request) {
      return canceled
    }
    if (!localEnv.ok) {
      return { success: false, error: localEnv.error }
    }
    const target = getLocalTextGenerationTarget(repo.path, gitOptions, localEnv.env)
    const prompt = fitPromptToLocalCommandLine(
      resolved.params,
      target,
      (budget) => buildReviewGuidePrompt(args.context, budget ?? REVIEW_GUIDE_PATCH_BUDGET),
      REVIEW_GUIDE_PATCH_BUDGET
    )
    const result = await runGenerationRequest({
      params: resolved.params,
      prompt,
      target,
      operation: 'review-guide',
      spawnAgent: spawnSourceControlAgent,
      timeoutMs: REVIEW_GUIDE_TIMEOUT_MS
    })
    if (activeRequests.get(owner) !== request) {
      return canceled
    }
    if (!result.success) {
      return {
        success: false,
        error: result.error,
        canceled: result.canceled,
        ...textGenerationFailureCodeFields(result)
      }
    }
    const parsed = extractReviewGuideJson(result.rawOutput)
    const guide = normalizeReviewGuide(parsed, args.context.files, {
      headSha: args.headSha ?? null,
      generatedAt: Date.now(),
      ...(result.agentLabel ? { agentLabel: result.agentLabel } : {})
    })
    if (guide) {
      return { success: true, guide }
    }
    const savedTo = await saveUnreadableReply(result.rawOutput)
    const reason =
      parsed === undefined
        ? 'The agent’s reply had no readable JSON.'
        : 'The agent’s reply did not place any of this merge request’s files in a stop.'
    return {
      success: false,
      error: savedTo ? `${reason} The reply was saved to ${savedTo}.` : reason
    }
  } finally {
    if (activeRequests.get(owner) === request) {
      activeRequests.delete(owner)
    }
  }
}
