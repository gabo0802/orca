import { expect, it } from 'vitest'
import {
  absoluteGitLabUploadUrl,
  gitLabProjectWebUrl,
  parseGitLabUploadPath
} from './gitlab-markdown-uploads'

const SECRET = '0123456789abcdef0123456789abcdef'

it('parses project-relative and id-based upload links', () => {
  expect(parseGitLabUploadPath(`/uploads/${SECRET}/image%20(1).png`)).toEqual({
    secret: SECRET,
    filename: 'image (1).png'
  })
  expect(parseGitLabUploadPath(`/-/project/42/uploads/${SECRET}/a.png`)).toEqual({
    secret: SECRET,
    filename: 'a.png',
    projectId: 42
  })
  expect(parseGitLabUploadPath(`/uploads/${SECRET}/a.png?x=1`)).toBeNull()
  expect(parseGitLabUploadPath(`/uploads/${SECRET}/../a.png`)).toBeNull()
  expect(parseGitLabUploadPath('/uploads/short/a.png')).toBeNull()
})

it('finds the project page from an MR page', () => {
  expect(gitLabProjectWebUrl('https://gitlab.example.com/acme/web-app/-/merge_requests/7')).toBe(
    'https://gitlab.example.com/acme/web-app'
  )
  expect(gitLabProjectWebUrl('')).toBeNull()
  expect(gitLabProjectWebUrl('javascript:alert(1)/-/x')).toBeNull()
})

it('points upload links at the project page or the instance', () => {
  const project = 'https://gitlab.example.com/acme/web-app'
  expect(absoluteGitLabUploadUrl(project, `/uploads/${SECRET}/a.png`)).toBe(
    `${project}/uploads/${SECRET}/a.png`
  )
  expect(absoluteGitLabUploadUrl(project, `/-/project/42/uploads/${SECRET}/a.png`)).toBe(
    `https://gitlab.example.com/-/project/42/uploads/${SECRET}/a.png`
  )
  expect(absoluteGitLabUploadUrl(project, '/acme/web-app/-/issues/1')).toBeNull()
})
