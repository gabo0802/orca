import {
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CirclePlay,
  CircleSlash,
  CircleX,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  GitPullRequestDraft,
  LoaderCircle,
  type LucideIcon
} from 'lucide-react'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import type {
  GitLabMRPipelineStatus,
  GitLabWorkItem
} from '../../../../../../shared/gitlab/gitlab-types'

const SUCCESS = 'text-status-success'
const FAILURE = 'text-destructive'
const ACTIVE = 'text-callout-note'

export function MRStateIcon({ item }: { item: GitLabWorkItem }) {
  const [Icon, tone]: [LucideIcon, string] =
    item.state === 'merged'
      ? [GitMerge, 'text-callout-important']
      : item.state === 'closed' || item.state === 'locked'
        ? [GitPullRequestClosed, FAILURE]
        : item.state === 'draft'
          ? [GitPullRequestDraft, 'text-muted-foreground']
          : [GitPullRequest, SUCCESS]
  return <Icon aria-hidden className={cn('size-4 shrink-0', tone)} />
}

export function MRPipelineBadge({
  status,
  showLabel = true
}: {
  status: GitLabMRPipelineStatus | undefined
  showLabel?: boolean
}) {
  const t = useTranslate()
  const presentation: Record<GitLabMRPipelineStatus, [LucideIcon, string, string]> = {
    success: [CircleCheck, SUCCESS, t('auto.components.TaskPage.gitlabBoardPassed', 'Passed')],
    failed: [CircleX, FAILURE, t('auto.components.TaskPage.gitlabBoardFailed', 'Failed')],
    running: [LoaderCircle, ACTIVE, t('auto.components.TaskPage.gitlabBoardRunning', 'Running')],
    pending: [
      CircleDashed,
      ACTIVE,
      t('auto.components.TaskPage.gitlabBoardPipelinePending', 'Pending')
    ],
    manual: [
      CirclePlay,
      'text-muted-foreground',
      t('auto.components.TaskPage.gitlabBoardManual', 'Manual')
    ],
    canceled: [
      CircleSlash,
      'text-muted-foreground',
      t('auto.components.TaskPage.gitlabBoardCanceled', 'Canceled')
    ],
    skipped: [
      CircleSlash,
      'text-muted-foreground',
      t('auto.components.TaskPage.gitlabBoardSkipped', 'Skipped')
    ],
    none: [
      CircleMinus,
      'text-muted-foreground',
      t('auto.components.TaskPage.gitlabBoardNone', 'None')
    ]
  }
  if (!status) {
    return <span className="text-xs text-muted-foreground">–</span>
  }
  const [Icon, tone, label] = presentation[status]
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs', tone)} title={label}>
      <Icon aria-hidden className="size-3.5 shrink-0" />
      {showLabel ? <span className="text-foreground">{label}</span> : null}
    </span>
  )
}

export function MRApprovals({ item }: { item: GitLabWorkItem }) {
  const insights = item.listInsights
  if (!insights) {
    return <span className="text-xs text-muted-foreground">–</span>
  }
  const { approvalsGiven: given, approvalsRequired: required } = insights
  const approved = required === null ? given > 0 : given >= required && given + required > 0
  return (
    <span className={cn('font-mono text-xs', approved ? SUCCESS : 'text-muted-foreground')}>
      {required === null ? given : `${given}/${required}`}
    </span>
  )
}

const SIZE_BLOCKS = 5

export function MRSize({
  item,
  showBlocks = true
}: {
  item: GitLabWorkItem
  showBlocks?: boolean
}) {
  const additions = item.listInsights?.additions
  const deletions = item.listInsights?.deletions
  if (
    additions === null ||
    additions === undefined ||
    deletions === null ||
    deletions === undefined
  ) {
    return <span className="text-xs text-muted-foreground">–</span>
  }
  const empty = additions + deletions === 0
  const total = additions + deletions || 1
  const added = Math.round((SIZE_BLOCKS * additions) / total)
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-xs">
      <span className={SUCCESS}>+{additions}</span>
      <span className={FAILURE}>−{deletions}</span>
      {showBlocks ? (
        <span aria-hidden className="inline-flex gap-px">
          {Array.from({ length: SIZE_BLOCKS }, (_, index) => (
            <span
              key={index}
              className={cn(
                'size-2 rounded-[1px]',
                empty
                  ? 'bg-muted-foreground/30'
                  : index < added
                    ? 'bg-status-success'
                    : 'bg-destructive'
              )}
            />
          ))}
        </span>
      ) : null}
    </span>
  )
}

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['minute', 60],
  ['hour', 24],
  ['day', 7],
  ['week', 4.35],
  ['month', 12],
  ['year', Number.POSITIVE_INFINITY]
]

export function formatShortAge(iso: string, locale: string | undefined, now = Date.now()): string {
  const then = Date.parse(iso)
  if (!Number.isFinite(then)) {
    return ''
  }
  let value = Math.max(0, (now - then) / 60_000)
  for (const [unit, size] of RELATIVE_UNITS) {
    if (value < size) {
      return new Intl.RelativeTimeFormat(locale, { style: 'narrow', numeric: 'always' }).format(
        -Math.max(unit === 'minute' ? 1 : 0, Math.floor(value)),
        unit
      )
    }
    value /= size
  }
  return ''
}
