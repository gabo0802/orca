import { useMemo } from 'react'
import { CheckCircle2, Circle, LoaderCircle, RefreshCw, Route, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { TabsContent } from '@/components/ui/tabs'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import type {
  GitLabWorkItem,
  GitLabWorkItemDetails
} from '../../../../../shared/gitlab/gitlab-types'
import { gitLabMRDiffScopeId } from '../files/gitlab-mr-file-mapping'
import type { GitLabDialogRepoSelector } from '../gitlab-item-dialog-types'
import { GitLabReviewGuideStopView } from './gitlab-review-guide-stop'
import { useGitLabReviewGuide } from './use-gitlab-review-guide'

type Props = {
  item: GitLabWorkItem
  details: GitLabWorkItemDetails | null
  loading: boolean
  repoSelector: GitLabDialogRepoSelector | null
  onOpenFiles: () => void
  onAsk: (question: string) => void
}

export function GitLabReviewGuideTab(props: Props) {
  if (props.item.type !== 'mr') {
    return null
  }
  const storageKey = gitLabMRDiffScopeId(props.item.repoId, props.item.number)
  return (
    <TabsContent value="guide" className="mt-3 flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col border-t border-border">
        {/* Keyed so switching MR starts from that MR's own saved guide. */}
        <GitLabReviewGuideBody key={storageKey} storageKey={storageKey} {...props} />
      </div>
    </TabsContent>
  )
}

function GitLabReviewGuideBody({
  storageKey,
  item,
  details,
  loading,
  repoSelector,
  onOpenFiles,
  onAsk
}: Props & { storageKey: string }) {
  const t = useTranslate()
  const guideState = useGitLabReviewGuide({ storageKey, item, details, repoSelector })
  const { stored, generating, error, generate, cancel, isStale } = guideState
  const filesByPath = useMemo(
    () => new Map((details?.files ?? []).map((file) => [file.path, file])),
    [details?.files]
  )
  const canGenerate = Boolean(details?.files?.length && repoSelector) && !generating

  if (!stored) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 py-10 text-center">
        <Route className="size-6 text-muted-foreground" />
        <div className="max-w-sm space-y-1">
          <h3 className="text-sm font-semibold text-foreground">
            {t('auto.components.GitLabItemDialog.guideEmptyTitle', 'Review guide')}
          </h3>
          <p className="text-sm text-muted-foreground">
            {t(
              'auto.components.GitLabItemDialog.guideEmptyBody',
              'Let your AI agent group the changes into an ordered tour, with what to check at each stop.'
            )}
          </p>
        </div>
        {generating ? (
          <div className="flex items-center gap-2">
            <LoaderCircle className="size-4 animate-spin text-muted-foreground" />
            <span className="text-sm text-muted-foreground">
              {t('auto.components.GitLabItemDialog.guideGenerating', 'Generating guide…')}
            </span>
            <Button variant="ghost" size="sm" onClick={cancel}>
              {t('auto.components.GitLabItemDialog.guideCancel', 'Cancel')}
            </Button>
          </div>
        ) : (
          <Button size="sm" disabled={!canGenerate || loading} onClick={() => void generate()}>
            <Sparkles className="size-3.5" />
            {t('auto.components.GitLabItemDialog.guideGenerate', 'Generate guide')}
          </Button>
        )}
        {error ? <p className="max-w-sm text-xs text-destructive">{error}</p> : null}
      </div>
    )
  }

  const { guide, visited, notes } = stored
  const total = guide.stops.length
  const currentIndex = Math.max(
    0,
    guide.stops.findIndex((stop) => stop.id === stored.currentStopId)
  )
  const current = guide.stops[currentIndex]
  const doneCount = guide.stops.filter((stop) => visited.includes(stop.id)).length
  const nextId = guide.stops[currentIndex + 1]?.id ?? null

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-none space-y-2 border-b border-border/40 px-5 py-3">
        <div className="flex items-center gap-3">
          <span className="shrink-0 text-xs text-muted-foreground">
            {t(
              'auto.components.GitLabItemDialog.guideProgress',
              '{{value0}} of {{value1}} reviewed',
              {
                value0: doneCount,
                value1: total
              }
            )}
          </span>
          <Progress value={(doneCount / total) * 100} className="h-1.5 flex-1" />
          <Button
            variant="ghost"
            size="xs"
            className="shrink-0"
            disabled={!canGenerate}
            onClick={() => void generate()}
          >
            {generating ? (
              <LoaderCircle className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            {t('auto.components.GitLabItemDialog.guideRegenerate', 'Regenerate')}
          </Button>
        </div>
        {isStale ? (
          <p className="text-xs text-muted-foreground">
            {t(
              'auto.components.GitLabItemDialog.guideStale',
              'New commits were pushed after this guide was generated. Regenerate to include them.'
            )}
          </p>
        ) : null}
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
        {guide.overview ? (
          <p className="text-sm leading-relaxed text-muted-foreground">{guide.overview}</p>
        ) : null}
      </div>

      <div className="flex min-h-0 flex-1 flex-col @2xl/gitlab-detail:flex-row">
        <nav
          aria-label={t('auto.components.GitLabItemDialog.guideStops', 'Guide stops')}
          className="flex flex-none gap-1 overflow-x-auto border-b border-border/40 px-3 py-2 scrollbar-sleek @2xl/gitlab-detail:w-60 @2xl/gitlab-detail:flex-col @2xl/gitlab-detail:overflow-y-auto @2xl/gitlab-detail:border-b-0 @2xl/gitlab-detail:border-r"
        >
          {guide.stops.map((stop, index) => {
            const done = visited.includes(stop.id)
            return (
              <button
                key={stop.id}
                type="button"
                aria-current={index === currentIndex ? 'step' : undefined}
                onClick={() => guideState.selectStop(stop.id)}
                className={cn(
                  'flex min-w-40 shrink-0 items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm @2xl/gitlab-detail:min-w-0',
                  index === currentIndex
                    ? 'bg-accent text-accent-foreground'
                    : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                )}
              >
                {done ? (
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" />
                ) : (
                  <Circle className="mt-0.5 size-3.5 shrink-0" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2">{stop.title}</span>
                  <span className="text-2xs text-muted-foreground">
                    {t('auto.components.GitLabItemDialog.guideStopFiles', '{{value0}} files', {
                      value0: stop.files.length
                    })}
                  </span>
                </span>
              </button>
            )
          })}
        </nav>
        {current ? (
          <GitLabReviewGuideStopView
            stop={current}
            index={currentIndex}
            total={total}
            visited={visited.includes(current.id)}
            note={notes[current.id] ?? ''}
            filesByPath={filesByPath}
            onNoteChange={(note) => guideState.setNote(current.id, note)}
            onAsk={onAsk}
            onOpenFiles={onOpenFiles}
            onPrevious={() =>
              guideState.selectStop(guide.stops[currentIndex - 1]?.id ?? current.id)
            }
            onNext={() => guideState.selectStop(nextId ?? current.id)}
            onCompleteAndNext={() => guideState.completeStop(current.id, nextId)}
            onReopen={() => guideState.setVisited(current.id, false)}
          />
        ) : null}
      </div>
    </div>
  )
}
