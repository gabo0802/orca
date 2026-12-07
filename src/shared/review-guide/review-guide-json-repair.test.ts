import { describe, expect, it } from 'vitest'
import { joinWrappedJsonStrings } from './review-guide-json-repair'
import { extractReviewGuideJson } from './review-guide-normalize'

const GUIDE = {
  overview: 'Adds retry handling to the checkout flow and covers it with tests.',
  stops: [
    {
      title: 'Retry policy for payment calls',
      summary: "Wraps the gateway client so transient failures retry with backoff; it's capped.",
      kind: 'core',
      risk: 'high',
      files: [
        {
          path: 'packages/web-app/src/features/checkout/payments/PaymentRetryPolicy.tsx',
          note: 'The policy and its "max attempts" setting.'
        }
      ],
      lookFor: ['Backoff never exceeds the request timeout.'],
      questions: []
    }
  ]
}

/** Breaks every line at `width` columns, at a space when one fits and mid-token otherwise. */
function hardWrap(text: string, width: number): string {
  const lines: string[] = []
  let rest = text
  while (rest.length > width) {
    const space = rest.lastIndexOf(' ', width)
    const cut = space > 0 ? space : width
    lines.push(rest.slice(0, cut))
    rest = rest.slice(space > 0 ? cut + 1 : cut)
  }
  lines.push(rest)
  return lines.join('\n')
}

describe('wrapped review guide replies', () => {
  it('rejoins prose with spaces and paths and keys without them', () => {
    for (const width of [40, 64, 80, 100, 120]) {
      const wrapped = hardWrap(JSON.stringify(GUIDE), width)
      expect(() => JSON.parse(wrapped)).toThrow()
      expect(extractReviewGuideJson(wrapped)).toEqual(GUIDE)
    }
  })

  it('leaves replies without line breaks untouched', () => {
    const raw = JSON.stringify(GUIDE)
    expect(joinWrappedJsonStrings(raw)).toBe(raw)
  })

  it('keeps line breaks between tokens and escaped quotes intact', () => {
    const raw = '{\n  "overview": "say \\"hi\\"\n  there",\n  "stops": []\n}'
    expect(JSON.parse(joinWrappedJsonStrings(raw))).toEqual({
      overview: 'say "hi" there',
      stops: []
    })
  })
})
