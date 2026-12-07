import { useState } from 'react'
import { ChevronRight, FileCode2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import type { GitLabMRFile } from '../../../../../shared/gitlab/gitlab-types'
import type { ReviewGuideFileRef } from '../../../../../shared/review-guide/review-guide-types'

// Excerpts are a preview; the Files tab holds the full, commentable diff.
const EXCERPT_LINE_LIMIT = 80

function excerptRows(diff: string | undefined): { rows: string[]; truncated: boolean } {
  const rows = (diff ?? '')
    .split('\n')
    .filter((row, index, all) => row !== '' || index < all.length - 1)
  return {
    rows: rows.slice(0, EXCERPT_LINE_LIMIT),
    truncated: rows.length > EXCERPT_LINE_LIMIT
  }
}

function rowClass(row: string): string {
  if (row.startsWith('@@')) {
    return 'bg-muted/60 text-muted-foreground'
  }
  if (row.startsWith('+')) {
    return 'bg-(--diff-added)/10 text-foreground'
  }
  if (row.startsWith('-')) {
    return 'bg-(--diff-removed)/10 text-foreground'
  }
  return 'text-muted-foreground'
}

type Props = {
  fileRef: ReviewGuideFileRef
  file: GitLabMRFile | undefined
  onOpenFiles: () => void
}

export function GitLabReviewGuideExcerpt({ fileRef, file, onOpenFiles }: Props) {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const { rows, truncated } = excerptRows(file?.diff)
  const hasPatch = rows.length > 0 && !file?.isBinary
  return (
    <div className="overflow-hidden rounded-md border border-border/60">
      <div className="flex items-center gap-2 px-2.5 py-1.5">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left disabled:cursor-default"
          onClick={() => setOpen((value) => !value)}
          disabled={!hasPatch}
          aria-expanded={hasPatch ? open : undefined}
        >
          <ChevronRight
            className={cn(
              'size-3.5 shrink-0 text-muted-foreground transition-transform',
              open && 'rotate-90',
              !hasPatch && 'invisible'
            )}
          />
          <span className="min-w-0 truncate font-mono text-xs text-foreground">{fileRef.path}</span>
        </button>
        {file ? (
          <span className="shrink-0 font-mono text-2xs text-muted-foreground">
            +{file.additions} −{file.deletions}
          </span>
        ) : null}
        <Button
          variant="ghost"
          size="icon-sm"
          className="size-6 shrink-0"
          aria-label={t('auto.components.GitLabItemDialog.guideOpenInFiles', 'Open in Files tab')}
          onClick={onOpenFiles}
        >
          <FileCode2 className="size-3.5" />
        </Button>
      </div>
      {fileRef.note ? (
        <p className="px-2.5 pb-1.5 pl-7 text-xs text-muted-foreground">{fileRef.note}</p>
      ) : null}
      {open && hasPatch ? (
        <pre className="max-h-80 overflow-auto border-t border-border/60 py-1 font-mono text-2xs leading-relaxed scrollbar-sleek">
          {rows.map((row, index) => (
            <div key={index} className={cn('whitespace-pre px-2.5', rowClass(row))}>
              {row || ' '}
            </div>
          ))}
          {truncated ? (
            <div className="px-2.5 pt-1 text-muted-foreground">
              {t(
                'auto.components.GitLabItemDialog.guideExcerptTruncated',
                'Excerpt shortened. Open the Files tab for the full diff.'
              )}
            </div>
          ) : null}
        </pre>
      ) : null}
    </div>
  )
}
