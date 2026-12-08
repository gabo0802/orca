// Fork: what a direct GitLab API read needs to know about a host, taken from glab's own sign-in.

/** Runs `glab <args>` and returns its trimmed stdout ('' when glab fails). */
export type GlabConfigReader = (args: string[]) => Promise<string>

export type GitLabHostAccess = { restBase: string; graphqlUrl: string; token: string }

// Local glab calls name no host: glab takes it from the repository's remote. Project resolution records the GitLab
// hosts it finds per local repository, and a direct read uses one only when the repository has exactly one.
const hostsByRepoPath = new Map<string, Set<string>>()

export function rememberLocalGitLabRepoHost(repoPath: string, host: string): void {
  const hosts = hostsByRepoPath.get(repoPath) ?? new Set<string>()
  hosts.add(host)
  hostsByRepoPath.set(repoPath, hosts)
}

export function localGitLabRepoHost(repoPath: string): string | null {
  const hosts = hostsByRepoPath.get(repoPath)
  return hosts?.size === 1 ? [...hosts][0] : null
}

const accessByHost = new Map<string, Promise<GitLabHostAccess | null>>()
const rejectedTokenCount = new Map<string, number>()
const disabledHosts = new Set<string>()

async function readHostAccess(
  host: string,
  readConfig: GlabConfigReader
): Promise<GitLabHostAccess | null> {
  const get = (key: string): Promise<string> =>
    readConfig(['config', 'get', key, '--host', host]).catch(() => '')
  const [token, apiHost, apiProtocol, skipTlsVerify] = await Promise.all([
    get('token'),
    get('api_host'),
    get('api_protocol'),
    get('skip_tls_verify')
  ])
  // No readable token (a keyring sign-in, or none) or an unverified certificate: only glab can make these calls.
  if (!token || skipTlsVerify === 'true') {
    return null
  }
  const origin = `${apiProtocol === 'http' ? 'http' : 'https'}://${apiHost || host}`
  return { restBase: `${origin}/api/v4/`, graphqlUrl: `${origin}/api/graphql`, token }
}

export function gitLabHostAccess(
  host: string,
  readConfig: GlabConfigReader
): Promise<GitLabHostAccess | null> {
  if (disabledHosts.has(host)) {
    return Promise.resolve(null)
  }
  let access = accessByHost.get(host)
  if (!access) {
    access = readHostAccess(host, readConfig)
    accessByHost.set(host, access)
  }
  return access
}

/** GitLab refused the token: glab may refresh it on its next call, so read it again once, then stop trying. */
export function forgetRejectedGitLabToken(host: string): void {
  accessByHost.delete(host)
  const count = (rejectedTokenCount.get(host) ?? 0) + 1
  rejectedTokenCount.set(host, count)
  if (count >= 2) {
    disabledHosts.add(host)
  }
}

/** The host could not be reached directly (certificate, proxy or network): glab knows how, so leave it to glab. */
export function disableDirectGitLabApi(host: string): void {
  disabledHosts.add(host)
}

/** @internal - tests only */
export function _resetGitLabDirectHosts(): void {
  hostsByRepoPath.clear()
  accessByHost.clear()
  rejectedTokenCount.clear()
  disabledHosts.clear()
}
