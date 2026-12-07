import { ArrowRight, ExternalLink } from 'lucide-react'
import { RailPageScroll } from '@/components/rail-page/RailPage'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import type { GitLabWorkItem } from '../../../../../../shared/gitlab/gitlab-types'
import type { TaskPageComposerActionsModel } from '../../use-task-page-composer-actions'
import type { MRBoardSort } from './gitlab-mr-board-filter'
import {
  formatShortAge,
  MRApprovals,
  MRPipelineBadge,
  MRSize,
  MRStateIcon
} from './GitLabMRRowCells'
import { useGitLabMRBoard } from './use-gitlab-mr-board'
import { GitLabMRLoadMore } from './GitLabMRLoadMore'

// Wide lists show facts in columns; narrow ones (detail pane open) fold them under the title.
const GRID =
  'grid grid-cols-[20px_minmax(0,1fr)_56px] items-center gap-3 @3xl/mr-board:grid-cols-[20px_minmax(0,1fr)_104px_56px_168px_56px]'
const WIDE_ONLY = 'hidden @3xl/mr-board:flex'

function SortHeader({
  sort,
  current,
  label,
  onSort,
  className
}: {
  sort: MRBoardSort
  current: MRBoardSort
  label: string
  onSort: (sort: MRBoardSort) => void
  className?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={sort === current}
      onClick={() => onSort(sort)}
      className={cn(
        'uppercase tracking-[0.14em] hover:text-foreground',
        sort === current && 'text-foreground',
        className
      )}
    >
      {label}
      {sort === current ? ' ↓' : ''}
    </button>
  )
}

function MRRow({
  item,
  selected,
  model
}: {
  item: GitLabWorkItem
  selected: boolean
  model: TaskPageComposerActionsModel
}) {
  const t = useTranslate()
  const locale = useIntlLocale()
  const open = (): void => {
    useAppStore.getState().recordFeatureInteraction('gitlab-tasks')
    model.openGitLabDetailPage(item)
  }
  const project = item.projectRef?.path.split('/').pop()
  return (
    // Why: div role="button" not a <button> — it nests action buttons, and button-in-button is invalid HTML.
    <div
      role="button"
      tabIndex={0}
      aria-current={selected ? 'true' : undefined}
      onClick={open}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault()
          open()
        }
      }}
      className={cn(
        GRID,
        'group/row cursor-pointer border-l-2 rail-page-row-gutter py-2.5 text-left',
        selected ? 'border-l-foreground/70 bg-accent/60' : 'border-l-transparent hover:bg-muted/50'
      )}
    >
      <MRStateIcon item={item} />
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1.5">
          {item.state === 'draft' ? (
            <Badge variant="compactMuted">
              {t('auto.components.TaskPage.gitlabDraftBadge', 'Draft')}
            </Badge>
          ) : null}
          <span className="min-w-0 truncate text-sm font-medium text-foreground">{item.title}</span>
        </div>
        <div className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
          !{item.number}
          {project ? ` · ${project}` : ''}
          {item.branchName ? ` · ${item.branchName}` : ''}
          {item.baseRefName ? ` → ${item.baseRefName}` : ''}
        </div>
        <div className="mt-1 flex items-center gap-3 @3xl/mr-board:hidden">
          <MRPipelineBadge status={item.listInsights?.pipeline} />
          <MRApprovals item={item} />
          <MRSize item={item} showBlocks={false} />
        </div>
      </div>
      <span className={WIDE_ONLY}>
        <MRPipelineBadge status={item.listInsights?.pipeline} />
      </span>
      <span className={WIDE_ONLY}>
        <MRApprovals item={item} />
      </span>
      <span className={WIDE_ONLY}>
        <MRSize item={item} />
      </span>
      <span className="relative flex justify-end text-xs text-muted-foreground">
        <span className="group-hover/row:invisible group-focus-within/row:invisible">
          {item.updatedAt ? formatShortAge(item.updatedAt, locale) : ''}
        </span>
        <span className="absolute inset-y-0 right-0 hidden items-center gap-0.5 group-hover/row:flex group-focus-within/row:flex">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t(
              'auto.components.TaskPage.startWorkspaceFromMr',
              'Start workspace from MR {{number}}',
              {
                number: item.number
              }
            )}
            onClick={(event) => {
              event.stopPropagation()
              model.handleUseGitLabItem(item)
            }}
          >
            <ArrowRight className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('auto.components.TaskPage.bcdc1330b2', 'Open in GitLab')}
            onClick={(event) => {
              event.stopPropagation()
              openAppHttpLink(item.url, { event })
            }}
          >
            <ExternalLink className="size-3.5" />
          </Button>
        </span>
      </span>
    </div>
  )
}

