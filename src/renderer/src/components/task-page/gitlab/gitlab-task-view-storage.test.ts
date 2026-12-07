import { describe, expect, it } from 'vitest'
import { resolveGitLabTaskViewState } from './gitlab-task-view-storage'

describe('resolveGitLabTaskViewState', () => {
  it('restores saved values and falls back per field when saved state is stale or foreign', () => {
    expect(
      resolveGitLabTaskViewState({ view: 'issues', filter: 'assigned-to-me', mrInvolvement: null })
    ).toEqual({ view: 'issues', filter: 'assigned-to-me', mrInvolvement: null })
    // An MR-only state chip saved alongside the Issues view must not reach the issues query.
    expect(
      resolveGitLabTaskViewState({ view: 'issues', filter: 'merged', mrInvolvement: 'reviewing' })
    ).toEqual({ view: 'issues', filter: 'opened', mrInvolvement: 'reviewing' })
    expect(
      resolveGitLabTaskViewState({ view: 'boards', filter: 42, mrInvolvement: 'everyone' })
    ).toEqual({ view: 'mrs', filter: 'opened', mrInvolvement: null })
    expect(resolveGitLabTaskViewState('mrs')).toEqual({
      view: 'mrs',
      filter: 'opened',
      mrInvolvement: null
    })
  })
})
