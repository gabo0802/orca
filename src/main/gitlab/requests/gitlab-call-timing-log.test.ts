import { describe, expect, it } from 'vitest'
import { describeGlabCall, formatTimingLine } from './gitlab-call-timing-log'

describe('describeGlabCall', () => {
  it('masks the project, ids and query values of an API read', () => {
    expect(
      describeGlabCall([
        'api',
        '-i',
        '--hostname',
        'gitlab.example.com',
        'projects/acme%2Fweb-app/merge_requests?page=1&per_page=20&search=checkout&author_id=42'
      ])
    ).toBe('GET projects/:project/merge_requests?page&per_page&search&author_id')
    expect(describeGlabCall(['api', 'projects/acme%2Fweb-app/merge_requests/7/discussions'])).toBe(
      'GET projects/:project/merge_requests/:id/discussions'
    )
    expect(
      describeGlabCall(['api', 'projects/acme%2Fweb-app/repository/files/src%2Fpay.ts/raw?ref=abc'])
    ).toBe('GET projects/:project/repository/files/:file/raw?ref')
  })

  it('keeps a write method and drops GraphQL queries and field values', () => {
    expect(
      describeGlabCall([
        'api',
        '-X',
        'POST',
        'projects/acme%2Fweb-app/merge_requests/7/notes',
        '-f',
        'body=Looks good'
      ])
    ).toBe('POST projects/:project/merge_requests/:id/notes')
    expect(
      describeGlabCall([
        'api',
        'graphql',
        '-f',
        'query={ project(fullPath: "acme/web-app") { id } }'
      ])
    ).toBe('POST graphql')
  })

  it('names CLI commands by their command words only', () => {
    expect(describeGlabCall(['mr', 'list', '--search', 'checkout'])).toBe('glab mr list')
    expect(describeGlabCall(['config', 'get', 'token', '--host', 'gitlab.example.com'])).toBe(
      'glab config get'
    )
  })
})

it('formats one aligned line per call', () => {
  expect(
    formatTimingLine({
      at: new Date('2026-12-08T10:00:00.000Z'),
      mode: 'glab',
      ms: 612.4,
      ok: true,
      inFlight: 3,
      call: 'GET projects/:project/merge_requests/:id'
    })
  ).toBe(
    '2026-12-08T10:00:00.000Z  glab      612ms  ok    inflight=3   GET projects/:project/merge_requests/:id'
  )
})
