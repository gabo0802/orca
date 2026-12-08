// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { GitLabWorkItem } from '../../../../shared/gitlab/gitlab-types'
import GitLabItemDialog from './GitLabItemDialog'
import { forgetGitLabItemDialogMemory } from './gitlab-item-dialog-memory'

const api = vi.hoisted(() => ({
  workItemDetails: vi.fn(),
  // The early MR-only read (summaryOnly); by default it never answers, so tests see only the full read.
  summaryDetails: vi.fn((): Promise<unknown> => new Promise(() => {})),
  listLabels: vi.fn(async () => []),
  updateMR: vi.fn()
}))
// These tests never open Files; the real diff viewer loads Monaco, whose clipboard service rejects on test clicks.
vi.mock('./files/gitlab-files-combined-diff', () => ({ GitLabFilesCombinedDiff: () => null }))
vi.mock('@/runtime/repository-gitlab/gitlab-owner-api', () => ({
  gitLabApiFor: () => ({
    ...api,
    workItemDetails: (args: { summaryOnly?: boolean }) =>
      args.summaryOnly ? api.summaryDetails() : api.workItemDetails(args)
  })
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  // Each test reuses item ids; remembered details or tabs from the last one must not leak in.
  forgetGitLabItemDialogMemory()
})

const mergeRequest = (number: number): GitLabWorkItem => ({
  id: `gitlab-mr-${number}`,
  type: 'mr',
  number,
  title: `MR ${number}`,
  state: 'opened',
  url: '',
  labels: [],
  updatedAt: '',
  author: null,
  repoId: 'repo'
})

const dialog = (item: GitLabWorkItem | null) => (
  <GitLabItemDialog item={item} repoPath="/repo" repoId="repo" onClose={() => {}} />
)

const openTab = (name: RegExp) =>
  fireEvent.mouseDown(screen.getByRole('tab', { name }), { button: 0 })

it('sends only the edited fields after a failed save rereads a teammate change', async () => {
  const before = { item: { ...mergeRequest(1), labels: ['bug'] }, body: 'Old text', comments: [] }
  const teammate = {
    ...before,
    item: { ...before.item, title: 'Their title', labels: ['bug', 'urgent'] }
  }
  api.workItemDetails.mockResolvedValueOnce(before).mockResolvedValue(teammate)
  api.updateMR.mockResolvedValue({ ok: false, error: 'offline' })
  render(dialog(mergeRequest(1)))
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
  fireEvent.change(screen.getByDisplayValue('Old text'), { target: { value: 'New text' } })
  fireEvent.change(screen.getByDisplayValue('bug'), { target: { value: 'ready' } })
  const save = async () => {
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })))
    return api.updateMR.mock.lastCall?.[0].updates
  }
  await save()
  await screen.findAllByText('urgent')
  expect(await save()).toEqual({
    body: 'New text',
    addLabels: ['ready'],
    removeLabels: ['bug']
  })

  // The failed saves may have landed, so undoing the edits must still reach GitLab.
  fireEvent.change(screen.getByDisplayValue('New text'), { target: { value: 'Old text' } })
  fireEvent.change(screen.getByDisplayValue('ready'), { target: { value: 'bug' } })
  expect(await save()).toEqual({
    body: 'Old text',
    addLabels: ['bug'],
    removeLabels: ['ready']
  })
})

it('reopens a merge request on its last tab with the details it showed, then refreshes them', async () => {
  api.workItemDetails.mockImplementation(async ({ iid }: { iid: number }) => ({
    item: { ...mergeRequest(iid), title: 'Retry checkout payments' },
    body: '',
    comments: [],
    files: [{ path: 'a.ts', status: 'modified', additions: 1, deletions: 0, isBinary: false }]
  }))
  const first = render(dialog(mergeRequest(3)))
  expect(await screen.findAllByText('Retry checkout payments')).not.toHaveLength(0)
  openTab(/Conversation/)
  // Leaving Tasks unmounts the page; coming back mounts the dialog again for the same item.
  first.unmount()
  api.workItemDetails.mockReturnValue(new Promise(() => {}))
  render(dialog(mergeRequest(3)))

  expect(screen.getAllByText('Retry checkout payments')).not.toHaveLength(0)
  expect(screen.getByRole('tab', { name: /Conversation/ }).getAttribute('aria-selected')).toBe(
    'true'
  )
  expect(api.workItemDetails).toHaveBeenCalledTimes(2)
})

it('shows the description from the merge request alone while comments and files still load', async () => {
  const full = Promise.withResolvers<unknown>()
  api.workItemDetails.mockReturnValue(full.promise)
  api.summaryDetails.mockResolvedValue({
    item: mergeRequest(4),
    body: 'Retries the payment call.',
    comments: [],
    partial: true
  })
  render(dialog(mergeRequest(4)))

  expect(await screen.findByText('Retries the payment call.')).toBeTruthy()
  openTab(/Conversation/)
  // Comments are still loading, so the tab must not claim there are none.
  expect(screen.queryByText('No comments yet.')).toBeNull()

  await act(async () =>
    full.resolve({ item: mergeRequest(4), body: 'Retries the payment call.', comments: [] })
  )
  expect(await screen.findByText('No comments yet.')).toBeTruthy()
})

it('shows the load error instead of a summary whose full read failed', async () => {
  api.workItemDetails.mockResolvedValue(null)
  api.summaryDetails.mockResolvedValue({
    item: mergeRequest(5),
    body: 'Partial body',
    comments: [],
    partial: true
  })
  render(dialog(mergeRequest(5)))
  expect(await screen.findByText('Could not load this item. Refresh to try again.')).toBeTruthy()
  expect(screen.queryByText('Partial body')).toBeNull()
})
