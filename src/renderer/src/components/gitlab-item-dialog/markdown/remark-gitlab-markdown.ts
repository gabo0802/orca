import type { Nodes, Parent, Root } from 'mdast'
import emojiShortcodes from '../../../../../shared/text/emojibase-en-shortcodes.json'
import { visitParents } from 'unist-util-visit-parents'
import { absoluteGitLabUploadUrl } from '../../../../../shared/gitlab/gitlab-markdown-uploads'

// GitLab uses gemoji names; the vendored emojibase set covers the common ones (`:white_check_mark:`, `:tada:`).
let emojiByShortcode: ReadonlyMap<string, string> | null = null

function emojiFor(shortcode: string): string | undefined {
  emojiByShortcode ??= new Map(
    Object.entries(emojiShortcodes).flatMap(([hexcode, names]) => {
      const emoji = hexcode
        .split('-')
        .map((codepoint) => String.fromCodePoint(Number.parseInt(codepoint, 16)))
        .join('')
      return (typeof names === 'string' ? [names] : names).map((name) => [name, emoji] as const)
    })
  )
  return emojiByShortcode.get(shortcode)
}

const SHORTCODE = /:([a-z0-9_+-]+):/g

export function replaceGitLabEmojiShortcodes(text: string): string {
  return text.includes(':')
    ? text.replace(SHORTCODE, (whole, name: string) => emojiFor(name) ?? whole)
    : text
}

// GitLab's image size suffix, `![a](b){width=625 height=71}`; other renderers print it.
const IMAGE_ATTRIBUTES = /^\{\s*(?:[a-z-]+=(?:"[^"\n]*"|[^\s"}]+)\s*)+\}/i

function stripImageAttributes(parent: Parent): void {
  parent.children.forEach((child, index) => {
    const next = parent.children[index + 1]
    if (child.type === 'image' && next?.type === 'text') {
      next.value = next.value.replace(IMAGE_ATTRIBUTES, '')
    }
  })
}

/** GitLab Markdown that plain GFM leaves behind: project-relative attachment links, image size
 *  suffixes and `:shortcode:` emoji. Code stays as written. */
export function remarkGitLabMarkdown(projectWebUrl: string | null): () => (tree: Root) => void {
  return () => (tree) => {
    // Parents come before their children, so a suffix is gone before its text is read for emoji.
    visitParents(tree, (node: Nodes) => {
      if ('children' in node) {
        stripImageAttributes(node)
      }
      if (node.type === 'text') {
        node.value = replaceGitLabEmojiShortcodes(node.value)
      } else if (
        projectWebUrl &&
        (node.type === 'image' || node.type === 'link' || node.type === 'definition')
      ) {
        node.url = absoluteGitLabUploadUrl(projectWebUrl, node.url) ?? node.url
      }
    })
  }
}
