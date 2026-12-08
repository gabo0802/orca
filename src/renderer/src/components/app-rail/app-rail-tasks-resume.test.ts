// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it } from 'vitest'
import { useAppStore } from '@/store/index'
import type { GitLabWorkItem } from '../../../../shared/gitlab/gitlab-types'
import { activateListRailItem } from './app-rail-navigation'

const initial = useAppStore.getState()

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

beforeEach(() => {
  useAppStore.setState(initial, true)
})
afterEach(() => {
  useAppStore.setState(initial, true)
})

it.each(['activity', 'workspaces'] as const)(
  'reopens the merge request after leaving Tasks through %s and clicking Tasks again',
  (railItem) => {
    useAppStore.getState().openTaskPage({
      taskSource: 'gitlab',
      preselectedRepoId: 'repo-1',
      openGitLabWorkItem: mergeRequest
    })
    activateListRailItem(useAppStore, railItem)
    expect(useAppStore.getState().activeView).toBe('terminal')

    useAppStore.getState().openTaskPage()
    expect(useAppStore.getState()).toMatchObject({
      activeView: 'tasks',
      taskPageData: { taskSource: 'gitlab', openGitLabWorkItem: mergeRequest }
    })
  }
)

it('reopens the merge request after Esc closes Tasks', () => {
  useAppStore.getState().openTaskPage({ taskSource: 'gitlab', openGitLabWorkItem: mergeRequest })
  useAppStore.getState().closeTaskPage()
  useAppStore.getState().openTaskPage()
  expect(useAppStore.getState().taskPageData.openGitLabWorkItem).toBe(mergeRequest)
})
