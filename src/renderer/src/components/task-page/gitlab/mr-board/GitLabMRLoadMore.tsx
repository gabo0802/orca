import { LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { TaskPageComposerActionsModel } from '../../use-task-page-composer-actions'
import { useGitLabMRPagination } from './use-gitlab-mr-pagination'

/** Footer under the MR rows: how many are loaded and a button for each repo's next page. */
export function GitLabMRLoadMore({
  model,
  loadedCount
}: {
  model: TaskPageComposerActionsModel
  loadedCount: number
}) {
  const t = useTranslate()
  const paging = useGitLabMRPagination(model)
  if (loadedCount === 0 || (!paging.hasMore && !paging.error)) {
    return null
  }
  return (
    <div className="flex flex-col items-center gap-2 border-t border-border/50 px-4 py-4">
      <p className="text-xs text-muted-foreground">
        {paging.totalCount > loadedCount
          ? t(
              'auto.components.TaskPage.gitlabBoardLoadedOf',
              '{{loaded}} of {{total}} merge requests loaded',
              { loaded: loadedCount, total: paging.totalCount }
            )
          : t('auto.components.TaskPage.gitlabBoardLoaded', '{{loaded}} merge requests loaded', {
              loaded: loadedCount
            })}
      </p>
      {paging.hasMore ? (
        <Button
          variant="outline"
          size="sm"
          disabled={paging.loadingMore}
          onClick={() => void paging.loadMore()}
        >
          {paging.loadingMore ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
          {t('auto.components.TaskPage.gitlabBoardLoadMore', 'Load more')}
        </Button>
      ) : null}
      {paging.error ? <p className="text-xs text-destructive">{paging.error}</p> : null}
    </div>
  )
}
