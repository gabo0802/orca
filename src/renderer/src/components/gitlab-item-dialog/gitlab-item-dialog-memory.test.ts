import { afterEach, describe, expect, it } from 'vitest'
import type { GitLabWorkItemDetails } from '../../../../shared/gitlab/gitlab-types'
import {
  forgetGitLabItemDialogMemory,
  recallGitLabDetails,
  rememberGitLabDetails
} from './gitlab-item-dialog-memory'

const details = (title: string): GitLabWorkItemDetails => ({
  item: {
    id: 'gitlab-mr-7',
    type: 'mr',
    number: 7,
    title,
    state: 'opened',
    url: 'https://gitlab.example.com/acme/web-app/-/merge_requests/7',
    labels: [],
    updatedAt: '2026-01-01T00:00:00Z',
    author: 'sample-user'
  },
  body: '',
  comments: []
})

describe('GitLab item dialog memory', () => {
  afterEach(forgetGitLabItemDialogMemory)

  it('recalls details by owner and ignores items without one', () => {
    rememberGitLabDetails('acme/web-app\0mr\x007', details('A'))
    rememberGitLabDetails(null, details('B'))
    expect(recallGitLabDetails('acme/web-app\0mr\x007')?.item.title).toBe('A')
    expect(recallGitLabDetails('acme/web-app\0mr\x008')).toBeNull()
    expect(recallGitLabDetails(null)).toBeNull()
  })

  it('keeps only the most recently used items', () => {
    for (let index = 0; index < 25; index++) {
      rememberGitLabDetails(`owner-${index}`, details(String(index)))
    }
    rememberGitLabDetails('owner-5', details('5 again'))
    rememberGitLabDetails('owner-25', details('25'))
    expect(recallGitLabDetails('owner-4')).toBeNull()
    expect(recallGitLabDetails('owner-6')).toBeNull()
    expect(recallGitLabDetails('owner-5')?.item.title).toBe('5 again')
    expect(recallGitLabDetails('owner-24')?.item.title).toBe('24')
  })
})
