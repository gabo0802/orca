import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setMainHttpClient } from '../../network/http-client'
import { _setDirectGitLabApiEnabled, runDirectGitLabApi } from './gitlab-direct-api'
import { _resetGitLabDirectHosts, rememberLocalGitLabRepoHost } from './gitlab-direct-api-hosts'
import { parseDirectApiArgs } from './gitlab-direct-api-request'
import { parseGlabApiResponse } from './glab-api-response'

const HOST = 'gitlab.example.com'
const MR_PATH = 'projects/acme%2Fweb-app/merge_requests/7'

const config: Record<string, string> = { token: 'sample-token', api_protocol: 'https' }
const readConfig = vi.fn(async (args: string[]) => config[args[2]] ?? '')
const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()

beforeEach(() => {
  _setDirectGitLabApiEnabled(true)
  setMainHttpClient({ fetch, proxySession: () => null })
})
afterEach(() => {
  _setDirectGitLabApiEnabled(false)
  setMainHttpClient(null)
  _resetGitLabDirectHosts()
  vi.clearAllMocks()
})

describe('parseDirectApiArgs', () => {
  it('takes plain reads and GraphQL queries', () => {
    expect(parseDirectApiArgs(['api', '-i', '--hostname', HOST, MR_PATH])).toEqual({
      kind: 'rest',
      hostname: HOST,
      path: MR_PATH,
      includeHeaders: true
    })
    expect(parseDirectApiArgs(['api', 'graphql', '-f', 'query={ currentUser { id } }'])).toEqual({
      kind: 'graphql',
      hostname: null,
      query: '{ currentUser { id } }',
      includeHeaders: false
    })
  })

  it('leaves writes, mutations, extra flags and glab placeholders to glab', () => {
    expect(
      parseDirectApiArgs(['api', '-X', 'POST', `${MR_PATH}/notes`, '-f', 'body=hi'])
    ).toBeNull()
    expect(parseDirectApiArgs(['api', 'graphql', '-f', 'query=mutation { x }'])).toBeNull()
    expect(parseDirectApiArgs(['api', '--paginate', MR_PATH])).toBeNull()
    expect(parseDirectApiArgs(['api', 'projects/:id/merge_requests'])).toBeNull()
    expect(parseDirectApiArgs(['mr', 'list'])).toBeNull()
  })
})

it('reads through the API with glab’s token and returns what glab api -i would print', async () => {
  fetch.mockResolvedValue(
    new Response('[{"iid":7}]', { status: 200, headers: { 'X-Total': '1', 'X-Total-Pages': '1' } })
  )
  rememberLocalGitLabRepoHost('/repo', HOST)
  const result = await runDirectGitLabApi(['api', '-i', MR_PATH], { cwd: '/repo' }, readConfig)

  expect(fetch).toHaveBeenCalledWith(
    `https://${HOST}/api/v4/${MR_PATH}`,
    expect.objectContaining({
      method: 'GET',
      headers: expect.objectContaining({ Authorization: 'Bearer sample-token' })
    })
  )
  const parsed = parseGlabApiResponse(result?.stdout ?? '')
  expect(parsed.body).toBe('[{"iid":7}]')
  expect(parsed.headers).toMatchObject({ 'x-total': '1', 'x-total-pages': '1' })
})

it('posts GraphQL queries to the GraphQL endpoint', async () => {
  fetch.mockResolvedValue(new Response('{"data":{"project":null}}', { status: 200 }))
  const result = await runDirectGitLabApi(
    [
      'api',
      '--hostname',
      HOST,
      'graphql',
      '-f',
      'query={ project(fullPath: "acme/web-app") { id } }'
    ],
    {},
    readConfig
  )
  expect(fetch.mock.lastCall?.[0]).toBe(`https://${HOST}/api/graphql`)
  expect(JSON.parse(String(fetch.mock.lastCall?.[1]?.body))).toEqual({
    query: '{ project(fullPath: "acme/web-app") { id } }'
  })
  expect(result?.stdout).toBe('{"data":{"project":null}}')
})

