import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { editor as monacoEditor } from 'monaco-editor'
import { useCombinedDiffSectionIndexMap } from '@/components/editor/combined-diff/resolve-changes/use-combined-diff-section-index-map'
import { handleCombinedDiffFileTreeNavigation } from '@/components/editor/combined-diff/browse-files/combined-diff-file-tree-navigation'
import { getCombinedDiffBranchEntriesInTreeOrder } from '@/components/editor/combined-diff/browse-files/combined-diff-file-tree-filter'
import type { CombinedDiffFileTreeEntry } from '@/components/editor/combined-diff/resolve-changes/combined-diff-section-identity'
import { getDiffSectionRowEstimatedHeight } from '@/components/editor/diff/sections/diff-section-layout'
import type { DiffSection } from '@/components/editor/diff/sections/diff-section-types'
import { PRViewedCheckbox } from '@/components/github/PRViewedCheckbox'
import {
  PR_DIFF_OVERSCAN,
  getPRFileSectionKey,
  gitHubPRFileToBranchEntry
} from '@/components/github/pr-file-diff-mapping'
import { PRFilesCombinedDiffBody } from '@/components/github-item-dialog/inspect-pull-request/pr-files-combined-diff-body'
import {
  retryPRFilesCombinedDiffSection,
  setAllPRFilesCombinedDiffSectionsCollapsed,
  togglePRFilesCombinedDiffSection
} from '@/components/github-item-dialog/inspect-pull-request/pr-files-combined-diff-load'
import { useDocumentDarkTheme } from '@/hooks/theme/use-document-dark-theme'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import type {
  GitLabMRFile,
  GitLabProjectRef,
  MRComment
} from '../../../../../shared/gitlab/gitlab-types'
import type { GitLabDialogRepoSelector } from '../gitlab-item-dialog-types'
import {
  buildGitLabInlineReviewComments,
  getGitLabFileDiffFingerprint,
  gitLabMRDiffScopeId,
  gitLabMRFileToReviewFile
} from './gitlab-mr-file-mapping'
import { loadGitLabFilesDiffSection, type GitLabDiffSource } from './gitlab-files-diff-load'
import { loadGitLabViewedFiles, saveGitLabViewedFiles } from './gitlab-mr-viewed-storage'

export type GitLabFilesCombinedDiffProps = {
  files: GitLabMRFile[]
  comments: MRComment[]
  repoSelector: GitLabDialogRepoSelector
  repoId: string
  iid: number
  mrUrl: string
  projectRef: GitLabProjectRef | null
  baseSha?: string
  headSha?: string
  onAddLineComment: (path: string, line: number, body: string) => Promise<boolean>
}

export function GitLabFilesCombinedDiff(props: GitLabFilesCombinedDiffProps): React.JSX.Element {
  const { files, repoId, iid, baseSha, headSha } = props
  // Remount when the diff set changes so sections, loads and in-flight results retire together.
  const signature = useMemo(
    () =>
      JSON.stringify([
        repoId,
        iid,
        baseSha,
        headSha,
        files.map((file) => [file.path, getGitLabFileDiffFingerprint(file)])
      ]),
    [baseSha, files, headSha, iid, repoId]
  )
  const [sideBySide, setSideBySide] = useState(false)
  const [fileTreeCollapsed, setFileTreeCollapsed] = useState(false)
  return (
    <GitLabFilesCombinedDiffSections
      key={signature}
      {...props}
      signature={signature}
      sideBySide={sideBySide}
      setSideBySide={setSideBySide}
      fileTreeCollapsed={fileTreeCollapsed}
      setFileTreeCollapsed={setFileTreeCollapsed}
    />
  )
}

