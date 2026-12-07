import { describe, expect, it } from 'vitest'
import { extractReviewGuideJson, normalizeReviewGuide } from './review-guide-normalize'
import { REVIEW_GUIDE_MAX_STOPS } from './review-guide-prompt'
import type { ReviewGuideChangedFile } from './review-guide-types'

const file = (path: string, oldPath?: string): ReviewGuideChangedFile => ({
  path,
  ...(oldPath ? { oldPath } : {}),
  status: 'modified',
  additions: 1,
  deletions: 0
})

const FILES = [
  file('src/app/server.ts'),
  file('src/app/routes.ts'),
  file('src/app/new-name.ts', 'src/app/old-name.ts'),
  file('pnpm-lock.yaml')
]
const META = { headSha: 'abc123', generatedAt: 1 }

describe('review guide normalisation', () => {
  it('reads JSON wrapped in fences or prose', () => {
    expect(extractReviewGuideJson('Here:\n```json\n{"stops": []}\n```')).toEqual({ stops: [] })
    expect(extractReviewGuideJson('no json here')).toBeUndefined()
  })

  it('skips braces in prose before the guide and repairs trailing commas', () => {
    const raw = [
      'The new type `{ readonly __brand: "BuildId" }` brands ids.',
      '{"overview": "x", "stops": [{"title": "A {b}", "files": ["src/app/server.ts",],},],}'
    ].join('\n')
    expect(extractReviewGuideJson(raw)).toMatchObject({ stops: [{ title: 'A {b}' }] })
  })

  it('matches shortened, backslashed and differently cased paths when unambiguous', () => {
    const guide = normalizeReviewGuide(
      {
        stops: [{ title: 'All', files: ['server.ts', 'src\\app\\Routes.ts', '`pnpm-lock.yaml`'] }]
      },
      FILES,
      META
    )
    expect(guide?.stops[0].files.map((ref) => ref.path)).toEqual([
      'src/app/server.ts',
      'src/app/routes.ts',
      'pnpm-lock.yaml'
    ])
  })

  it('places every changed file in exactly one stop and ends with leftovers', () => {
    const guide = normalizeReviewGuide(
      {
        overview: 'Adds a route.',
        stops: [
          {
            title: 'Routing',
            kind: 'core',
            risk: 'high',
            files: [{ path: 'src/app/routes.ts', note: 'new route' }, 'b/src/app/server.ts']
          },
          { title: 'Duplicate', files: ['src/app/routes.ts', 'unknown/file.ts'] },
          { title: 'Rename', kind: 'supporting', files: ['./src/app/old-name.ts'] }
        ]
      },
      FILES,
      META
    )
    expect(guide?.stops.map((stop) => stop.title)).toEqual([
      'Routing',
      'Rename',
      'Remaining changes'
    ])
    const paths = guide?.stops.flatMap((stop) => stop.files.map((ref) => ref.path)) ?? []
    expect([...paths].sort()).toEqual(FILES.map((entry) => entry.path).sort())
    expect(guide?.stops[0]).toMatchObject({ id: 'stop-1', risk: 'high' })
    expect(guide?.stops.at(-1)).toMatchObject({
      kind: 'mechanical',
      files: [{ path: 'pnpm-lock.yaml' }]
    })
  })

  it('moves mechanical stops last and folds overflow into the closing stop', () => {
    const many = Array.from({ length: REVIEW_GUIDE_MAX_STOPS + 2 }, (_, index) =>
      file(`src/f${index}.ts`)
    )
    const guide = normalizeReviewGuide(
      {
        stops: [
          { title: 'Lockfile', kind: 'mechanical', files: [many[0].path] },
          ...many.slice(1).map((entry) => ({ title: entry.path, files: [entry.path] }))
        ]
      },
      many,
      META
    )
    expect(guide?.stops).toHaveLength(REVIEW_GUIDE_MAX_STOPS)
    expect(guide?.stops.flatMap((stop) => stop.files)).toHaveLength(many.length)
  })

  it('rejects replies without any usable stop', () => {
    expect(normalizeReviewGuide({ stops: [{ files: ['nope.ts'] }] }, FILES, META)).toBeNull()
    expect(normalizeReviewGuide('text', FILES, META)).toBeNull()
  })
})
