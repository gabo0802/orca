// @vitest-environment happy-dom
import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type {
  GitLabMRListInsights,
  GitLabWorkItem
} from '../../../../../shared/gitlab/gitlab-types'
import type { Repo } from '../../../../../shared/repository/repo-types'
import { forgetGitLabListMemory } from './gitlab-list-memory'
import { useTaskPageGitLabLoading } from './use-task-page-gitlab-loading'
import { readMRBoardPrefs, setMRBoardPrefs } from './mr-board/gitlab-mr-board-store'

const api = vi.hoisted(() => ({ listMRs: vi.fn() }))
vi.mock('@/runtime/repository-gitlab/gitlab-owner-api', () => ({ gitLabApiFor: () => api }))

const fullReads = () => api.listMRs.mock.calls.filter(([args]) => !args.skipInsights).length

afterEach(() => {
  setMRBoardPrefs({ ...readMRBoardPrefs(), pipeline: 'any', approval: 'any', sort: 'updated' })
  forgetGitLabListMemory()
  vi.clearAllMocks()
})

const repo: Repo = {
  id: 'repo-1',
  path: '/repo',
  displayName: 'web-app',
  badgeColor: '#000000',
  addedAt: 0
}

const mergeRequest: GitLabWorkItem = {
  id: 'gitlab-mr-7',
  type: 'mr',
  number: 7,
  title: 'Add retry to checkout',
  state: 'opened',
  url: 'https://gitlab.example.com/acme/web-app/-/merge_requests/7',
  labels: [],
  updatedAt: '2026-01-01T00:00:00Z',
  author: 'sample-user',
  repoId: 'repo-1'
}

function mountList() {
  const setters = {
    setGitlabItems: vi.fn(),
    setGitlabLoading: vi.fn(),
    setGitlabError: vi.fn(),
    setGitlabListQueryKey: vi.fn(),
    setGitlabTodos: vi.fn(),
    setGitlabTodosLoading: vi.fn()
  }
  const model = {
    ...setters,
    selectedRepos: [repo],
    selectedReposKey: 'repo-1',
    primaryRepo: repo,
    taskSource: 'gitlab' as const,
    gitlabRefreshNonce: 0,
    gitlabView: 'mrs' as const,
    activeGitlabFilter: 'opened' as const,
    gitlabMRInvolvement: null,
    gitlabItems: [],
    gitlabError: null,
    gitlabLoading: false,
    displayedGitLabItems: [],
    gitlabListQueryKey: null,
    unreachableTaskSourceHostIds: new Set<string>(),
    unreachableTaskSourceHostKey: '',
    recheckUnreachableTaskSourceHosts: vi.fn()
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the hook reads only the fields above.
  const view = renderHook(() => useTaskPageGitLabLoading(model as never))
  return { ...setters, unmount: view.unmount }
}

it('shows the rows a list query showed last while it loads again', async () => {
  api.listMRs.mockResolvedValue({ items: [mergeRequest], totalCount: 1, totalPages: 1 })
  const first = mountList()
  await waitFor(() =>
    expect(first.setGitlabItems).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'gitlab-mr-7', repoId: 'repo-1' })
    ])
  )
  // Leaving Tasks unmounts the page; coming back starts the same query while GitLab is still answering.
  first.unmount()
  api.listMRs.mockReturnValue(new Promise(() => {}))
  const second = mountList()

  expect(second.setGitlabItems).toHaveBeenCalledWith([
    expect.objectContaining({ id: 'gitlab-mr-7', repoId: 'repo-1' })
  ])
  expect(second.setGitlabLoading).toHaveBeenLastCalledWith(true)
  // Two full reads; the first load also ran a rows-first preview, the second showed the remembered rows instead.
  expect(fullReads()).toBe(2)
  expect(api.listMRs.mock.calls.filter(([args]) => args.skipInsights)).toHaveLength(1)
})

it('starts from an empty list when the last load of that query failed', async () => {
  api.listMRs.mockResolvedValue({
    items: [],
    totalCount: 0,
    totalPages: 0,
    error: { type: 'unknown', message: 'GitLab is down' }
  })
  const first = mountList()
  await waitFor(() => expect(first.setGitlabError).toHaveBeenLastCalledWith('GitLab is down'))
  first.unmount()
  api.listMRs.mockReturnValue(new Promise(() => {}))
  const second = mountList()
  expect(second.setGitlabItems).not.toHaveBeenCalled()
})

const insights: GitLabMRListInsights = {
  pipeline: 'success',
  approvalsRequired: 1,
  approvalsGiven: 1,
  approvedByViewer: false,
  viewerIsReviewer: false,
  viewerIsAuthor: false,
  additions: 10,
  deletions: 2,
  files: 1
}

function answerPreviewFirst() {
  const full = Promise.withResolvers<unknown>()
  api.listMRs.mockImplementation(async (args: { skipInsights?: boolean }) =>
    args.skipInsights ? { items: [mergeRequest], totalCount: 1, totalPages: 1 } : full.promise
  )
  return () =>
    full.resolve({
      items: [{ ...mergeRequest, listInsights: insights }],
      totalCount: 1,
      totalPages: 1
    })
}

it('shows merge request rows before the board columns, then the full rows', async () => {
  const finishFullRead = answerPreviewFirst()
  const list = mountList()
  await waitFor(() => expect(list.setGitlabItems).toHaveBeenCalled())
  // The preview's rows: the full read is still pending, so they carry no board columns yet.
  const [previewRows] = list.setGitlabItems.mock.calls[0]
  expect(previewRows).toEqual([expect.objectContaining({ id: 'gitlab-mr-7', repoId: 'repo-1' })])
  expect(previewRows[0].listInsights).toBeUndefined()
  finishFullRead()
  await waitFor(() =>
    expect(list.setGitlabItems).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'gitlab-mr-7', listInsights: insights })
    ])
  )
})

it('waits for the columns while a pipeline filter or the size sort needs them', async () => {
  setMRBoardPrefs({ ...readMRBoardPrefs(), pipeline: 'failed' })
  const finishFullRead = answerPreviewFirst()
  const list = mountList()
  finishFullRead()
  await waitFor(() => expect(list.setGitlabLoading).toHaveBeenLastCalledWith(false))
  expect(api.listMRs.mock.calls.filter(([args]) => args.skipInsights)).toHaveLength(0)
  expect(list.setGitlabItems).toHaveBeenCalledTimes(1)
})
