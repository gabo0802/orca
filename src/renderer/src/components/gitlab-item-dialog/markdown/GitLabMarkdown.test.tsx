// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { GitLabMarkdown, GitLabMarkdownSourceContext } from './GitLabMarkdown'
import type { GitLabMarkdownSource } from './gitlab-upload-images'

const api = vi.hoisted(() => ({ uploadImage: vi.fn() }))
vi.mock('@/runtime/repository-gitlab/gitlab-owner-api', () => ({ gitLabApiFor: () => api }))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const SECRET = '0123456789abcdef0123456789abcdef'
const PROJECT = 'https://gitlab.example.com/acme/web-app'
const IMAGE = 'data:image/png;base64,iVBORw0KGgo='

const source: GitLabMarkdownSource = {
  repoSelector: { repoPath: '/repo', repoId: 'repo' },
  projectRef: { host: 'gitlab.example.com', path: 'acme/web-app' },
  projectWebUrl: PROJECT
}

function renderMarkdown(content: string, withSource = true) {
  return render(
    <GitLabMarkdownSourceContext.Provider value={withSource ? source : null}>
      <GitLabMarkdown content={content} />
    </GitLabMarkdownSourceContext.Provider>
  )
}

it('renders emoji shortcodes outside code', () => {
  const { container } = renderMarkdown('### :scroll: Notes\n\nDone :white_check_mark: `:scroll:`')

  expect(screen.getByRole('heading').textContent).toBe('📜 Notes')
  expect(container.textContent).toContain('Done ✅')
  expect(container.querySelector('code')?.textContent).toBe(':scroll:')
  expect(container.textContent).not.toContain(':white_check_mark:')
})

it('keeps unknown shortcodes and times as written', () => {
  const { container } = renderMarkdown('Meet at 10:30:45 :not_an_emoji:')

  expect(container.textContent).toContain('10:30:45 :not_an_emoji:')
})

it('loads attachment images through the API and drops the size suffix', async () => {
  api.uploadImage.mockResolvedValue(IMAGE)
  const { container } = renderMarkdown(
    `![screen.png](/uploads/${SECRET}/screen.png){width=625 height=71}`
  )

  await waitFor(() => expect(container.querySelector('img')?.getAttribute('src')).toBe(IMAGE))
  expect(api.uploadImage).toHaveBeenCalledWith({
    repoPath: '/repo',
    repoId: 'repo',
    projectRef: source.projectRef,
    path: `/uploads/${SECRET}/screen.png`
  })
  expect(container.textContent).not.toContain('width=')
  expect(container.querySelector('a')?.getAttribute('href')).toBe(
    `${PROJECT}/uploads/${SECRET}/screen.png`
  )
})

it('points attachment links at the project when the image cannot be read', async () => {
  api.uploadImage.mockResolvedValue(null)
  const { container } = renderMarkdown(`[report.pdf](/uploads/${SECRET}/report.pdf)`)

  expect(container.querySelector('a')?.getAttribute('href')).toBe(
    `${PROJECT}/uploads/${SECRET}/report.pdf`
  )
  // Only images are fetched; other attachments stay links.
  expect(api.uploadImage).not.toHaveBeenCalled()
})

it('renders without a source, leaving links relative', () => {
  const { container } = renderMarkdown(`![a](/uploads/${SECRET}/a.png) :tada:`, false)

  expect(container.textContent).toContain('🎉')
  expect(api.uploadImage).not.toHaveBeenCalled()
})
