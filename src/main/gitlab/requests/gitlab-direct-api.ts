import { getMainHttpClient } from '../../network/http-client'
import { startGitLabCallTiming } from './gitlab-call-timing-log'
import {
  disableDirectGitLabApi,
  forgetRejectedGitLabToken,
  gitLabHostAccess,
  localGitLabRepoHost,
  type GlabConfigReader
} from './gitlab-direct-api-hosts'
import {
  formatGlabApiOutput,
  graphqlReplyHasErrors,
  parseDirectApiArgs
} from './gitlab-direct-api-request'

// Fork: launching glab costs about half a second per call on Windows, several times the API round trip itself.
// Reads go straight to the GitLab API with glab's own token instead. Every reply that is not a clean success
// returns null, so the caller runs glab as before and gets glab's exact output, errors and retries.

export type DirectApiOptions = {
  cwd?: string
  wslDistro?: string
  env?: NodeJS.ProcessEnv
  signal?: AbortSignal
  timeout?: number
  encoding?: string
  maxBuffer?: number
}

const DEFAULT_TIMEOUT_MS = 30_000

// Off under tests unless a test turns it on, so suites that stub glab never reach a real network.
let enabled = !process.env.VITEST

/** @internal - tests only */
export function _setDirectGitLabApiEnabled(value: boolean): void {
  enabled = value
}

function hostFor(hostname: string | null, options: DirectApiOptions): string | null {
  if (hostname) {
    return hostname
  }
  // Orca passes GITLAB_HOST to pin glab to a host; with neither, glab follows the repository's remote.
  return options.env?.GITLAB_HOST ?? (options.cwd ? localGitLabRepoHost(options.cwd) : null)
}

export async function runDirectGitLabApi(
  args: readonly string[],
  options: DirectApiOptions,
  readConfig: GlabConfigReader
): Promise<{ stdout: string; stderr: string } | null> {
  if (
    !enabled ||
    process.env.ORCA_GITLAB_DIRECT_API === '0' ||
    options.wslDistro ||
    (options.encoding !== undefined && !/^(?:utf-?8|latin1)$/i.test(options.encoding))
  ) {
    return null
  }
  const request = parseDirectApiArgs(args)
  // latin1 asks for raw bytes (an attachment), which only a REST read returns.
  const bytes = options.encoding === 'latin1'
  const host =
    request && !(bytes && request.kind !== 'rest') ? hostFor(request.hostname, options) : null
  if (!request || !host) {
    return null
  }
  const access = await gitLabHostAccess(host, readConfig)
  if (!access) {
    return null
  }
  const finishTiming = startGitLabCallTiming('direct', args)
  const deadline = AbortSignal.timeout(options.timeout ?? DEFAULT_TIMEOUT_MS)
  try {
    const response = await getMainHttpClient().fetch(
      request.kind === 'rest' ? `${access.restBase}${request.path}` : access.graphqlUrl,
      {
        method: request.kind === 'rest' ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer ${access.token}`,
          Accept: bytes ? '*/*' : 'application/json',
          ...(request.kind === 'graphql' ? { 'Content-Type': 'application/json' } : {})
        },
        ...(request.kind === 'graphql' ? { body: JSON.stringify({ query: request.query }) } : {}),
        signal: options.signal ? AbortSignal.any([options.signal, deadline]) : deadline
      }
    )
    const body = bytes
      ? Buffer.from(await response.arrayBuffer()).toString('latin1')
      : await response.text()
    if (response.status === 401) {
      forgetRejectedGitLabToken(host)
    }
    if (
      !response.ok ||
      (options.maxBuffer !== undefined && body.length > options.maxBuffer) ||
      (request.kind === 'graphql' && graphqlReplyHasErrors(body))
    ) {
      finishTiming(false)
      return null
    }
    finishTiming(true)
    return {
      stdout: formatGlabApiOutput(request, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers.entries(),
        body
      }),
      stderr: ''
    }
  } catch (error) {
    finishTiming(false)
    if (options.signal?.aborted) {
      throw error
    }
    disableDirectGitLabApi(host)
    return null
  }
}
