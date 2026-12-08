import { describe, expect, it } from 'vitest'
import type { GitLabWorkItem } from '../../../../../shared/gitlab/gitlab-types'
import { resolveTaskPageOpenData } from './task-page-resume-data'
import type { TaskPageData } from './ui-slice-contract-core'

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

const left: TaskPageData = {
  taskSource: 'gitlab',
  preselectedRepoId: 'repo-1',
  prefilledName: 'checkout-retry',
  openGitLabWorkItem: mergeRequest,
  openGitLabSourceContext: null
}

describe('resolveTaskPageOpenData', () => {
  it('resumes the open item and source when Tasks is reopened from another view', () => {
    expect(
      resolveTaskPageOpenData(
        {},
        { activeView: 'terminal', taskPageData: left, taskPageLeftData: {} }
      )
    ).toEqual({
      taskSource: 'gitlab',
      preselectedRepoId: 'repo-1',
      openGitLabWorkItem: mergeRequest,
      openGitLabSourceContext: null
    })
  })

  it('still resets the page on a bare open while Tasks is showing', () => {
    expect(
      resolveTaskPageOpenData({}, { activeView: 'tasks', taskPageData: left, taskPageLeftData: {} })
    ).toEqual({})
  })

  it('lets an explicit target replace what was left open', () => {
    const requested: TaskPageData = { taskSource: 'github' }
    expect(
      resolveTaskPageOpenData(requested, {
        activeView: 'terminal',
        taskPageData: left,
        taskPageLeftData: {}
      })
    ).toBe(requested)
  })

  it('reopens an empty page when nothing was left open', () => {
    expect(
      resolveTaskPageOpenData(
        {},
        { activeView: 'settings', taskPageData: {}, taskPageLeftData: {} }
      )
    ).toEqual({})
  })

  it('resumes what the page showed when it was closed', () => {
    expect(
      resolveTaskPageOpenData(
        {},
        { activeView: 'terminal', taskPageData: {}, taskPageLeftData: left }
      )
    ).toMatchObject({ taskSource: 'gitlab', openGitLabWorkItem: mergeRequest })
  })
})
