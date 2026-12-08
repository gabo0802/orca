// Fork: which `glab api` calls can skip launching glab. Only reads qualify: a plain GET of a REST path, or a GraphQL
// query. Anything else (writes, mutations, extra flags, glab path placeholders) keeps going through glab.

export type DirectApiRequest =
  | { kind: 'rest'; hostname: string | null; path: string; includeHeaders: boolean }
  | { kind: 'graphql'; hostname: string | null; query: string; includeHeaders: boolean }

// glab fills :id, :fullpath, :branch and the like from the current repository; only glab knows those.
const PLACEHOLDER = /(^|\/):[a-z]/i
const GRAPHQL_QUERY = /^\s*(query\b|\{)/

export function parseDirectApiArgs(args: readonly string[]): DirectApiRequest | null {
  if (args[0] !== 'api') {
    return null
  }
  let hostname: string | null = null
  let includeHeaders = false
  let target: string | null = null
  let query: string | null = null
  for (let index = 1; index < args.length; index++) {
    const arg = args[index]
    if (arg === '-i' || arg === '--include') {
      includeHeaders = true
    } else if (arg === '--hostname') {
      hostname = args[index + 1] ?? null
      index++
      if (!hostname) {
        return null
      }
    } else if ((arg === '-f' || arg === '--raw-field') && query === null) {
      const field = args[index + 1] ?? ''
      index++
      if (!field.startsWith('query=')) {
        return null
      }
      query = field.slice('query='.length)
    } else if (arg.startsWith('-') || target !== null) {
      return null
    } else {
      target = arg
    }
  }
  if (target === 'graphql') {
    // Mutations stay on glab: a retry after an unclear failure must never apply a write twice.
    return query !== null && GRAPHQL_QUERY.test(query)
      ? { kind: 'graphql', hostname, query, includeHeaders }
      : null
  }
  if (target === null || query !== null) {
    return null
  }
  const path = target.replace(/^\/+/, '')
  if (!path || PLACEHOLDER.test(path.split('?')[0])) {
    return null
  }
  return { kind: 'rest', hostname, path, includeHeaders }
}

/** The `glab api` stdout for a reply: the body, preceded by the status line and headers under -i. */
export function formatGlabApiOutput(
  request: Pick<DirectApiRequest, 'includeHeaders'>,
  reply: { status: number; statusText: string; headers: Iterable<[string, string]>; body: string }
): string {
  if (!request.includeHeaders) {
    return reply.body
  }
  const lines = [`HTTP/1.1 ${reply.status} ${reply.statusText}`.trimEnd()]
  for (const [name, value] of reply.headers) {
    lines.push(`${name}: ${value}`)
  }
  return `${lines.join('\r\n')}\r\n\r\n${reply.body}`
}

/** A GraphQL reply that reports errors fails under glab, so it goes back to glab for the same outcome. */
export function graphqlReplyHasErrors(body: string): boolean {
  try {
    const parsed: unknown = JSON.parse(body)
    return (
      typeof parsed === 'object' &&
      parsed !== null &&
      'errors' in parsed &&
      Array.isArray(parsed.errors) &&
      parsed.errors.length > 0
    )
  } catch {
    return true
  }
}
