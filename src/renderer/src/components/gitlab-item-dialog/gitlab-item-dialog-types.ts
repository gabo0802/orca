import type { ReactNode } from 'react'
import type { GitLabWorkItem } from '../../../../shared/gitlab/gitlab-types'
import type { TaskSourceContext } from '../../../../shared/work-items/task-source-context'

export type GitLabItemDialogProps = {
  item: GitLabWorkItem | null
  repoPath: string | null
  repoId?: string | null
  sourceContext?: TaskSourceContext | null
  onClose: () => void
  onCreateWorkspace?: (item: GitLabWorkItem) => void
  /** Extra header controls owned by the surface that hosts the detail, e.g. maximize. */
  headerActions?: ReactNode
}

export type GitLabDialogRepoSelector = {
  repoPath: string
  repoId?: string | null
  sourceContext?: TaskSourceContext | null
  repoOwnerExecutionHostId?: string
}
