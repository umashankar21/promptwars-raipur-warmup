// What may leave the device as AI context. Anything derived from private entries
// (findings, thread turns, approved insights, tiles, chapters, goals) is shared only
// while the user has opted in to private analysis. Nothing here deletes user work.

export const PRIVACY_VERSION = 2

const citations = item => [...(item?.ids || []), ...(item?.counter || [])]

// Items safe to send as context: not produced from private input, and citing only known public entries.
export function shareable(items, rows, includePrivate) {
  const list = Array.isArray(items) ? items.filter(Boolean) : []
  if (includePrivate) return list
  const hidden = new Set(rows.filter(r => r.private).map(r => r.id))
  const known = new Set(rows.map(r => r.id))
  return list.filter(item => !item.fromPrivate && citations(item).every(id => known.has(id) && !hidden.has(id)))
}

// Marks items produced while private entries were part of the request, so later context checks can hold them back.
export const mark = (items, fromPrivate) => (items || []).map(item => fromPrivate ? {...item, fromPrivate: true} : item)

// Suggested follow-up questions are model text: those generated from private input are held back without opt-in.
export function followupsFor(results, task, includePrivate) {
  const list = (results?.followups?.[task] || []).filter(q => typeof q === 'string')
  return results?.followupsPrivate?.[task] && !includePrivate ? {list: [], held: list.length > 0} : {list, held: false}
}

// Notebook rows keep their privacy and story choices across an encrypted round trip.
export function restoreRows(saved, annotate) {
  const list = Array.isArray(saved) ? saved.filter(r => r && r.text != null) : []
  const {fresh} = annotate(list.map(r => String(r.text)), [], {dedupe: false})
  return list.map((r, i) => ({
    ...fresh[i], text: String(r.text), id: r.id, private: !!r.private, storyExcluded: !!r.storyExcluded,
    ...(r.source ? {source: String(r.source).slice(0, 40), category: String(r.category || fresh[i].category).slice(0, 40)} : {})
  }))
}

// Saves made before privacy markers existed cannot say what was derived from private entries.
// When such a save holds private entries, treat its derived context as private until the user opts in.
export function restoreDerived(book, rows) {
  const legacy = book?.privacy !== PRIVACY_VERSION && rows.some(r => r.private)
  const tag = list => mark(Array.isArray(list) ? list : [], legacy)
  const results = {...(book?.results || {})}
  for (const [task, value] of Object.entries(results)) if (Array.isArray(value)) results[task] = tag(value)
  if (legacy) results.followupsPrivate = Object.fromEntries(Object.keys(results.followups || {}).map(task => [task, true]))
  return {
    results,
    approvedInsights: tag(book?.approvedInsights),
    boardTiles: tag(book?.boardTiles),
    bookChapters: tag(book?.bookChapters),
    goals: tag(book?.goals),
    legacy
  }
}
