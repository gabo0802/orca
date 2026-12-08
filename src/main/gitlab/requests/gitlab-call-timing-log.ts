import { appendFile, mkdir, rename, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { getLogsDirectory } from '../../observability/logs-directory'

// Fork: one line per GitLab call in <logs>/gitlab-timing.log, so slow loads can be traced to process startup or
// to the server. Lines carry no host, project, user or search text, so the file can be shared as is.

export type GitLabCallMode = 'glab' | 'direct'

const LOG_NAME = 'gitlab-timing.log'
const MAX_LOG_BYTES = 1_000_000

/** A call's shape with every identifying part replaced: method, then the API path with ids and names masked. */
export function describeGlabCall(args: readonly string[]): string {
  if (args[0] !== 'api') {
    // CLI commands (mr list, auth status, config get): the command words only, never their values.
    return `glab ${args
      .slice(0, 2)
      .filter((word) => /^[a-z-]+$/.test(word))
      .join(' ')}`
  }
  let method = 'GET'
  let target = ''
  for (let index = 1; index < args.length; index++) {
    const arg = args[index]
    if (arg === '-X' || arg === '--method') {
      method = (args[index + 1] ?? method).toUpperCase()
      index++
    } else if (arg === '--hostname' || arg === '-f' || arg === '-F' || arg === '-H') {
      index++
    } else if (!arg.startsWith('-') && !target) {
      target = arg
    }
  }
  if (target === 'graphql') {
    return 'POST graphql'
  }
  const [path, query] = target.split('?')
  const maskedPath = path
    .replace(/^projects\/[^/]+/, 'projects/:project')
    .replace(/^groups\/[^/]+/, 'groups/:group')
    .replace(/\/repository\/files\/[^/]+/, '/repository/files/:file')
    .replace(/\/\d+(?=\/|$)/g, '/:id')
  // Query keys show which filter ran; their values (search text, user ids) stay out.
  const keys = query ? query.split('&').map((pair) => pair.split('=')[0]) : []
  return `${method} ${maskedPath}${keys.length > 0 ? `?${keys.join('&')}` : ''}`
}

export function formatTimingLine(entry: {
  at: Date
  mode: GitLabCallMode
  ms: number
  ok: boolean
  inFlight: number
  call: string
}): string {
  return [
    entry.at.toISOString(),
    entry.mode.padEnd(6),
    `${Math.round(entry.ms)}ms`.padStart(7),
    entry.ok ? 'ok  ' : 'fail',
    `inflight=${entry.inFlight}`.padEnd(11),
    entry.call
  ].join('  ')
}

let inFlight = 0
let pending: string[] = []
let flushing: Promise<void> | null = null

async function logPath(): Promise<string | null> {
  try {
    const directory = getLogsDirectory()
    await mkdir(directory, { recursive: true })
    return join(directory, LOG_NAME)
  } catch {
    return null
  }
}

async function flush(): Promise<void> {
  const path = await logPath()
  while (pending.length > 0) {
    const lines = pending
    pending = []
    if (!path) {
      continue
    }
    try {
      const size = await stat(path).then(
        (info) => info.size,
        () => 0
      )
      if (size > MAX_LOG_BYTES) {
        await rename(path, `${path}.1`)
      }
      await appendFile(path, `${lines.join('\n')}\n`)
    } catch {
      // Timing is diagnostics only; a failed write never touches the call it measured.
    }
  }
  flushing = null
}

/** Starts timing one GitLab call; the returned function records its end. */
export function startGitLabCallTiming(
  mode: GitLabCallMode,
  args: readonly string[]
): (ok: boolean) => void {
  if (process.env.VITEST) {
    return () => {}
  }
  const startedAt = performance.now()
  inFlight++
  const concurrent = inFlight
  return (ok) => {
    inFlight--
    pending.push(
      formatTimingLine({
        at: new Date(),
        mode,
        ms: performance.now() - startedAt,
        ok,
        inFlight: concurrent,
        call: describeGlabCall(args)
      })
    )
    flushing ??= flush()
  }
}
