import { describe, expect, it } from 'vitest'
import type {
  GitLabMRListInsights,
  GitLabWorkItem
} from '../../../../../../shared/gitlab/gitlab-types'
import { filterAndSortMRs } from './gitlab-mr-board-filter'

const insights = (patch: Partial<GitLabMRListInsights>): GitLabMRListInsights => ({
  pipeline: 'success',
  approvalsRequired: 1,
  approvalsGiven: 0,
  approvedByViewer: false,
  viewerIsReviewer: false,
  viewerIsAuthor: false,
  additions: 10,
  deletions: 0,
  files: 1,
  ...patch
})

const mr = (number: number, patch: Partial<GitLabWorkItem> = {}): GitLabWorkItem => ({
  id: `gitlab-mr-${number}`,
  type: 'mr',
  number,
  title: `Change ${number}`,
  state: 'opened',
  url: '',
  labels: [],
  updatedAt: `2026-01-0${number}T00:00:00Z`,
  author: 'sample-user',
  branchName: `feature/${number}`,
  baseRefName: 'main',
  repoId: 'acme/web-app',
  ...patch
})

const ITEMS = [
  mr(1, { listInsights: insights({ pipeline: 'failed', viewerIsReviewer: true }) }),
  mr(2, { listInsights: insights({ pipeline: 'running', approvalsGiven: 1, additions: 400 }) }),
  mr(3, {
    listInsights: insights({ pipeline: 'pending', viewerIsReviewer: true, approvedByViewer: true })
  }),
  mr(4)
]
const ANY = { pipeline: 'any', approval: 'any' } as const
const numbers = (rows: GitLabWorkItem[]): number[] => rows.map((row) => row.number)

describe('MR board filtering', () => {
  it('treats pending pipelines as running and drops rows without insights', () => {
    expect(
      numbers(filterAndSortMRs(ITEMS, { ...ANY, pipeline: 'running' }, '', 'updated'))
    ).toEqual([3, 2])
    expect(numbers(filterAndSortMRs(ITEMS, { ...ANY, pipeline: 'failed' }, '', 'updated'))).toEqual(
      [1]
    )
  })

  it('splits approvals into needs-mine, pending and approved', () => {
    expect(
      numbers(filterAndSortMRs(ITEMS, { ...ANY, approval: 'needs-mine' }, '', 'updated'))
    ).toEqual([1])
    expect(
      numbers(filterAndSortMRs(ITEMS, { ...ANY, approval: 'approved' }, '', 'updated'))
    ).toEqual([2])
    expect(
      numbers(filterAndSortMRs(ITEMS, { ...ANY, approval: 'pending' }, '', 'updated'))
    ).toEqual([3, 1])
  })

  it('searches titles, !iids and branches and sorts by size', () => {
    expect(numbers(filterAndSortMRs(ITEMS, ANY, '!2', 'updated'))).toEqual([2])
    expect(numbers(filterAndSortMRs(ITEMS, ANY, 'feature/4', 'updated'))).toEqual([4])
    expect(numbers(filterAndSortMRs(ITEMS, ANY, '', 'size'))[0]).toBe(2)
  })
})
