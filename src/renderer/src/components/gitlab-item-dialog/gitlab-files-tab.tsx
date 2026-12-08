import { LoaderCircle } from 'lucide-react'
import { TabsContent } from '@/components/ui/tabs'
import { useTranslate } from '@/i18n/use-translate'
import type { GitLabWorkItem } from '../../../../shared/gitlab/gitlab-types'
import { GitLabFilesCombinedDiff } from './files/gitlab-files-combined-diff'
import type { GitLabDialogRepoSelector } from './gitlab-item-dialog-types'
import type { GitLabItemDialogState } from './use-gitlab-item-dialog-state'
import type { GitLabReviewActions } from './use-gitlab-review-actions'

type Props = {
  item: GitLabWorkItem
  state: GitLabItemDialogState
  reviewActions: GitLabReviewActions
  repoSelector: GitLabDialogRepoSelector | null
}

export function GitLabFilesTab({ item, state, reviewActions, repoSelector }: Props) {
  const t = useTranslate()
  if (item.type !== 'mr') {
    return null
  }
  const { details, loading } = state
  return (
    <TabsContent value="files" className="mt-3 flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col border-t border-border">
        {loading && (!details || details.partial) ? (
          <div className="flex items-center justify-center py-12">
            <LoaderCircle className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : details?.files?.length && repoSelector ? (
          <GitLabFilesCombinedDiff
            files={details.files}
            comments={details.comments}
            repoSelector={repoSelector}
            repoId={item.repoId}
            iid={item.number}
            mrUrl={details.item.url || item.url}
            projectRef={details.item.projectRef ?? item.projectRef ?? null}
            baseSha={details.baseSha}
            headSha={details.headSha}
            onAddLineComment={reviewActions.addLineComment}
          />
        ) : (
          <p className="px-5 py-4 text-sm text-muted-foreground">
            {t('auto.components.GitLabItemDialog.808b1ca1ba', 'No changed files.')}
          </p>
        )}
      </div>
    </TabsContent>
  )
}
