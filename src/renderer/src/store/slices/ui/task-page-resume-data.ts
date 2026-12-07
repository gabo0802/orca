import type { TaskPageData } from './ui-slice-contract-core'

/**
 * The page data a Tasks open should show. A bare open (rail, sidebar button, shortcut) from another
 * view resumes the page as it was left, so an open issue or merge request is still open on return;
 * the same bare open while already on Tasks still resets it. A one-shot name prefill is not resumed.
 */
export function resolveTaskPageOpenData(
  requested: TaskPageData,
  state: { activeView: string; taskPageData: TaskPageData }
): TaskPageData {
  if (Object.keys(requested).length > 0 || state.activeView === 'tasks') {
    return requested
  }
  const previous = state.taskPageData
  return {
    ...(previous.taskSource ? { taskSource: previous.taskSource } : {}),
    ...(previous.preselectedRepoId ? { preselectedRepoId: previous.preselectedRepoId } : {}),
    ...(previous.openGitHubWorkItem
      ? {
          openGitHubWorkItem: previous.openGitHubWorkItem,
          openGitHubSourceContext: previous.openGitHubSourceContext,
          openGitHubInitialTab: previous.openGitHubInitialTab
        }
      : {}),
    ...(previous.openGitLabWorkItem
      ? {
          openGitLabWorkItem: previous.openGitLabWorkItem,
          openGitLabSourceContext: previous.openGitLabSourceContext
        }
      : {}),
    ...(previous.openLinearIssue
      ? {
          openLinearIssue: previous.openLinearIssue,
          openLinearSourceContext: previous.openLinearSourceContext
        }
      : {}),
    ...(previous.openJiraIssue
      ? {
          openJiraIssue: previous.openJiraIssue,
          openJiraSourceContext: previous.openJiraSourceContext
        }
      : {})
  }
}
