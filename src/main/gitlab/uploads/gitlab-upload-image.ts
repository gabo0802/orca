import type { IssueSourcePreference } from '../../../shared/repository/repo-types'
import { parseGitLabUploadPath } from '../../../shared/gitlab/gitlab-markdown-uploads'
import { glabExecFileAsync } from '../../git/command-runner/hosted-cli/glab-exec-file'
import { resolveIssueSource } from '../issues/gitlab-issue-source-resolution'
import { getGlabKnownHosts, type LocalGitExecOptions } from '../projects/gitlab-known-host-probe'
import { glabHostnameArgs, glabRepoExecOptions } from '../projects/gitlab-project-ref-resolution'
import { encodedProject } from '../projects/project-path-encoding'
import type { ProjectRef } from '../projects/project-ref-parser'
import { acquire, release } from '../requests/glab-request-admission'

const MAX_UPLOAD_IMAGE_BYTES = 10 * 1024 * 1024

/** Image types an <img> shows, told by their first bytes rather than the file name; anything else
 *  (SVG included) is never turned into a data URL. */
export function sniffImageMimeType(bytes: Buffer): string | null {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
    return 'image/png'
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg'
  }
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('latin1'))) {
    return 'image/gif'
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('latin1') === 'RIFF' &&
    bytes.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'image/webp'
  }
  return null
}

/** A Markdown attachment image as a data URL, or null when it cannot be read.
 *  Upload links need a signed-in browser session; the API accepts glab's token (GitLab 17.4+). */
export async function fetchGitLabUploadImage(
  repoPath: string,
  uploadPath: string,
  preference?: IssueSourcePreference,
  connectionId?: string | null,
  projectRefOverride?: ProjectRef | null,
  localGitOptions: LocalGitExecOptions = {}
): Promise<string | null> {
  const upload = parseGitLabUploadPath(uploadPath)
  if (!upload) {
    return null
  }
  const projectRef =
    projectRefOverride ??
    (
      await resolveIssueSource(
        repoPath,
        preference,
        await getGlabKnownHosts(connectionId, localGitOptions),
        connectionId,
        localGitOptions
      )
    ).source
  if (!projectRef) {
    return null
  }
  const project = upload.projectId ?? encodedProject(projectRef.path)
  await acquire()
  try {
    const { stdout } = await glabExecFileAsync(
      [
        'api',
        ...glabHostnameArgs(projectRef, connectionId),
        `projects/${project}/uploads/${upload.secret}/${encodeURIComponent(upload.filename)}`
      ],
      {
        ...glabRepoExecOptions(repoPath, connectionId, localGitOptions),
        // latin1 maps every byte to one character, so the image survives the string capture.
        encoding: 'latin1',
        maxBuffer: MAX_UPLOAD_IMAGE_BYTES + 1
      }
    )
    const bytes = Buffer.from(stdout, 'latin1')
    const mimeType = sniffImageMimeType(bytes)
    return mimeType ? `data:${mimeType};base64,${bytes.toString('base64')}` : null
  } catch {
    return null
  } finally {
    release()
  }
}
