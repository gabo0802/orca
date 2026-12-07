import { useState } from 'react'
import { Bookmark, Plus, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import type { TaskPageComposerActionsModel } from '../../use-task-page-composer-actions'
import { GitLabMRFilterGroups } from './GitLabMRFilterGroups'
import { useGitLabMRBoard, type GitLabMRBoard } from './use-gitlab-mr-board'

const CHIP_CLASS =
  'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs transition-colors'

function SaveViewChip({ board }: { board: GitLabMRBoard }) {
  const t = useTranslate()
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  if (!naming) {
    return (
      <button
        type="button"
        onClick={() => setNaming(true)}
        className={cn(
          CHIP_CLASS,
          'border-dashed border-border text-muted-foreground hover:text-foreground'
        )}
      >
        <Plus className="size-3.5" />
        {t('auto.components.TaskPage.gitlabBoardSaveView', 'Save current as view')}
      </button>
    )
  }
  const commit = (): void => {
    if (name.trim()) {
      board.saveView(name.trim())
    }
    setNaming(false)
    setName('')
  }
  return (
    <input
      autoFocus
      value={name}
      maxLength={60}
      onChange={(event) => setName(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (isImeOwnedKeyboardEvent(event)) {
          return
        }
        if (event.key === 'Enter') {
          commit()
        } else if (event.key === 'Escape') {
          setNaming(false)
          setName('')
        }
      }}
      placeholder={t('auto.components.TaskPage.gitlabBoardViewName', 'View name')}
      aria-label={t('auto.components.TaskPage.gitlabBoardViewName', 'View name')}
      className={cn(CHIP_CLASS, 'w-40 border-border bg-transparent outline-none focus:border-ring')}
    />
  )
}

export function GitLabMRBoardBar({ model }: { model: TaskPageComposerActionsModel }) {
  const t = useTranslate()
  const board = useGitLabMRBoard(model)
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-2xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
          {t('auto.components.TaskPage.gitlabBoardViews', 'Views')}
        </span>
        {board.views.map((view) => {
          const active = view.id === board.activeViewId
          return (
            <span key={view.id} className="group/view relative inline-flex">
              <button
                type="button"
                aria-pressed={active}
                onClick={() => board.setFilters(view.filters)}
                className={cn(
                  CHIP_CLASS,
                  'pr-6',
                  active
                    ? 'border-border bg-accent text-foreground'
                    : 'border-border/60 text-muted-foreground hover:bg-muted/50 hover:text-foreground'
                )}
              >
                <Bookmark className="size-3.5" />
                {view.name}
              </button>
              <button
                type="button"
                onClick={() => board.removeView(view.id)}
                aria-label={t(
                  'auto.components.TaskPage.gitlabBoardRemoveView',
                  'Remove view {{name}}',
                  {
                    name: view.name
                  }
                )}
                className="absolute right-1 top-1/2 hidden -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground group-hover/view:block group-focus-within/view:block"
              >
                <X className="size-3" />
              </button>
            </span>
          )
        })}
        {board.activeViewId === null ? <SaveViewChip board={board} /> : null}
        <label className="ml-auto flex h-7 min-w-56 items-center gap-1.5 rounded-md border border-border/60 px-2 text-xs focus-within:border-ring">
          <Search className="size-3.5 shrink-0 text-muted-foreground" />
          <input
            value={board.query}
            onChange={(event) => board.setQuery(event.target.value)}
            placeholder={t(
              'auto.components.TaskPage.gitlabBoardSearch',
              'Search title, !iid, branch, author'
            )}
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <GitLabMRFilterGroups board={board} />
        {!board.isDefault ? (
          <Button variant="ghost" size="xs" onClick={board.reset}>
            {t('auto.components.TaskPage.gitlabBoardReset', 'Reset')}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
