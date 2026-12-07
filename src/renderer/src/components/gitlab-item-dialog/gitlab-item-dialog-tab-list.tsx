import { TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useTranslate } from '@/i18n/use-translate'
import type { GitLabWorkItemDetails } from '../../../../shared/gitlab/gitlab-types'

/** Tabs that only make sense for merge requests; an issue falls back to its description. */
export const GITLAB_MR_ONLY_TABS: readonly string[] = ['guide', 'files', 'pipeline']

function CountPill({ count }: { count: number | undefined }) {
  return count ? (
    <span className="ml-1.5 rounded-full bg-muted px-1.5 text-[10px] font-medium">{count}</span>
  ) : null
}

export function GitLabItemDialogTabList({
  isMR,
  details
}: {
  isMR: boolean
  details: GitLabWorkItemDetails | null
}) {
  const t = useTranslate()
  return (
    <TabsList className="mx-5 mt-3 self-start">
      <TabsTrigger value="description">
        {t('auto.components.GitLabItemDialog.908d8d2a73', 'Description')}
      </TabsTrigger>
      {isMR ? (
        <TabsTrigger value="guide">
          {t('auto.components.GitLabItemDialog.guideTab', 'Guide')}
        </TabsTrigger>
      ) : null}
      <TabsTrigger value="conversation">
        {t('auto.components.GitLabItemDialog.c996e2962c', 'Conversation')}
        <CountPill count={details?.comments?.length} />
      </TabsTrigger>
      {isMR ? (
        <TabsTrigger value="files">
          {t('auto.components.GitLabItemDialog.be3d291837', 'Files')}
          <CountPill count={details?.files?.length} />
        </TabsTrigger>
      ) : null}
      {isMR ? (
        <TabsTrigger value="pipeline">
          {t('auto.components.GitLabItemDialog.02cbe2de44', 'Pipeline')}
          <CountPill count={details?.pipelineJobs?.length} />
        </TabsTrigger>
      ) : null}
    </TabsList>
  )
}
