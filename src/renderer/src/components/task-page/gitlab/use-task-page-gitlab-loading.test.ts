// @vitest-environment happy-dom
import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { GitLabWorkItem } from '../../../../../shared/gitlab/gitlab-types'
import type { Repo } from '../../../../../shared/repository/repo-types'
import { forgetGitLabListMemory } from './gitlab-list-memory'
import { useTaskPageGitLabLoading } from './use-task-page-gitlab-loading'

const api = vi.hoisted(() => ({ listMRs: vi.fn() }))
vi.mock('@/runtime/repository-gitlab/gitlab-owner-api', () => ({ gitLabApiFor: () => api }))

afterEach(() => {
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
  expect(api.listMRs).toHaveBeenCalledTimes(2)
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
