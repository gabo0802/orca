// Rows and errors belong to the query that loaded them, so a changed filter never shows the previous filter's rows.
export function gitLabListQueryKey(
  view: string,
  filter: string,
  involvement: string | null,
  draft: string | null,
  reposKey: string
): string {
  return JSON.stringify([
    view,
    filter,
    view === 'mrs' ? involvement : null,
    view === 'mrs' ? draft : null,
    reposKey
  ])
}
