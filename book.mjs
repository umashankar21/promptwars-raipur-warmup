import {$, node, button} from './dom.mjs?v=51'
import {leaks} from './data.mjs?v=51'


export function renderBook({out, rows, guided, render, run, evidence, byId, bookChapters, state}) {
  const bar = node(out, 'div', '', 'studio-bar')
  node(bar, 'p', 'Five connected chapters from reflection to the year ahead.')
  const actions = node(bar, 'div', '', 'line')
  button(actions, guided ? 'Restore example chapters' : bookChapters.length ? 'Redraft with AI' : 'Draft Vision Book', () => run('book'), 'primary')
  if (bookChapters.length) {
    const md = bookChapters.map((c, i) => `## ${i + 1}. ${c.title}\n\n${c.body}`).join('\n\n')
    const blocked = bookChapters.some(c => c.ids?.some(id => !byId(id) || byId(id).private)) || leaks(md,rows).length
    if (blocked) node(actions,'p','Export paused. Check private citations, names and contact details before sharing.','error')
    else {
    const dl = node(actions, 'a', 'Export booklet (.md)')
    dl.download = 'yearleaf-vision-book.md'
    dl.href = 'data:text/markdown;charset=utf-8,' + encodeURIComponent('# Yearleaf Vision Book\n\n' + md)
    }
  }
  if (!bookChapters.length) {
    const empty = node(out, 'div', '', 'empty')
    node(empty, 'h3', 'Your Vision Book awaits')
    node(empty, 'p', 'Draft five editorial chapters grounded in your records and approved insights, then edit any chapter directly.')
    return
  }

  const tabs = node(out, 'div', '', 'chapter-tabs')
  const names = {reflection: '1. Reflection', lessons: '2. Lessons', aspirations: '3. Aspirations', priorities: '4. Priorities', ahead: '5. Year Ahead'}
  for (const ch of bookChapters) {
    button(tabs, names[ch.chapter] || ch.chapter, () => { state.bookChapter = ch.chapter; render() }, ch.chapter === state.bookChapter ? 'primary' : 'chip')
  }
  const activeCh = bookChapters.find(c => c.chapter === state.bookChapter) || bookChapters[0]
  const spread = node(out, 'section', '', 'chapter-spread animate-in')
  node(spread, 'small', (names[activeCh.chapter] || activeCh.chapter).toUpperCase() + (activeCh.edited ? ' · EDITED BY YOU' : ''))
  const titleIn = node(spread, 'input'); titleIn.value = activeCh.title; titleIn.setAttribute('aria-label', 'Chapter title')
  const refreshDownload = () => {
    const link = actions.querySelector('a')
    if (link) link.remove()
    if (!actions.querySelector('.refresh')) button(actions,'Check edits for export',render,'refresh')
  }
  titleIn.oninput = () => { activeCh.title = titleIn.value; activeCh.edited = true; refreshDownload() }
  const bodyIn = node(spread, 'textarea'); bodyIn.rows = 5; bodyIn.value = activeCh.body; bodyIn.setAttribute('aria-label', 'Chapter narrative')
  bodyIn.oninput = () => { activeCh.body = bodyIn.value; activeCh.edited = true; refreshDownload() }
  if (activeCh.ids?.length) evidence(spread, {ids: activeCh.ids})
  const navLine = node(spread, 'div', '', 'line')
  const idx = bookChapters.indexOf(activeCh)
  if (idx > 0) button(navLine, '← Previous chapter', () => { state.bookChapter = bookChapters[idx - 1].chapter; render() })
  if (idx < bookChapters.length - 1) button(navLine, 'Next chapter →', () => { state.bookChapter = bookChapters[idx + 1].chapter; render() }, 'primary')
}
