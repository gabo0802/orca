import React from 'react'
import CommentMarkdown, {
  type CommentMarkdownExtension
} from '@/components/comment-markdown/CommentMarkdown'
import { remarkGitLabMarkdown } from './remark-gitlab-markdown'
import { useGitLabUploadImages, type GitLabMarkdownSource } from './gitlab-upload-images'

/** The item whose Markdown is shown; without it attachments keep their relative links. */
export const GitLabMarkdownSourceContext = React.createContext<GitLabMarkdownSource | null>(null)

const extensions = new Map<string | null, CommentMarkdownExtension>()

// One stable extension per project page: a new object would remount every rendered block.
function gitLabMarkdownExtension(projectWebUrl: string | null): CommentMarkdownExtension {
  let extension = extensions.get(projectWebUrl)
  if (!extension) {
    extension = {
      remarkPlugins: [remarkGitLabMarkdown(projectWebUrl)],
      // The plugin only rewrites inline nodes, so block splitting keeps GFM's grammar.
      extraFlowSyntaxMarkers: [],
      sanitizeAttributes: {},
      components: {}
    }
    extensions.set(projectWebUrl, extension)
  }
  return extension
}

/** GitLab Markdown: attachments load through glab's token, `:emoji:` and image sizes render. */
export function GitLabMarkdown({
  content,
  className
}: {
  content: string
  className?: string
}): React.JSX.Element {
  const source = React.useContext(GitLabMarkdownSourceContext)
  const bodyImageUrls = useGitLabUploadImages(content, source)
  return (
    <CommentMarkdown
      content={content}
      variant="document"
      bodyImageUrls={bodyImageUrls}
      extension={gitLabMarkdownExtension(source?.projectWebUrl ?? null)}
      className={className}
    />
  )
}
