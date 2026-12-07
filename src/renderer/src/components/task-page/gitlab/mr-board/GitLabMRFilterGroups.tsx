import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import {
  getGitLabMRDraftFilters,
  getGitLabMRFilters,
  getGitLabMRInvolvementFilters
} from '../../task-page-localized-options'
import type { MRApprovalFilter, MRPipelineFilter } from './gitlab-mr-board-filter'
import type { GitLabMRBoard } from './use-gitlab-mr-board'

type Option<T> = { id: T; label: string }

function Segmented<T>({
  label,
  value,
  options,
  onChange
}: {
  label: string
  value: T
  options: Option<T>[]
  onChange: (value: T) => void
}) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="text-2xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </span>
      <span
        role="group"
        aria-label={label}
        className="inline-flex rounded-md border border-border/60 p-0.5"
      >
        {options.map((option) => {
          const active = option.id === value
          return (
            <button
              key={String(option.id)}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.id)}
              className={cn(
                'h-6 rounded px-2 text-xs transition-colors',
                active
                  ? 'bg-accent font-medium text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {option.label}
            </button>
          )
        })}
      </span>
    </span>
  )
}

export function GitLabMRFilterGroups({ board }: { board: GitLabMRBoard }) {
  const t = useTranslate()
  const { filters, patchFilters } = board
  return (
    <>
      <Segmented
        label={t('auto.components.TaskPage.gitlabBoardWho', 'Who')}
        value={filters.involvement}
        onChange={(involvement) => patchFilters({ involvement })}
        options={getGitLabMRInvolvementFilters()}
      />
      <Segmented
        label={t('auto.components.TaskPage.gitlabBoardState', 'State')}
        value={filters.state}
        onChange={(state) => patchFilters({ state })}
        options={getGitLabMRFilters()}
      />
      <Segmented<MRPipelineFilter>
        label={t('auto.components.TaskPage.gitlabBoardPipeline', 'Pipeline')}
        value={filters.pipeline}
        onChange={(pipeline) => patchFilters({ pipeline })}
        options={[
          { id: 'any', label: t('auto.components.TaskPage.gitlabBoardAny', 'Any') },
          { id: 'failed', label: t('auto.components.TaskPage.gitlabBoardFailed', 'Failed') },
          { id: 'running', label: t('auto.components.TaskPage.gitlabBoardRunning', 'Running') },
          { id: 'success', label: t('auto.components.TaskPage.gitlabBoardPassed', 'Passed') }
        ]}
      />
      <Segmented<MRApprovalFilter>
        label={t('auto.components.TaskPage.gitlabBoardApproval', 'Approval')}
        value={filters.approval}
        onChange={(approval) => patchFilters({ approval })}
        options={[
          { id: 'any', label: t('auto.components.TaskPage.gitlabBoardAny', 'Any') },
          {
            id: 'needs-mine',
            label: t('auto.components.TaskPage.gitlabBoardNeedsMine', 'Needs mine')
          },
          { id: 'pending', label: t('auto.components.TaskPage.gitlabBoardPending', 'Pending') },
          { id: 'approved', label: t('auto.components.TaskPage.gitlabBoardApproved', 'Approved') }
        ]}
      />
      <Segmented
        label={t('auto.components.TaskPage.gitlabBoardDrafts', 'Drafts')}
        value={filters.draft}
        onChange={(draft) => patchFilters({ draft })}
        options={getGitLabMRDraftFilters()}
      />
    </>
  )
}
