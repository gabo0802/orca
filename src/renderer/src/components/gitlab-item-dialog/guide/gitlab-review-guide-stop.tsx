import { ArrowLeft, ArrowRight, Check, MessageSquarePlus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import type { GitLabMRFile } from '../../../../../shared/gitlab/gitlab-types'
import type { ReviewGuideStop } from '../../../../../shared/review-guide/review-guide-types'
import { GitLabReviewGuideExcerpt } from './gitlab-review-guide-excerpt'

type Props = {
  stop: ReviewGuideStop
  index: number
  total: number
  visited: boolean
  note: string
  filesByPath: ReadonlyMap<string, GitLabMRFile>
  onNoteChange: (note: string) => void
  onAsk: (question: string) => void
  onOpenFiles: () => void
  onPrevious: () => void
  onNext: () => void
  onCompleteAndNext: () => void
  onReopen: () => void
}

export function GitLabReviewGuideStopView({
  stop,
  index,
  total,
  visited,
  note,
  filesByPath,
  onNoteChange,
  onAsk,
  onOpenFiles,
  onPrevious,
  onNext,
  onCompleteAndNext,
  onReopen
}: Props) {
  const t = useTranslate()
  const kindLabel = {
    core: t('auto.components.GitLabItemDialog.guideKindCore', 'Core'),
    supporting: t('auto.components.GitLabItemDialog.guideKindSupporting', 'Supporting'),
    mechanical: t('auto.components.GitLabItemDialog.guideKindMechanical', 'Mechanical')
  }[stop.kind]
  const riskLabel = {
    low: t('auto.components.GitLabItemDialog.guideRiskLow', 'Low risk'),
    medium: t('auto.components.GitLabItemDialog.guideRiskMedium', 'Medium risk'),
    high: t('auto.components.GitLabItemDialog.guideRiskHigh', 'High risk')
  }[stop.risk]
  const isLast = index === total - 1
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4 scrollbar-sleek">
        <div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span className="font-mono">
              {t('auto.components.GitLabItemDialog.guideStopOf', 'Stop {{value0}} of {{value1}}', {
                value0: index + 1,
                value1: total
              })}
            </span>
            <Badge variant="compactMuted">{kindLabel}</Badge>
            <Badge variant={stop.risk === 'high' ? 'secondary' : 'compactMuted'}>{riskLabel}</Badge>
            {visited ? (
              <Badge variant="compactMuted">
                <Check className="size-3" />
                {t('auto.components.GitLabItemDialog.guideReviewed', 'Reviewed')}
              </Badge>
            ) : null}
          </div>
          <h3 className="mt-1.5 text-base font-semibold text-foreground">{stop.title}</h3>
          {stop.summary ? (
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{stop.summary}</p>
          ) : null}
        </div>

        {stop.lookFor.length > 0 ? (
          <section className="space-y-1.5">
            <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t('auto.components.GitLabItemDialog.guideLookFor', 'What to check')}
            </h4>
            <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
              {stop.lookFor.map((entry) => (
                <li key={entry}>{entry}</li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="space-y-1.5">
          <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {t('auto.components.GitLabItemDialog.guideFiles', 'Files ({{value0}})', {
              value0: stop.files.length
            })}
          </h4>
          <div className="space-y-1.5">
            {stop.files.map((fileRef) => (
              <GitLabReviewGuideExcerpt
                key={fileRef.path}
                fileRef={fileRef}
                file={filesByPath.get(fileRef.path)}
                onOpenFiles={onOpenFiles}
              />
            ))}
          </div>
        </section>

        {stop.questions.length > 0 ? (
          <section className="space-y-1.5">
            <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t('auto.components.GitLabItemDialog.guideQuestions', 'Questions for the author')}
            </h4>
            <ul className="space-y-1">
              {stop.questions.map((question) => (
                <li key={question} className="flex items-start gap-2 text-sm text-foreground">
                  <span className="min-w-0 flex-1 pt-0.5">{question}</span>
                  <Button
                    variant="ghost"
                    size="xs"
                    className="shrink-0"
                    onClick={() => onAsk(question)}
                  >
                    <MessageSquarePlus className="size-3.5" />
                    {t('auto.components.GitLabItemDialog.guideAsk', 'Add to comment')}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="space-y-1.5">
          <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {t('auto.components.GitLabItemDialog.guideNotes', 'Your notes')}
          </h4>
          <Textarea
            value={note}
            onChange={(event) => onNoteChange(event.target.value)}
            rows={3}
            placeholder={t(
              'auto.components.GitLabItemDialog.guideNotesPlaceholder',
              'Notes for this stop stay on this device.'
            )}
          />
        </section>
      </div>

      <div className="flex flex-none flex-wrap items-center justify-between gap-2 border-t border-border/40 px-5 py-2">
        <Button variant="ghost" size="sm" disabled={index === 0} onClick={onPrevious}>
          <ArrowLeft className="size-3.5" />
          {t('auto.components.GitLabItemDialog.guidePrevious', 'Previous')}
        </Button>
        <div className="flex items-center gap-1.5">
          {visited ? (
            <Button variant="ghost" size="sm" onClick={onReopen}>
              {t('auto.components.GitLabItemDialog.guideMarkUnreviewed', 'Mark unreviewed')}
            </Button>
          ) : null}
          {visited && !isLast ? (
            <Button variant="outline" size="sm" onClick={onNext}>
              {t('auto.components.GitLabItemDialog.guideNext', 'Next')}
              <ArrowRight className="size-3.5" />
            </Button>
          ) : null}
          {!visited ? (
            <Button size="sm" onClick={onCompleteAndNext}>
              <Check className="size-3.5" />
              {isLast
                ? t('auto.components.GitLabItemDialog.guideFinish', 'Mark reviewed')
                : t('auto.components.GitLabItemDialog.guideCompleteNext', 'Reviewed, next stop')}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
