import { useEffect, useState } from 'react'
import { BoundedMap } from '../../../../../shared/collections/bounded-map'
import type { GitLabProjectRef } from '../../../../../shared/gitlab/gitlab-types'
import {
  absoluteGitLabUploadUrl,
  parseGitLabUploadPath
} from '../../../../../shared/gitlab/gitlab-markdown-uploads'
import { gitLabApiFor } from '@/runtime/repository-gitlab/gitlab-owner-api'
import type { GitLabDialogRepoSelector } from '../gitlab-item-dialog-types'

/** Where GitLab Markdown came from, so its attachments resolve against the right project. */
export type GitLabMarkdownSource = {
  repoSelector: GitLabDialogRepoSelector
  projectRef?: GitLabProjectRef
  projectWebUrl: string | null
}

// Markdown images and HTML <img> tags whose source is a project-relative attachment.
const UPLOAD_IMAGE =
  /(?:!\[[^\]\n]*\]\(\s*<?|<img\b[^>]*\bsrc=["'])(\/(?:-\/project\/\d+\/)?uploads\/[0-9a-f]{32}\/[^\s)"'>]+)/gi

export function gitLabUploadImagePaths(markdown: string): string[] {
  const paths = new Set<string>()
  for (const match of markdown.matchAll(UPLOAD_IMAGE)) {
    if (parseGitLabUploadPath(match[1])) {
      paths.add(match[1])
    }
  }
  return [...paths]
}

// Reopening an item or re-rendering a comment reuses the image instead of refetching it.
const images = new BoundedMap<string, Promise<string | null>>({ maxEntries: 40 })

function loadUploadImage(source: GitLabMarkdownSource, path: string): Promise<string | null> {
  const { repoSelector, projectRef } = source
  const key = [
    repoSelector.repoOwnerExecutionHostId ?? '',
    repoSelector.repoPath,
    source.projectWebUrl ?? '',
    path
  ].join('\0')
  const cached = images.get(key)
  if (cached) {
    return cached
  }
  const request = gitLabApiFor(repoSelector)
    .uploadImage({ ...repoSelector, path, ...(projectRef ? { projectRef } : {}) })
    .catch(() => null)
  images.set(key, request)
  // A failed read may succeed later (signed in, server upgraded), so only images are kept.
  void request.then((image) => {
    if (!image && images.get(key) === request) {
      images.delete(key)
    }
  })
  return request
}

/** Attachment images in `markdown`, keyed by the absolute URL the renderer shows them under. */
export function useGitLabUploadImages(
  markdown: string,
  source: GitLabMarkdownSource | null
): Readonly<Record<string, string>> | undefined {
  const [loaded, setLoaded] = useState<{
    markdown: string
    source: GitLabMarkdownSource | null
    urls: Readonly<Record<string, string>>
  } | null>(null)
  useEffect(() => {
    const projectWebUrl = source?.projectWebUrl
    if (!source || !projectWebUrl) {
      return
    }
    const paths = gitLabUploadImagePaths(markdown)
    if (paths.length === 0) {
      return
    }
    let stale = false
    void Promise.all(
      paths.map(async (path) => {
        const image = await loadUploadImage(source, path)
        const url = absoluteGitLabUploadUrl(projectWebUrl, path)
        return image && url ? ([url, image] as const) : null
      })
    ).then((entries) => {
      if (!stale) {
        const urls = Object.fromEntries(entries.filter((entry) => entry !== null))
        setLoaded({ markdown, source, urls })
      }
    })
    return () => {
      stale = true
    }
  }, [markdown, source])
  return loaded && loaded.markdown === markdown && loaded.source === source
    ? loaded.urls
    : undefined
}