export function GitLabMRTable({ model }: { model: TaskPageComposerActionsModel }) {
  const t = useTranslate()
  const board = useGitLabMRBoard(model)
  const { gitlabLoading, gitlabError, gitlabEmptyState, gitlabDialogItem } = model
  return (
    <div className="@container/mr-board flex min-h-0 max-h-full flex-col overflow-hidden bg-background">
      <div
        className={cn(
          GRID,
          'flex-none border-b border-border/50 rail-page-row-gutter py-2 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground'
        )}
      >
        <span />
        <span>
          {t('auto.components.TaskPage.gitlabBoardCount', '{{count}} merge requests', {
            count: board.rows.length
          })}
        </span>
        <span className={WIDE_ONLY}>
          {t('auto.components.TaskPage.gitlabBoardPipeline', 'Pipeline')}
        </span>
        <span className={WIDE_ONLY}>
          {t('auto.components.TaskPage.gitlabBoardApprovalsShort', 'Appr.')}
        </span>
        <SortHeader
          sort="size"
          current={board.sort}
          onSort={board.setSort}
          label={t('auto.components.TaskPage.gitlabBoardSize', 'Size')}
          className={cn(WIDE_ONLY, 'text-left')}
        />
        <SortHeader
          sort="updated"
          current={board.sort}
          onSort={board.setSort}
          label={t('auto.components.TaskPage.gitlabBoardUpdated', 'Upd.')}
          className="text-right"
        />
      </div>
      <RailPageScroll className="min-h-0 flex-initial overflow-y-auto scrollbar-sleek">
        {gitlabError ? (
          <div className="border-b border-border px-4 py-4 text-sm text-destructive">
            {gitlabError}
          </div>
        ) : null}
        {gitlabLoading && board.loadedCount === 0 ? (
          <div className="divide-y divide-border/50">
            {Array.from({ length: 10 }, (_, index) => (
              <div key={index} className="space-y-1.5 rail-page-row-gutter py-3">
                <div className="h-4 w-3/5 animate-pulse rounded bg-muted/70" />
                <div className="h-3 w-2/5 animate-pulse rounded bg-muted/60" />
              </div>
            ))}
          </div>
        ) : null}
        {!gitlabLoading && board.loadedCount === 0 && !gitlabError ? (
          <div className="px-4 py-12 text-center">
            <p className="text-base font-medium text-foreground">{gitlabEmptyState.title}</p>
            <p className="mt-2 text-sm text-muted-foreground">{gitlabEmptyState.description}</p>
          </div>
        ) : null}
        {board.loadedCount > 0 && board.rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
            <p className="text-sm text-muted-foreground">
              {board.hasInsights ||
              (board.filters.pipeline === 'any' && board.filters.approval === 'any')
                ? t(
                    'auto.components.TaskPage.gitlabBoardNoMatches',
                    'No merge requests match these filters.'
                  )
                : t(
                    'auto.components.TaskPage.gitlabBoardNoInsights',
                    'Pipeline and approval details could not be loaded, so these filters match nothing.'
                  )}
            </p>
            <Button variant="outline" size="sm" onClick={board.reset}>
              {t('auto.components.TaskPage.gitlabBoardResetFilters', 'Reset filters')}
            </Button>
          </div>
        ) : null}
        <div className="divide-y divide-border/50">
          {board.rows.map((item) => (
            <MRRow
              key={`${item.repoId}:${item.repoHostId ?? ''}:${item.id}`}
              item={item}
              model={model}
              selected={gitlabDialogItem?.id === item.id && gitlabDialogItem.repoId === item.repoId}
            />
          ))}
        </div>
        <GitLabMRLoadMore model={model} loadedCount={board.loadedCount} />
      </RailPageScroll>
    </div>
  )
}
