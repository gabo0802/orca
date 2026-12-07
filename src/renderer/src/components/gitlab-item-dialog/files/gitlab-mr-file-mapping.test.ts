import { describe, expect, it } from 'vitest'
import {
  getGitLabCommentableLineNumbers,
  reconstructGitLabFileContentsFromPatch
} from './gitlab-mr-file-mapping'

const PATCH = [
  '@@ -2,3 +2,4 @@ header',
  ' keep',
  '-old',
  '+new',
  '+added',
  ' tail',
  '\\ No newline at end of file',
  '@@ -10,1 +11,1 @@',
  '-ten',
  '+eleven',
  ''
].join('\n')

describe('GitLab MR patch parsing', () => {
  it('lists only new-side lines inside hunks as commentable', () => {
    expect(getGitLabCommentableLineNumbers(PATCH)).toEqual([2, 3, 4, 5, 11])
  })

  it('rebuilds both sides with every hunk line at its real line number', () => {
    const contents = reconstructGitLabFileContentsFromPatch(PATCH)
    const original = contents.original.split('\n')
    const modified = contents.modified.split('\n')
    expect(original.slice(1, 4)).toEqual(['keep', 'old', 'tail'])
    expect(original[9]).toBe('ten')
    expect(modified.slice(1, 5)).toEqual(['keep', 'new', 'added', 'tail'])
    expect(modified[10]).toBe('eleven')
  })
})
