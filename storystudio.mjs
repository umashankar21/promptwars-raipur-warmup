import {$, node, button, selectField, status} from './dom.mjs?v=53'
import {leaks} from './data.mjs?v=53'
import {eligible} from './core.mjs?v=53'

export function renderStoryStudio({out, rows, results, guided, render, run, evidence, sources, stop, label, state}) {
  const publicCount = eligible(rows, 'story').length
  if (!guided) {
    const choices = node(out,'details','','card')
    node(choices,'summary','Choose story sources · ' + publicCount + ' selected')
    for (const row of rows.filter(r => !r.private)) {
      const line = node(choices,'label',label(row) + ' ' + row.text)
      const box = document.createElement('input')
      box.type = 'checkbox'
      box.checked = !row.storyExcluded
      line.prepend(box)
      box.onchange = () => {
        stop()
        row.storyExcluded = !box.checked
        state.manual = null
        delete results.story
        state.editingStoryIdx = null
        render()
        const list = out.querySelector('details')
        if (list) { list.open = true; list.querySelector('summary').focus() }
      }
    }
  }
  const bar = node(out, 'div', '', 'studio-bar')
  node(bar, 'p', `${publicCount} public entries eligible. Private records and AI chat history are strictly excluded.`)
  const controls = node(bar, 'div', '', 'line')
  selectField(controls, [['ivory', 'Theme: Ivory'], ['forest', 'Theme: Forest'], ['terracotta', 'Theme: Terracotta']], state.storyTheme, 'Story visual theme', v => { state.storyTheme = v; render() })
  button(controls, guided ? 'Show prewritten story' : results.story ? 'Approve selected & regenerate' : 'Approve selected & create story', () => run('story'), 'primary')
  if (!results.story) return

  const spread = node(out, 'div', '', `story-spread ${state.storyTheme}`)
  results.story.forEach((item, idx) => {
    const card = node(spread, 'section', '', 'story-card animate-in')
    node(card, 'small', `CHAPTER 0${idx + 1} · ` + (item.support === 'strong' ? 'MULTIPLE SOURCES' : 'LIMITED EVIDENCE'), item.support)
    if (state.editingStoryIdx === idx) {
      const tIn = node(card, 'input'); tIn.value = item.title; tIn.setAttribute('aria-label', 'Story section title')
      tIn.oninput = () => { item.title = tIn.value }
      const bIn = node(card, 'textarea'); bIn.rows = 4; bIn.value = item.body; bIn.setAttribute('aria-label', 'Story section body')
      bIn.oninput = () => { item.body = bIn.value }
      button(card, 'Save section', () => { state.editingStoryIdx = null; render() }, 'primary')
    } else {
      node(card, 'h3', item.title)
      node(card, 'p', item.body)
      const actions = node(card, 'div', '', 'line')
      button(actions, 'Edit section', () => { state.editingStoryIdx = idx; render() }, 'chip')
      evidence(card, item)
    }
  })

  if (state.editingStoryIdx !== null) return
  const storyText = results.story.map(i => i.title + '\n' + i.body).join('\n\n')
  const found = leaks(storyText, rows.map(r=>r.storyExcluded ? {...r,private:true}:r))
  if (found.length) {
    const warn = node(out, 'p', 'Privacy check: the story mentions ' + found.join(', ') + ', which appears only in private entries or looks like contact details. Edit before sharing.', 'error')
    warn.setAttribute('role', 'alert')
    return
  } else {
    node(out, 'p', 'Privacy check passed: no words unique to private entries, emails or phone numbers found.', 'hint')
  }
  const line = node(out, 'div', '', 'line')
  button(line, 'Copy story', async () => { try { await navigator.clipboard.writeText(storyText); status('Story copied.') } catch { status('Clipboard unavailable. Download the text instead.') } }, 'primary')
  const link = node(line, 'a', 'Download text')
  link.download = 'my-year.txt'
  link.href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(storyText)
}
