import type {
  GitLabMRListInsights,
  GitLabMRPipelineStatus,
  GitLabProjectRef,
  GitLabWorkItem
} from '../../../shared/gitlab/gitlab-types'
import { glabExecFileAsync } from '../../git/command-runner/hosted-cli/glab-exec-file'

// The REST list has no pipeline, approval or size facts; one GraphQL read per page fills them in.
// Approval fields differ by edition, so the query steps down until the instance accepts it.
const FIELD_TIERS = [
  'approvalsRequired approvedBy(first: 20) { nodes { username } }',
  'approvedBy(first: 20) { nodes { username } }',
  ''
] as const
// Small batches stay under GitLab's query complexity limit even with nested user lists.
const BATCH_SIZE = 10
const tierByHost = new Map<string, number>()

type Options = Parameters<typeof glabExecFileAsync>[1]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function usernames(connection: unknown): string[] {
  if (!isRecord(connection) || !Array.isArray(connection.nodes)) {
    return []
  }
  return connection.nodes.flatMap((node) =>
    isRecord(node) && typeof node.username === 'string' ? [node.username] : []
  )
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function mapPipelineStatus(status: unknown): GitLabMRPipelineStatus {
  switch (typeof status === 'string' ? status.toUpperCase() : '') {
    case 'SUCCESS':
      return 'success'
    case 'FAILED':
      return 'failed'
    case 'RUNNING':
    case 'CANCELING':
      return 'running'
    case 'CREATED':
    case 'PENDING':
    case 'PREPARING':
    case 'WAITING_FOR_RESOURCE':
    case 'WAITING_FOR_CALLBACK':
    case 'SCHEDULED':
      return 'pending'
    case 'MANUAL':
      return 'manual'
    case 'CANCELED':
      return 'canceled'
    case 'SKIPPED':
      return 'skipped'
    default:
      return 'none'
  }
}

function buildQuery(projectPath: string, iids: readonly number[], tier: number): string {
  const iidList = JSON.stringify(iids.map(String))
  return (
    `query { currentUser { username } project(fullPath: ${JSON.stringify(projectPath)}) {` +
    ` mergeRequests(iids: ${iidList}, first: ${iids.length}) { nodes {` +
    ` iid author { username } headPipeline { status }` +
    ` diffStatsSummary { additions deletions fileCount }` +
    ` reviewers(first: 20) { nodes { username } } ${FIELD_TIERS[tier]} } } } }`
  )
}

function isSchemaError(message: string): boolean {
  return /doesn't exist on type|field .* not found|undefined field|cannot query field/i.test(
    message
  )
}

type QueryOutcome = { data: unknown } | { schemaError: true } | { failed: true }

async function runQuery(
  hostArgs: string[],
  options: Options,
  query: string
): Promise<QueryOutcome> {
  try {
    const { stdout } = await glabExecFileAsync(
      ['api', ...hostArgs, 'graphql', '-f', `query=${query}`],
      options
    )
    const parsed: unknown = JSON.parse(stdout)
    if (!isRecord(parsed)) {
      return { failed: true }
    }
    const errors = Array.isArray(parsed.errors) ? parsed.errors : []
    const messages = errors.map((error) =>
      isRecord(error) && typeof error.message === 'string' ? error.message : ''
    )
    if (messages.some(isSchemaError)) {
      return { schemaError: true }
    }
    return parsed.data ? { data: parsed.data } : { failed: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return isSchemaError(message) ? { schemaError: true } : { failed: true }
  }
}

function insightsFrom(node: Record<string, unknown>, viewer: string | null): GitLabMRListInsights {
  const pipeline = isRecord(node.headPipeline) ? node.headPipeline.status : undefined
  const stats = isRecord(node.diffStatsSummary) ? node.diffStatsSummary : {}
  const approvedBy = usernames(node.approvedBy)
  const reviewers = usernames(node.reviewers)
  const author = isRecord(node.author) ? node.author.username : undefined
  return {
    pipeline: mapPipelineStatus(pipeline),
    approvalsRequired: numberOrNull(node.approvalsRequired),
    approvalsGiven: approvedBy.length,
    approvedByViewer: viewer !== null && approvedBy.includes(viewer),
    viewerIsReviewer: viewer !== null && reviewers.includes(viewer),
    viewerIsAuthor: viewer !== null && author === viewer,
    additions: numberOrNull(stats.additions),
    deletions: numberOrNull(stats.deletions),
    files: numberOrNull(stats.fileCount)
  }
}

async function readBatch(
  iids: readonly number[],
  projectRef: GitLabProjectRef,
  hostArgs: string[],
  options: Options,
  into: Map<string, GitLabMRListInsights>
): Promise<void> {
  for (let tier = tierByHost.get(projectRef.host) ?? 0; tier < FIELD_TIERS.length; tier++) {
    const outcome = await runQuery(hostArgs, options, buildQuery(projectRef.path, iids, tier))
    if ('schemaError' in outcome) {
      continue
    }
    if ('failed' in outcome) {
      return
    }
    tierByHost.set(projectRef.host, tier)
    const data = isRecord(outcome.data) ? outcome.data : {}
    const viewerName = isRecord(data.currentUser) ? data.currentUser.username : undefined
    const viewer = typeof viewerName === 'string' ? viewerName : null
    const project = isRecord(data.project) ? data.project : {}
    const connection = isRecord(project.mergeRequests) ? project.mergeRequests : {}
    const nodes = Array.isArray(connection.nodes) ? connection.nodes.filter(isRecord) : []
    for (const node of nodes) {
      into.set(String(node.iid), insightsFrom(node, viewer))
    }
    return
  }
}

/** Adds `listInsights` to MR rows; a failed batch leaves its rows as the REST list returned them. */
export async function addMergeRequestListInsights(
  items: GitLabWorkItem[],
  projectRef: GitLabProjectRef,
  hostArgs: string[],
  options: Options
): Promise<GitLabWorkItem[]> {
  const iids = items.filter((item) => item.type === 'mr').map((item) => item.number)
  const byIid = new Map<string, GitLabMRListInsights>()
  const batches: number[][] = []
  for (let start = 0; start < iids.length; start += BATCH_SIZE) {
    batches.push(iids.slice(start, start + BATCH_SIZE))
  }
  const [first, ...rest] = batches
  if (!first) {
    return items
  }
  // The first batch settles which approval fields this host accepts; the rest reuse that answer.
  await readBatch(first, projectRef, hostArgs, options, byIid)
  await Promise.all(rest.map((batch) => readBatch(batch, projectRef, hostArgs, options, byIid)))
  if (byIid.size === 0) {
    return items
  }
  return items.map((item) => {
    const listInsights = item.type === 'mr' ? byIid.get(String(item.number)) : undefined
    return listInsights ? { ...item, listInsights } : item
  })
}
