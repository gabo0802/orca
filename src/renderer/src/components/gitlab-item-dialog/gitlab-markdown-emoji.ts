import type { Root } from 'mdast'
import { visitParents } from 'unist-util-visit-parents'
import type { CommentMarkdownExtension } from '@/components/comment-markdown/CommentMarkdown'
import { emojiForShortcode } from '@/lib/workspace/display/workspace-emoji-shortcodes'

// GitLab uses gemoji names; the vendored emojibase set covers the common ones (`:white_check_mark:`, `:tada:`).
export function replaceGitLabEmojiShortcodes(text: string): string {
  if (!text.includes(':')) {
    return text
  }
  const shortcode = /:([a-z0-9_+-]+):/g
  let result = ''
  let copied = 0
  for (let match = shortcode.exec(text); match; match = shortcode.exec(text)) {
    const emoji = emojiForShortcode(match[1])
    if (emoji) {
      result += text.slice(copied, match.index) + emoji
      copied = shortcode.lastIndex
    } else {
      // An unknown name's closing colon may open the next shortcode, as in `10:30:tada:`.
      shortcode.lastIndex -= 1
    }
  }
  return result + text.slice(copied)
}

// Only `text` nodes: inline code and code blocks keep shortcodes as typed.
export function remarkGitLabEmojiShortcodes(): (tree: Root) => void {
  return (tree) => {
    visitParents(tree, 'text', (node) => {
      node.value = replaceGitLabEmojiShortcodes(node.value)
    })
  }
}

export const gitLabMarkdownExtension: CommentMarkdownExtension = {
  remarkPlugins: [remarkGitLabEmojiShortcodes],
  // Rewrites inline text only, so block splitting keeps GFM's grammar.
  extraFlowSyntaxMarkers: [],
  sanitizeAttributes: {},
  components: {}
}