it('hands every unclear case back to glab', async () => {
  // No known host: a local repository with two GitLab hosts, or none recorded.
  rememberLocalGitLabRepoHost('/two-hosts', HOST)
  rememberLocalGitLabRepoHost('/two-hosts', 'gitlab.other.example')
  expect(await runDirectGitLabApi(['api', MR_PATH], { cwd: '/two-hosts' }, readConfig)).toBeNull()
  expect(await runDirectGitLabApi(['api', MR_PATH], { cwd: '/unknown' }, readConfig)).toBeNull()
  // WSL calls run glab inside the distro, with its own sign-in.
  expect(
    await runDirectGitLabApi(
      ['api', '--hostname', HOST, MR_PATH],
      { wslDistro: 'Ubuntu' },
      readConfig
    )
  ).toBeNull()
  expect(fetch).not.toHaveBeenCalled()

  // Error replies and GraphQL errors.
  fetch.mockResolvedValueOnce(new Response('{"message":"404 Not found"}', { status: 404 }))
  expect(await runDirectGitLabApi(['api', '--hostname', HOST, MR_PATH], {}, readConfig)).toBeNull()
  fetch.mockResolvedValueOnce(new Response('{"errors":[{"message":"nope"}]}', { status: 200 }))
  expect(
    await runDirectGitLabApi(
      ['api', '--hostname', HOST, 'graphql', '-f', 'query={ x }'],
      {},
      readConfig
    )
  ).toBeNull()
})

it('rereads a refused token once, then leaves the host to glab', async () => {
  fetch.mockImplementation(
    async () => new Response('{"message":"401 Unauthorized"}', { status: 401 })
  )
  const read = () => runDirectGitLabApi(['api', '--hostname', HOST, MR_PATH], {}, readConfig)
  expect(await read()).toBeNull()
  expect(await read()).toBeNull()
  expect(await read()).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(readConfig.mock.calls.filter(([args]) => args[2] === 'token')).toHaveLength(2)
})

it('leaves a host glab must reach (certificate, proxy) to glab after one network failure', async () => {
  fetch.mockRejectedValue(new TypeError('fetch failed'))
  const read = () => runDirectGitLabApi(['api', '--hostname', HOST, MR_PATH], {}, readConfig)
  expect(await read()).toBeNull()
  expect(await read()).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('never reads directly without a token glab can show', async () => {
  const noToken = vi.fn(async () => '')
  expect(await runDirectGitLabApi(['api', '--hostname', HOST, MR_PATH], {}, noToken)).toBeNull()
  expect(fetch).not.toHaveBeenCalled()
})

it('returns raw bytes for latin1 reads, within maxBuffer', async () => {
  const image = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x80, 0xff])
  fetch.mockImplementation(async () => new Response(image, { status: 200 }))
  rememberLocalGitLabRepoHost('/repo', HOST)
  const uploadPath = 'projects/acme%2Fweb-app/uploads/0123456789abcdef0123456789abcdef/a.png'

  const result = await runDirectGitLabApi(
    ['api', uploadPath],
    { cwd: '/repo', encoding: 'latin1' },
    readConfig
  )

  expect(Buffer.from(result?.stdout ?? '', 'latin1').equals(image)).toBe(true)
  expect(fetch.mock.calls[0]?.[1]?.headers).toMatchObject({ Accept: '*/*' })
  expect(
    await runDirectGitLabApi(
      ['api', uploadPath],
      { cwd: '/repo', encoding: 'latin1', maxBuffer: 3 },
      readConfig
    )
  ).toBeNull()
  expect(
    await runDirectGitLabApi(
      ['api', 'graphql', '-f', 'query={ currentUser { id } }'],
      { cwd: '/repo', encoding: 'latin1' },
      readConfig
    )
  ).toBeNull()
})
