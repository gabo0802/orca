/** A file attached to GitLab Markdown, as its relative link names it. */
export type GitLabUploadRef = {
  secret: string
  filename: string
  /** Set when the link names its project by id (`/-/project/<id>/uploads/...`). */
  projectId?: number
}

// GitLab writes attachments as `/uploads/<secret>/<file>`, relative to the project page;
// newer servers write `/-/project/<id>/uploads/<secret>/<file>`, relative to the instance.
const UPLOAD_PATH = /^\/(?:-\/project\/(\d+)\/)?uploads\/([0-9a-f]{32})\/([^/?#\s]+)$/i

export function parseGitLabUploadPath(path: string): GitLabUploadRef | null {
  const match = UPLOAD_PATH.exec(path)
  if (!match) {
    return null
  }
  let filename: string
  try {
    filename = decodeURIComponent(match[3])
  } catch {
    return null
  }
  return {
    secret: match[2].toLowerCase(),
    filename,
    ...(match[1] ? { projectId: Number(match[1]) } : {})
  }
}

/** The project page an MR or issue page belongs to: `https://host/group/project`. */
export function gitLabProjectWebUrl(itemUrl: string | null | undefined): string | null {
  if (!itemUrl) {
    return null
  }
  const marker = itemUrl.indexOf('/-/')
  if (marker <= 0) {
    return null
  }
  try {
    const url = new URL(itemUrl.slice(0, marker))
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.href.replace(/\/$/, '')
      : null
  } catch {
    return null
  }
}

/** Where a relative upload link points on the web, or null when it is not an upload link. */
export function absoluteGitLabUploadUrl(projectWebUrl: string, path: string): string | null {
  const upload = parseGitLabUploadPath(path)
  if (!upload) {
    return null
  }
  return upload.projectId === undefined
    ? `${projectWebUrl}${path}`
    : `${new URL(projectWebUrl).origin}${path}`
}
