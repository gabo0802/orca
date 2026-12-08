import { afterEach, expect, it, vi } from 'vitest'
import { getWorkItemDetails } from './work-item-details'

const project = { host: 'gitlab.example.com', path: 'acme/web-app' }

const seams = vi.hoisted(() => {
  const started: string[] = []
  let releaseMergeRequest: () => void = () => {}
  const mergeRequestReply = {
    iid: 7,
    title: 'Add retry to checkout',
    state: 'opened',
    description: 'Retries the payment call.',
    sha: 'h',
    diff_refs: { base_sha: 'b', head_sha: 'h', start_sha: 's' },
    head_pipeline: { id: 41, status: 'success' },
    reviewers: [{ id: 3, username: 'sample-reviewer', name: 'Sample Reviewer' }]
  }
  return {
    started,
    mergeRequestReply,
    releaseMergeRequest: () => releaseMergeRequest(),
    exec: async () => {
      started.push('merge request')
      await new Promise<void>((resolve) => {
        releaseMergeRequest = resolve
      })
      return { stdout: JSON.stringify(mergeRequestReply), stderr: '' }
    },
    track:
      <T>(name: string, value: T) =>
      async () => {
        started.push(name)
        return value
      }
  }
})

vi.mock('../../git/command-runner/hosted-cli/glab-exec-file', () => ({
  glabExecFileAsync: seams.exec
}))
vi.mock('../merge-requests/mr-discussion-notes', () => ({
  fetchDiscussionComments: seams.track('comments', [])
}))
vi.mock('../merge-requests/mr-file-diffs', () => ({
  fetchMRFiles: seams.track('files', [])
}))
vi.mock('../merge-requests/mr-reviewers-and-approvals', () => ({
  fetchMRReviewers: vi.fn(async () => {
    seams.started.push('reviewers')
    throw new Error('glab: HTTP 403')
  }),
  fetchMRApprovalState: seams.track('approvals', undefined)
}))
vi.mock('../pipelines/pipeline-job-graph', () => ({
  fetchPipelineJobs: seams.track('pipeline jobs', [])
}))

afterEach(() => {
  seams.started.length = 0
})

it('starts every merge request read at once and only the pipeline jobs wait for the merge request', async () => {
  const details = getWorkItemDetails('/repo', 7, 'mr', undefined, null, project)
  await vi.waitFor(() => expect(seams.started).toContain('files'))
  expect([...seams.started].sort()).toEqual(
    ['approvals', 'comments', 'files', 'merge request', 'reviewers'].sort()
  )

  seams.releaseMergeRequest()
  const result = await details
  expect(seams.started).toContain('pipeline jobs')
  expect(result).toMatchObject({
    body: 'Retries the payment call.',
    headSha: 'h',
    pipeline: { id: 41 },
    pipelineJobs: [],
    // The reviewers read failed, so the merge request's own list stands in.
    reviewers: [expect.objectContaining({ username: 'sample-reviewer' })]
  })
})

it('reads only the merge request for an early summary and marks it partial', async () => {
  const summary = getWorkItemDetails(
    '/repo',
    7,
    'mr',
    undefined,
    null,
    project,
    {},
    {
      summaryOnly: true
    }
  )
  await vi.waitFor(() => expect(seams.started).toEqual(['merge request']))
  seams.releaseMergeRequest()
  expect(await summary).toMatchObject({
    body: 'Retries the payment call.',
    comments: [],
    pipeline: { id: 41 },
    reviewers: [expect.objectContaining({ username: 'sample-reviewer' })],
    partial: true
  })
  expect(seams.started).toEqual(['merge request'])
})
