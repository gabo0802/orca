import { beforeEach, expect, it, vi } from 'vitest'
import { glabExecFileAsync } from '../../git/command-runner/hosted-cli/glab-exec-file'
import { fetchGitLabUploadImage, sniffImageMimeType } from './gitlab-upload-image'

vi.mock('../requests/glab-request-admission', () => ({
  acquire: vi.fn(async () => {}),
  release: vi.fn()
}))
vi.mock('../../git/command-runner/hosted-cli/glab-exec-file', () => ({
  glabExecFileAsync: vi.fn()
}))
vi.mock('../projects/gitlab-known-host-probe', () => ({ getGlabKnownHosts: vi.fn(async () => []) }))
vi.mock('../issues/gitlab-issue-source-resolution', () => ({
  resolveIssueSource: vi.fn(async () => ({
    source: { host: 'gitlab.example.com', path: 'acme/web-app' }
  }))
}))

const SECRET = '0123456789abcdef0123456789abcdef'
// A PNG signature with every byte value above 0x7f, which a utf-8 capture would mangle.
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from([0x80, 0xff, 0x00])])

beforeEach(() => {
  vi.mocked(glabExecFileAsync).mockReset()
})

it('reads the attachment through the uploads API and returns it as a data URL', async () => {
  vi.mocked(glabExecFileAsync).mockResolvedValue({ stdout: PNG.toString('latin1'), stderr: '' })

  const image = await fetchGitLabUploadImage('/repo', `/uploads/${SECRET}/screen%20shot.png`)

  expect(image).toBe(`data:image/png;base64,${PNG.toString('base64')}`)
  const [args, options] = vi.mocked(glabExecFileAsync).mock.calls[0] ?? []
  expect(args).toEqual(['api', `projects/acme%2Fweb-app/uploads/${SECRET}/screen%20shot.png`])
  expect(options).toMatchObject({ cwd: '/repo', encoding: 'latin1' })
})

it('names the project by id when the link does', async () => {
  vi.mocked(glabExecFileAsync).mockResolvedValue({ stdout: PNG.toString('latin1'), stderr: '' })

  await fetchGitLabUploadImage('/repo', `/-/project/42/uploads/${SECRET}/a.png`)

  expect(vi.mocked(glabExecFileAsync).mock.calls[0]?.[0]).toEqual([
    'api',
    `projects/42/uploads/${SECRET}/a.png`
  ])
})

it('passes the host for SSH-connected repos', async () => {
  vi.mocked(glabExecFileAsync).mockResolvedValue({ stdout: PNG.toString('latin1'), stderr: '' })

  await fetchGitLabUploadImage('/repo', `/uploads/${SECRET}/a.png`, undefined, 'ssh-1', {
    host: 'gitlab.example.com',
    path: 'acme/web-app'
  })

  expect(vi.mocked(glabExecFileAsync).mock.calls[0]?.[0]).toEqual([
    'api',
    '--hostname',
    'gitlab.example.com',
    `projects/acme%2Fweb-app/uploads/${SECRET}/a.png`
  ])
})

it('returns null for non-images, failed reads and links that are not uploads', async () => {
  vi.mocked(glabExecFileAsync).mockResolvedValueOnce({ stdout: '<svg/>', stderr: '' })
  expect(await fetchGitLabUploadImage('/repo', `/uploads/${SECRET}/a.svg`)).toBeNull()

  vi.mocked(glabExecFileAsync).mockRejectedValueOnce(new Error('HTTP 404'))
  expect(await fetchGitLabUploadImage('/repo', `/uploads/${SECRET}/a.png`)).toBeNull()

  expect(await fetchGitLabUploadImage('/repo', '/uploads/not-a-secret/a.png')).toBeNull()
  expect(await fetchGitLabUploadImage('/repo', 'https://example.com/a.png')).toBeNull()
  expect(glabExecFileAsync).toHaveBeenCalledTimes(2)
})

it('recognizes common image types by their first bytes', () => {
  expect(sniffImageMimeType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
  expect(sniffImageMimeType(Buffer.from('GIF89a...', 'latin1'))).toBe('image/gif')
  expect(sniffImageMimeType(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1'))).toBe('image/webp')
  expect(sniffImageMimeType(Buffer.from('not an image'))).toBeNull()
})