function GitLabFilesCombinedDiffSections({
  files,
  comments,
  repoSelector,
  repoId,
  iid,
  mrUrl,
  projectRef,
  baseSha,
  headSha,
  onAddLineComment,
  signature,
  sideBySide,
  setSideBySide,
  fileTreeCollapsed,
  setFileTreeCollapsed
}: GitLabFilesCombinedDiffProps & {
  signature: string
  sideBySide: boolean
  setSideBySide: React.Dispatch<React.SetStateAction<boolean>>
  fileTreeCollapsed: boolean
  setFileTreeCollapsed: (next: boolean) => void
}): React.JSX.Element {
  const t = useTranslate()
  const isDark = useDocumentDarkTheme()
  const diffScopeId = gitLabMRDiffScopeId(repoId, iid)
  const viewedKey = `${projectRef ? `${projectRef.host}/${projectRef.path}` : repoId}!${iid}`
  const [viewed, setViewed] = useState(() => loadGitLabViewedFiles(viewedKey))
  const fingerprints = useMemo(
    () => new Map(files.map((file) => [file.path, getGitLabFileDiffFingerprint(file)])),
    [files]
  )
  const isViewed = useCallback(
    (path: string) => viewed[path] !== undefined && viewed[path] === fingerprints.get(path),
    [fingerprints, viewed]
  )
  const reviewFiles = useMemo(
    () => files.map((file) => gitLabMRFileToReviewFile(file, isViewed(file.path))),
    [files, isViewed]
  )
  const [entries] = useState(() =>
    getCombinedDiffBranchEntriesInTreeOrder('commit', reviewFiles.map(gitHubPRFileToBranchEntry))
  )
  const [sections, setSections] = useState<DiffSection[]>(() =>
    entries.map((entry) => ({
      key: getPRFileSectionKey(entry.path),
      path: entry.path,
      oldPath: entry.oldPath,
      status: entry.status,
      added: entry.added,
      removed: entry.removed,
      originalContent: '',
      modifiedContent: '',
      collapsed: false,
      loading: true,
      error: undefined,
      dirty: false,
      diffResult: null,
      largeDiffRenderLimit: null
    }))
  )
  const fileByPath = useMemo(() => new Map(files.map((file) => [file.path, file])), [files])
  const reviewFileByPath = useMemo(
    () => new Map(reviewFiles.map((file) => [file.path, file])),
    [reviewFiles]
  )
  // Patch-only sections have blank lines outside hunks, so only hunk lines take comments anyway.
  const getCommentableLineNumbers = useCallback(
    (section: DiffSection): readonly number[] | undefined =>
      reviewFileByPath.get(section.path)?.reviewCommentLineNumbers,
    [reviewFileByPath]
  )
  const inlineReviewComments = useMemo(
    () => buildGitLabInlineReviewComments(comments, diffScopeId),
    [comments, diffScopeId]
  )
  const [sectionHeights, setSectionHeights] = useState<Record<number, number>>({})
  const [activeTreeSectionKey, setActiveTreeSectionKey] = useState<string | null>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const loadedIndicesRef = useRef<Set<number>>(new Set())
  const loadingIndicesRef = useRef<Set<number>>(new Set())
  const sectionsRef = useRef<DiffSection[]>(sections)
  const modifiedEditorsRef = useRef<Map<number, monacoEditor.IStandaloneCodeEditor>>(new Map())
  const handleSectionSaveRef = useRef<(index: number) => Promise<void>>(async () => {})

  useLayoutEffect(() => {
    sectionsRef.current = sections
  }, [sections])

  const source = useMemo<GitLabDiffSource>(
    () => ({ repoSelector, projectRef, baseSha, headSha }),
    [baseSha, headSha, projectRef, repoSelector]
  )
  const loadSection = useCallback(
    (index: number) =>
      loadGitLabFilesDiffSection({
        index,
        sectionsRef,
        loadedIndicesRef,
        loadingIndicesRef,
        fileByPath,
        source,
        setSections
      }),
    [fileByPath, source]
  )
  const retrySection = useCallback(
    (index: number) =>
      retryPRFilesCombinedDiffSection({
        index,
        loadedIndicesRef,
        loadingIndicesRef,
        setSectionHeights,
        setSections,
        loadSection
      }),
    [loadSection]
  )
  const toggleSection = useCallback(
    (index: number) =>
      togglePRFilesCombinedDiffSection({ index, sectionsRef, setSections, loadSection }),
    [loadSection]
  )
  const setAllSectionsCollapsed = useCallback(
    (collapsed: boolean) =>
      setAllPRFilesCombinedDiffSectionsCollapsed({
        collapsed,
        setSections,
        sectionsRef,
        loadSection
      }),
    [loadSection]
  )

  const allSectionsCollapsed = sections.length > 0 && sections.every((section) => section.collapsed)
  const sectionIndexByKey = useCombinedDiffSectionIndexMap({ entrySignature: signature, sections })
  const viewedSectionKeys = useMemo(
    () =>
      new Set(files.filter((file) => isViewed(file.path)).map((f) => getPRFileSectionKey(f.path))),
    [files, isViewed]
  )

  const virtualizer = useVirtualizer({
    count: sections.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: (index) => {
      const section = sections[index]
      return section ? getDiffSectionRowEstimatedHeight(section, sectionHeights[index]) : 88
    },
    overscan: PR_DIFF_OVERSCAN,
    getItemKey: (index) => {
      const section = sections[index]
      return section ? `${section.key}:${section.collapsed ? 'collapsed' : 'expanded'}` : `${index}`
    }
  })

  useLayoutEffect(() => {
    virtualizer.measure()
  }, [sideBySide, virtualizer])

  const handleTreeNavigate = useCallback(
    (entry: CombinedDiffFileTreeEntry) => {
      const navigatedIndex = handleCombinedDiffFileTreeNavigation({
        mode: 'commit',
        entry,
        sections: sectionsRef.current,
        sectionIndexByKey,
        toggleSection,
        scrollToIndex: (index) => virtualizer.scrollToIndex(index, { align: 'start' })
      })
      if (navigatedIndex !== null) {
        setActiveTreeSectionKey(sectionsRef.current[navigatedIndex]?.key ?? null)
      }
    },
    [sectionIndexByKey, toggleSection, virtualizer]
  )

  const toggleViewed = useCallback(
    (path: string) => {
      const next: Record<string, string> = {}
      // Drop marks whose patch changed so they cannot come back on an unrelated diff.
      for (const [markedPath, fingerprint] of Object.entries(viewed)) {
        if (fingerprints.get(markedPath) === fingerprint && markedPath !== path) {
          next[markedPath] = fingerprint
        }
      }
      const fingerprint = fingerprints.get(path)
      if (!isViewed(path) && fingerprint) {
        next[path] = fingerprint
      }
      setViewed(next)
      saveGitLabViewedFiles(viewedKey, next)
    },
    [fingerprints, isViewed, viewed, viewedKey]
  )

  const renderViewedCheckbox = useCallback(
    (section: DiffSection) => (
      <PRViewedCheckbox
        checked={isViewed(section.path)}
        pending={false}
        filePath={section.path}
        onToggle={() => toggleViewed(section.path)}
      />
    ),
    [isViewed, toggleViewed]
  )

  const handleAddLineComment = useCallback(
    (section: DiffSection, { lineNumber, body }: { lineNumber: number; body: string }) =>
      onAddLineComment(section.path, lineNumber, body),
    [onAddLineComment]
  )

  return (
    <PRFilesCombinedDiffBody
      files={reviewFiles}
      repoPath={repoSelector.repoPath}
      repoId={repoId}
      prNumber={iid}
      diffScopeId={diffScopeId}
      openSectionTitle={t(
        'auto.components.GitLabItemDialog.openFilesInGitLab',
        'Open changes in GitLab'
      )}
      fileTreeCollapsed={fileTreeCollapsed}
      allSectionsCollapsed={allSectionsCollapsed}
      sideBySide={sideBySide}
      setFileTreeCollapsed={setFileTreeCollapsed}
      setAllSectionsCollapsed={setAllSectionsCollapsed}
      setSideBySide={setSideBySide}
      entries={entries}
      sectionIndexByKey={sectionIndexByKey}
      activeTreeSectionKey={activeTreeSectionKey}
      viewedSectionKeys={viewedSectionKeys}
      handleTreeNavigate={handleTreeNavigate}
      scrollContainerRef={scrollContainerRef}
      virtualizer={virtualizer}
      sections={sections}
      isDark={isDark}
      sectionHeights={sectionHeights}
      inlineReviewComments={inlineReviewComments}
      loadSection={loadSection}
      retrySection={retrySection}
      toggleSection={toggleSection}
      openFilesOnGitHub={() => openAppHttpLink(`${mrUrl.replace(/\/$/, '')}/diffs`)}
      renderViewedCheckbox={renderViewedCheckbox}
      handleAddLineComment={handleAddLineComment}
      getCommentableLineNumbers={getCommentableLineNumbers}
      setSectionHeights={setSectionHeights}
      setSections={setSections}
      modifiedEditorsRef={modifiedEditorsRef}
      handleSectionSaveRef={handleSectionSaveRef}
    />
  )
}
