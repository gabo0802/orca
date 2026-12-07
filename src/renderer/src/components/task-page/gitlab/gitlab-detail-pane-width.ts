// Per-device layout preference, like the Linear issue view.
const STORAGE_KEY = 'orca.gitlab.detail-pane-width.v1'

export const GITLAB_DETAIL_PANE_MIN_WIDTH = 420
export const GITLAB_DETAIL_PANE_DEFAULT_WIDTH = 720
// Keep enough of the list visible beside the pane to pick another item.
const GITLAB_DETAIL_LIST_MIN_WIDTH = 320

export function clampGitLabDetailPaneWidth(width: number, containerWidth: number): number {
  const max = Math.max(GITLAB_DETAIL_PANE_MIN_WIDTH, containerWidth - GITLAB_DETAIL_LIST_MIN_WIDTH)
  return Math.round(Math.min(Math.max(width, GITLAB_DETAIL_PANE_MIN_WIDTH), max))
}

export function loadGitLabDetailPaneWidth(): number {
  try {
    const parsed = Number(localStorage.getItem(STORAGE_KEY))
    return Number.isFinite(parsed) && parsed >= GITLAB_DETAIL_PANE_MIN_WIDTH
      ? parsed
      : GITLAB_DETAIL_PANE_DEFAULT_WIDTH
  } catch {
    return GITLAB_DETAIL_PANE_DEFAULT_WIDTH
  }
}

export function saveGitLabDetailPaneWidth(width: number): void {
  try {
    localStorage.setItem(STORAGE_KEY, String(Math.round(width)))
  } catch {
    // Resizing still works for this session when browser storage is unavailable.
  }
}
