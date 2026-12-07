import type { TaskPageComposerActionsModel } from '../use-task-page-composer-actions'
import { useRef, useState } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'
import GitLabItemDialog from '@/components/gitlab-item-dialog/GitLabItemDialog'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  clampGitLabDetailPaneWidth,
  loadGitLabDetailPaneWidth,
  saveGitLabDetailPaneWidth
} from './gitlab-detail-pane-width'

const KEYBOARD_RESIZE_STEP = 32

export function TaskPageGitLabDialog({
  model
}: {
  model: TaskPageComposerActionsModel
}): React.JSX.Element | null {
  const t = useTranslate()
  const {
    gitlabDialogItem,
    closeGitLabDialog,
    gitlabDialogRepo,
    gitlabDialogSourceContext,
    handleUseGitLabItem
  } = model
  const paneRef = useRef<HTMLElement>(null)
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null)
  const [width, setWidth] = useState(loadGitLabDetailPaneWidth)
  const [resizing, setResizing] = useState(false)
  const [maximized, setMaximized] = useState(false)

  if (!gitlabDialogItem) {
    return null
  }

  const containerWidth = (): number =>
    paneRef.current?.parentElement?.clientWidth ?? window.innerWidth
  const commitWidth = (next: number): void => {
    const clamped = clampGitLabDetailPaneWidth(next, containerWidth())
    setWidth(clamped)
    saveGitLabDetailPaneWidth(clamped)
  }
  const toggleMaximized = (): void => setMaximized((value) => !value)
  const maximizeLabel = maximized
    ? t('auto.components.TaskPage.gitlabDetailRestore', 'Restore split view')
    : t('auto.components.TaskPage.gitlabDetailMaximize', 'Maximize')

  return (
    <aside
      ref={paneRef}
      data-gitlab-detail-pane=""
      style={maximized ? undefined : { width }}
      className={cn(
        'flex h-full min-h-0 flex-col bg-background',
        maximized ? 'absolute inset-0 z-20' : 'relative shrink-0 border-l border-border'
      )}
    >
      {maximized ? null : (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t('auto.components.TaskPage.gitlabDetailResize', 'Resize merge request view')}
          aria-valuenow={width}
          tabIndex={0}
          title={t(
            'auto.components.TaskPage.gitlabDetailResizeHint',
            'Drag to resize, double-click to maximize'
          )}
          className={cn(
            'group absolute -left-1.5 top-0 z-30 flex h-full w-3 cursor-col-resize items-stretch justify-center outline-none focus-visible:bg-ring/10',
            resizing && 'bg-ring/10'
          )}
          onPointerDown={(event) => {
            if (event.button !== 0) {
              return
            }
            event.preventDefault()
            event.currentTarget.setPointerCapture(event.pointerId)
            dragRef.current = { startX: event.clientX, startWidth: width }
            setResizing(true)
          }}
          onPointerMove={(event) => {
            const drag = dragRef.current
            if (!drag) {
              return
            }
            // The pane sits on the right, so dragging left widens it.
            setWidth(
              clampGitLabDetailPaneWidth(
                drag.startWidth + drag.startX - event.clientX,
                containerWidth()
              )
            )
          }}
          onPointerUp={(event) => {
            const drag = dragRef.current
            dragRef.current = null
            setResizing(false)
            if (drag) {
              commitWidth(drag.startWidth + drag.startX - event.clientX)
            }
          }}
          onPointerCancel={() => {
            dragRef.current = null
            setResizing(false)
          }}
          onDoubleClick={toggleMaximized}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
              event.preventDefault()
              commitWidth(
                width + (event.key === 'ArrowLeft' ? KEYBOARD_RESIZE_STEP : -KEYBOARD_RESIZE_STEP)
              )
            }
          }}
        >
          <div
            className={cn(
              'h-full w-px bg-transparent transition-colors group-hover:bg-ring/50',
              resizing && 'bg-ring'
            )}
          />
        </div>
      )}
      <GitLabItemDialog
        item={gitlabDialogItem}
        // Use the clicked item’s repo because GitLab results can span multiple repos.
        repoPath={gitlabDialogRepo?.path ?? null}
        repoId={gitlabDialogItem?.repoId ?? null}
        sourceContext={gitlabDialogSourceContext}
        onCreateWorkspace={(item) => {
          closeGitLabDialog()
          handleUseGitLabItem(item)
        }}
        onClose={closeGitLabDialog}
        headerActions={
          <Button
            variant="ghost"
            size="icon-sm"
            className="size-7"
            aria-label={maximizeLabel}
            title={maximizeLabel}
            onClick={toggleMaximized}
          >
            {maximized ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </Button>
        }
      />
    </aside>
  )
}
