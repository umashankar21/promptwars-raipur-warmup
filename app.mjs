import {attachYearweave} from './yearweave.mjs?v=50'
import {setupEcho} from './echo.mjs?v=50'
import {renderWrapped} from './wrapped.mjs?v=50'
import {renderVision} from './vision.mjs?v=50'
import {renderBook} from './book.mjs?v=50'
import {renderTracker} from './tracker.mjs?v=50'
import {renderPulse} from './pulse.mjs?v=50'
import {renderStoryStudio} from './storystudio.mjs?v=50'
import {parse, eligible, prompt, check, LIMITS, CHAPTERS, PALETTES, MOTIFS} from './core.mjs?v=50'
import {annotate, profile} from './data.mjs?v=50'
import {generate, clearModelCache} from './ai.mjs?v=50'
import {example, notes, privateIds} from './example.mjs?v=50'

import {createBook, openBook, seal} from './vault.mjs?v=50'
import {PRIVACY_VERSION, shareable, mark, restoreRows, restoreDerived, followupsFor} from './privacy.mjs?v=50'

import {$, node, button, status} from './dom.mjs?v=50'
const morph = attachYearweave($('yearweave'))
const echo = setupEcho({show, analyze: () => $('review').click(), demo: () => $('demo').click()})
const out = $('output'), mode = $('mode')
mode.value = 'manual'

let hostedEndpoint = null
const defaultMode = () => hostedEndpoint ? 'hosted' : 'manual'
async function detectHosted() {
  const declared = document.querySelector('meta[name=yearleaf-api]')?.content.trim()
  const local = /\.vercel\.app$|^(localhost|127\.0\.0\.1)$/.test(location.hostname)
  const url = local ? new URL('api/analyze', location.href).href : declared
  if (!url) return
  try {
    const r = await fetch(url, {signal: AbortSignal.timeout(5000)})
    if (r.ok && (await r.json()).configured) {
      hostedEndpoint = url
      $('hostedOption').disabled = false
      if (!rows.length && mode.value === 'manual' && !$('notes').value) mode.value = 'hosted'
      render()
    }
  } catch {}
}

let rows = [], page = 'review', results = {}, active, sequence = 0, guided = false, focusMonth = null, failure = null, manual = null
let approvedInsights = [], boardTiles = [], bookChapters = [], goals = [], activities = []
let storyTheme = 'ivory', wrappedSlide = 0, bookChapter = 'reflection', editingTileId = null, editingStoryIdx = null, pendingQuestion = ''
let uidSeq = 0
const uid = prefix => prefix + '-' + (++uidSeq) + '-' + Math.random().toString(36).slice(2, 6)

function stop() {
  active?.abort()
  active = null
  $('conversation').classList.remove('working')
  $('cancel').hidden = true
  out.removeAttribute('aria-busy')
}
function resetWorkspaceData() {
  echo.reset()
  clearModelCache()
  $('includePrivate').checked = false
  pendingQuestion = ''
  rows = []; results = {}; sequence = 0; guided = false; failure = null; manual = null; focusMonth = null
  approvedInsights = []; boardTiles = []; bookChapters = []; goals = []; activities = []
  storyTheme = 'ivory'; wrappedSlide = 0; bookChapter = 'reflection'; editingTileId = null; editingStoryIdx = null
}
function change() {
  stop()
  if (guided) {
    boardTiles = []; bookChapters = []; goals = []; activities = []
    editingTileId = null; editingStoryIdx = null
  }
  guided = false
  failure = null
  manual = null
  if (mode.value === 'sample') mode.value = defaultMode()
  results = {}
  approvedInsights = []
  status('Evidence or engine changed. Generate a fresh review.')
  render()
}

// Replacing the records array invalidates both derived values. No cross-session cache.
let lastRows, index, summary
function refreshIndex() {
  if (lastRows === rows) return
  lastRows = rows
  index = new Map(rows.map(row => [row.id,row]))
  summary = profile(rows)
}
function byId(id) { refreshIndex(); return index.get(id) }
function overview() { refreshIndex(); return summary }
const label = r => '#' + r.id + (r.date ? ' · ' + r.date : r.month ? ' · ' + r.month : '')
const isApproved = item => approvedInsights.some(a => a.title === item.title)
function toggleApprove(item) {
  if (isApproved(item)) approvedInsights = approvedInsights.filter(a => a.title !== item.title)
  else approvedInsights = [...approvedInsights, {kind: item.kind || 'pattern', title: item.title, body: item.body, ids: item.ids || [], ...(item.fromPrivate && {fromPrivate: true})}]
  status(isApproved(item) ? 'Insight approved for Vision Board, Book and Planner.' : 'Insight removed from approved list.')
  render()
}

let paintedRows, paintedMonth
function sources() {
  refreshIndex()
  if (paintedRows === rows && paintedMonth === focusMonth) return
  paintedRows = rows
  paintedMonth = focusMonth
  $('count').textContent = rows.length || ''
  $('sources').replaceChildren()
  const shown = focusMonth ? rows.filter(r => r.month === focusMonth) : rows
  if (focusMonth) {
    const bar = node($('sources'), 'div', '', 'line filter')
    node(bar, 'span', shown.length + ' from ' + new Date(focusMonth + '-01T00:00').toLocaleString('en', {month: 'long', year: 'numeric'}))
    button(bar, 'Show all', () => { focusMonth = null; render(); $('notes').focus() }, 'chip')
  }
  for (const row of shown) {
    const box = node($('sources'), 'div', '', 'source' + (row.private ? ' private' : ''))
    box.tabIndex = -1
    box.id = 'source' + row.id
    node(box, 'small', label(row) + (row.category ? ' · ' + row.category : '') + (row.source && row.source !== row.category ? ' · ' + row.source : '') + (row.ambiguous ? ' · day-first' : ''))
    node(box, 'p', row.text)
    const line = node(box, 'div', '', 'line')
    const tag = node(line, 'label', ' Private')
    const checkBox = document.createElement('input')
    checkBox.type = 'checkbox'
    checkBox.checked = row.private
    checkBox.setAttribute('aria-label', 'Private entry ' + row.id)
    tag.prepend(checkBox)
    checkBox.onchange = () => { row.private = checkBox.checked; rows = rows.slice(); change(); $('source' + row.id)?.querySelector('input').focus() }
    button(line, 'Remove', () => { rows = rows.filter(r => r !== row); change(); if (!rows.length) echo.close(); $('notes').focus() }).setAttribute('aria-label', 'Remove entry ' + row.id)
  }
}

function add(text, {source = '', private: hidden = false} = {}) {
  const values = parse(text)
  const current = guided ? [] : rows
  const {fresh, duplicates} = annotate(values, current)
  if (current.length + fresh.length > LIMITS.entries || [...current, ...fresh].map(r => r.text).join('').length > LIMITS.chars)
    throw Error('Too much material. Use a smaller batch: up to 150 entries and 32,000 characters.')
  if (!fresh.length) throw Error('All ' + duplicates.length + ' entries were already added.')
  if (guided) resetWorkspaceData()
  rows = current.concat(fresh.map(r => ({...r, id: ++sequence, private: hidden, ...(source && {source, category: r.category === 'Other' ? source : r.category})})))
  focusMonth = null
  page = 'review'
  echo.close()
  change()
  const undated = fresh.filter(r => !r.month).length
  status(fresh.length + (fresh.length === 1 ? ' entry added' : ' entries added') + (source ? ' from ' + source + (hidden ? ', marked private' : '') : '') + (duplicates.length ? ', ' + duplicates.length + ' duplicates skipped' : '') + (undated ? ', ' + undated + ' without a date' : '') + '. Check privacy before analysis.')
}
$('add').onclick = () => { try { add($('notes').value); $('notes').value = '' } catch (e) { status(e.message) } }
// Attach: the user names the kind of evidence first, so the picker filters files and the import is checked against that kind.
const SOURCES = {
  journal: {label: 'Journal', accept: '.txt,.md,.text'},
  calendar: {label: 'Calendar', accept: '.ics', fits: t => /^\s*BEGIN:VCALENDAR/i.test(t), wrong: 'This file is not a calendar export. Choose an .ics file or another type.'},
  spending: {label: 'Expenses & activity', accept: '.csv,.tsv', fits: t => /[,\t;]/.test(t.trim().split(/\r?\n/)[0]), wrong: 'This file has no header row with columns. Choose a CSV or TSV export or another type.'},
  project: {label: 'Project log', accept: '.txt,.md,.log,.csv,.tsv'},
  retro: {label: 'Retrospective', accept: '.md,.txt'}
}
const attachKind = () => SOURCES[$('attachForm').elements.kind.value]
$('attachBtn').onclick = () => {
  $('attachError').textContent = ''
  $('file').accept = attachKind().accept
  $('attach').showModal()
  $('attachForm').querySelector('input[name=kind]:checked').focus()
}
$('attachKinds').onchange = () => { $('file').accept = attachKind().accept; $('attachError').textContent = '' }
$('attachCancel').onclick = () => $('attach').close()
$('attach').addEventListener('close', () => $('attachBtn').focus())
$('file').onchange = async e => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  const kind = attachKind()
  try {
    if (file.size > LIMITS.chars) throw Error('Choose a file under 32 KB.')
    const text = await file.text()
    if (kind.fits && !kind.fits(text)) throw Error(kind.wrong)
    add(text, {source: kind.label, private: $('attachPrivate').checked})
    $('attachPrivate').checked = false
    if ($('drawerComposer').contains($('attachBtn'))) echo.openEvidence()
    $('attach').close()
  } catch (e) { $('attachError').textContent = e.message; status(e.message) }
}

function sample() {
  return annotate(notes).fresh.map((r, i) => ({...r, id: i + 1, private: privateIds.includes(i + 1)}))
}
function syncVisionFromItems(items) {
  boardTiles = (items || []).map((it, i) => ({
    id: uid('tile'), title: it.title, body: it.body,
    layout: it.layout || ['hero', 'tall', 'wide', 'compact'][i % 4],
    palette: it.palette || PALETTES[i % PALETTES.length],
    motif: it.motif || MOTIFS[i % MOTIFS.length],
    photoDataUrl: '', ids: it.ids || [], linkedGoalId: '', ...(it.fromPrivate && {fromPrivate: true})
  }))
}
function syncBookFromItems(items) {
  bookChapters = CHAPTERS.map((ch, i) => {
    const found = (items || []).find(it => it.chapter === ch) || (items || [])[i]
    return {
      chapter: ch,
      title: found?.title || ({reflection: 'Reflection', lessons: 'Lessons', aspirations: 'Aspirations', priorities: 'Priorities', ahead: 'The Year Ahead'})[ch],
      body: found?.body || '',
      ids: found?.ids || [],
      ...(found?.fromPrivate && {fromPrivate: true}),
      edited: false
    }
  })
}

$('demo').onclick = () => {
  if ((rows.length || $('notes').value.trim()) && !guided && !confirm('Replace your evidence with fictional examples?')) return
  stop()
  resetWorkspaceData()
  $('notes').value = ''
  sequence = notes.length
  rows = sample()
  guided = true
  mode.value = 'sample'
  $('key').value = ''
  results = {review: example.review}
  approvedInsights = example.review.slice(0, 2).map(({kind, title, body, ids}) => ({kind, title, body, ids}))
  syncVisionFromItems(example.vision)
  syncBookFromItems(example.book)
  goals = example.plan.slice(0, 2).map((p, i) => ({
    id: uid('goal'), title: p.title, quarter: p.quarter, monthly: p.monthly, weekly: p.weekly,
    cadence: p.cadence, metric: p.metric, checkIn: p.checkIn, trigger: p.trigger,
    progress: i === 0 ? 65 : 30, status: i === 0 ? 'On track' : 'Active', ids: p.ids || [], linkedTileId: ''
  }))
  activities = [
    {id: uid('act'), goalId: goals[0].id, date: '2026-12-12', note: 'Kept Friday morning clear after Thursday backup handoff.', effort: '3h'},
    {id: uid('act'), goalId: goals[1].id, date: '2026-12-16', note: 'Drafted three short exit interview questions for January.', effort: '30m'}
  ]
  status('Guided example · prewritten, no AI request.')
  show('review')
}
$('reset').onclick = () => {
  if (confirm('Clear all notes, results and key?')) {
    stop()
    resetWorkspaceData()
    mode.value = defaultMode()
    $('key').value = $('notes').value = ''
    status('Session cleared.')
    show('review')
    $('notes').focus()
  }
}
mode.onchange = () => {
  if (mode.value === 'sample') { mode.value = defaultMode(); $('demo').click(); return }
  if (mode.value !== 'cloud') { $('key').value = ''; clearModelCache() }
  change()
}
$('cancel').onclick = () => { stop(); status('Cancelled. Your evidence is unchanged.'); render() }
$('review').onclick = () => run('review')
document.querySelectorAll('nav button').forEach(b => b.onclick = () => show(b.dataset.page))

function show(next) {
  echo.close()
  page = next
  render()
  workspace()
  if (rows.length) window.scrollTo(0,0)
  if (page === 'ask' && !results.ask && $('question')) $('question').focus()
}
// Every AI and manual prompt gets context through shareable(): private-derived findings, thread turns,
// approved insights and goals stay on the device unless the user has opted in to private analysis.
const consent = () => $('includePrivate').checked
const usedPrivate = () => consent() && rows.some(r => r.private)
const previousFor = task => shareable(['vision','story'].includes(task) ? [] : task === 'plan' ? [...(results.review || []), ...(results.ask || [])] : results.review, rows, consent())
const historyFor = task => shareable(['vision','story'].includes(task) ? [] : results.thread, rows, consent())
const extraFor = task => task === 'story' ? {} : {
  approved: shareable(approvedInsights, rows, consent()),
  goals: ['plan','vision','book','pulse'].includes(task) ? shareable(goals, rows, consent()).map(g => ({...g,weeklyAction:g.weekly})) : [],
  activities: task === 'pulse' ? activities.map(({date}) => ({date,note:''})) : []
}

function accept(task, reply, question, fromPrivate = usedPrivate()) {
  if (task === 'review') { results = {}; approvedInsights = [] }
  results[task] = mark(reply.items, fromPrivate)
  results.followups = {...results.followups, [task]: reply.followups || []}
  results.followupsPrivate = {...results.followupsPrivate, [task]: fromPrivate}
  if (task === 'ask') {
    results.question = question
    results.thread = [...(results.thread || []), {question, answer: reply.items.map(i => i.title + ': ' + i.body).join(' '), ids: [...new Set(reply.items.flatMap(i => [...(i.ids || []), ...(i.counter || [])]))], ...(fromPrivate && {fromPrivate: true})}].slice(-3)
    results.plan = null
  }
  if (task === 'vision') syncVisionFromItems(results.vision)
  if (task === 'book') syncBookFromItems(results.book)
  if (task === 'wrapped') wrappedSlide = 0
}

function taskRecords(task) {
  const records = eligible(rows,task,{includePrivate:$('includePrivate').checked})
  if (task !== 'vision' || guided) return records
  const selected = new Set([...approvedInsights,...goals].flatMap(item => item.ids || []))
  return records.filter(r => selected.has(r.id))
}

async function run(task, question = '') {
  if (!rows.length) return status('Add entries or load the example first.')
  const input = taskRecords(task)
  if (task === 'review' && !guided && $('notes').value.trim()) {
    if ($('drawerComposer').contains($('notes'))) echo.openEvidence()
    else echo.close()
    status('Add your draft memory first, or clear it to continue.')
    $('notes').focus()
    return
  }
  if (!input.length && task==='vision') return status('Approve a cited insight or add a tile manually first.')
  if (!input.length) return status(task === 'story' ? 'Select at least one public entry for the story.' : 'All entries are private. Tick “Include private entries” to analyze them.')
  if (task === 'ask' && !question.trim()) return status('Enter a question or correction.')
  failure = null
  if (mode.value === 'manual') {
    stop()
    manual = {task, question, reply: ''}
    show(task)
    $('instructions')?.focus()
    return
  }
  const key = mode.value === 'cloud' ? $('key').value.trim() : ''
  if (mode.value === 'hosted' && !hostedEndpoint) return status('Yearleaf AI is unavailable here. Choose another engine.')
  if (mode.value === 'cloud' && !key) { echo.openEvidence(); status('Enter your Gemini API key.'); return $('key').focus() }
  stop()
  const sentPrivate = usedPrivate()
  const request = active = new AbortController()
  const timer = setTimeout(() => request.abort(), 60000)
  const engine = guided ? 'the prewritten example' : mode.value === 'cloud' ? 'Gemini Flash' : mode.value === 'hosted' ? 'Yearleaf AI (Gemini)' : 'on-device AI'
  show(task)
  $('cancel').hidden = false
  out.setAttribute('aria-busy', 'true')
  node(out, 'div', 'Reading ' + input.length + ' entries with ' + engine + '…', 'card loading')
  status('Analyzing ' + input.length + ' entries…')
  try {
    const reply = guided
      ? {items: example[task] || [], followups: []}
      : await generate({rows: input, task, question, previous: previousFor(task), history: historyFor(task), extra: extraFor(task), engine: {cloud: 'gemini', hosted: 'hosted', local: 'local'}[mode.value], key, endpoint: hostedEndpoint, signal: request.signal})
    if (active !== request) return
    accept(task, reply, question, sentPrivate)
    status(guided ? 'Prewritten example · choose an AI engine for live analysis.' : 'Generated live from ' + input.length + ' entries' + (reply.repaired ? ' after one automatic citation repair' : '') + '. Check the cited sources.')
    stop()
    show(task)
  } catch (e) {
    if (active !== request) return
    failure = {task, question, message: request.signal.aborted ? 'Timed out after 60 seconds. Try fewer entries.' : e.message}
    stop()
    status('Analysis failed. Your evidence is unchanged.')
    show(task)
  } finally { clearTimeout(timer) }
}

function manualPanel() {
  const {task, question} = manual
  const input = taskRecords(task)
  const instructions = prompt(input, task, question, previousFor(task), historyFor(task), extraFor(task))
  const panel = node(out, 'section', '', 'card manual')
  node(panel, 'h3', 'Use your AI chat')
  node(panel, 'p', 'Review this prompt before sharing. ' + (task === 'story' ? 'Start a new temporary chat without earlier context. Only public records are included.' : ($('includePrivate').checked && input.some(r => r.private) ? 'Includes private entries. Send only if you consent to sharing with your provider.' : 'Private entries are not included.')))
  node(panel, 'label', '1. Copy into a fresh AI conversation').htmlFor = 'instructions'
  const source = node(panel, 'textarea', '')
  source.id = 'instructions'; source.readOnly = true; source.rows = 6; source.value = instructions
  button(panel, 'Copy prompt', async () => {
    try { await navigator.clipboard.writeText(instructions); status('Prompt copied. Paste it in your AI chat.') }
    catch { source.select(); status('Use your keyboard to copy the selected text.') }
  })
  node(panel, 'label', '2. Paste the complete JSON reply').htmlFor = 'reply'
  const reply = node(panel, 'textarea', '')
  reply.id = 'reply'; reply.rows = 5; reply.maxLength = 24000; reply.value = manual.reply
  reply.oninput = () => { manual.reply = reply.value }
  const feedback = node(panel, 'p', '', 'error')
  feedback.setAttribute('role', 'alert')
  const line = node(panel, 'div', '', 'line')
  button(line, 'Check and display', () => {
    try {
      accept(task, check(reply.value, input), question)
      manual = null
      status('Imported from your chat. Every citation matched a supplied entry. Check what each source says.')
      show(task)
    } catch (e) { feedback.textContent = e.message + ' Ask the chat to return the requested JSON with only the supplied IDs.' }
  }, 'primary')
  button(line, 'Cancel', () => { manual = null; status('Cancelled. Your evidence is unchanged.'); render() })
}

function timeline() {
  const p = overview()
  const wrap = node(out, 'section', '', 'overview')
  const facts = node(wrap, 'p', '', 'facts')
  for (const [value, text] of [[p.total, 'entries'], [p.covered + '/12', 'months'], [p.private, 'private'], [p.busiest ? p.busiest.month : '—', 'busiest']]) {
    const f = node(facts, 'span', '')
    node(f, 'strong', String(value))
    f.append(' ' + (value === 1 && text === 'entries' ? 'entry' : text))
  }
  if (p.year) {
    const turns = new Set((results.review || []).filter(i => i.kind === 'turning point' && i.month).map(i => i.month))
    const max = Math.max(1, ...p.months.map(m => m.count))
    const chart = node(wrap, 'div', '', 'timeline')
    chart.setAttribute('role', 'group')
    chart.setAttribute('aria-label', 'Entries per month in ' + p.year + '. Select a month to filter evidence.')
    for (const m of p.months) {
      const b = button(chart, '', () => { focusMonth = focusMonth === m.key ? null : m.key; render(); if (focusMonth) status('Evidence filtered to ' + m.name + '.'); $('m' + m.key)?.focus(); if (focusMonth) echo.openEvidence() }, 'month ' + m.mood + (focusMonth === m.key ? ' on' : ''))
      b.id = 'm' + m.key
      b.disabled = !m.count
      b.setAttribute('aria-pressed', String(focusMonth === m.key))
      b.setAttribute('aria-label', m.name + ': ' + m.count + ' entries' + (m.count ? ', ' + m.mood + ' keyword tone' : '') + (m.private ? ', ' + m.private + ' private' : '') + (turns.has(m.key) ? ', AI turning point' : ''))
      if (turns.has(m.key)) node(b, 'i', '', 'turn')
      const bar = node(b, 'span', '', 'bar')
      bar.style.height = Math.round(m.count / max * 85) + '%'
      node(b, 'span', m.name[0], 'name').setAttribute('aria-hidden', 'true')
    }
    node(wrap, 'p', 'Bar height = entries. Colour = keyword tone: strained, mixed or positive. A word count, not a feeling. ◆ = AI turning point.', 'hint')
  }
  const cats = Object.entries(p.categories).sort((a, b) => b[1] - a[1]).slice(0, 6)
  if (cats.length > 1) node(wrap, 'p', cats.map(([k, v]) => k + ' ' + v).join(' · '), 'hint')
  if (p.warnings.length) {
    const list = node(wrap, 'ul', '', 'caveats')
    for (const w of p.warnings) node(list, 'li', w)
  }
}

function evidence(card, item) {
  const all = [...(item.ids || []), ...(item.counter || [])]
  if (!all.length) { node(card, 'p', 'No entry supports this directly. Treat it as a gap to check.', 'hint'); return }
  const line = node(card, 'div', '', 'line')
  for (const id of item.ids || []) button(line, 'Source ' + id, () => {
    focusMonth = null; sources(); const el = $('source' + id)
    if (!el) return
    echo.openEvidence()
    el.scrollIntoView({block: 'nearest'}); el.focus({preventScroll: true}); el.classList.add('flash')
    setTimeout(() => el.classList.remove('flash'), 1600)
  }, 'chip').setAttribute('aria-label', 'Go to source ' + id)
  const toggle = button(line, 'Show evidence (' + all.length + ')', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true'
    toggle.setAttribute('aria-expanded', String(open))
    toggle.textContent = (open ? 'Hide' : 'Show') + ' evidence (' + all.length + ')'
    quotes.hidden = !open
  }, 'ghost')
  toggle.setAttribute('aria-expanded', 'false')
  const quotes = node(card, 'div', '', 'quotes')
  quotes.hidden = true
  quotes.id = 'q' + Math.random().toString(36).slice(2)
  toggle.setAttribute('aria-controls', quotes.id)
  for (const id of all) {
    const r = byId(id)
    if (!r) continue
    const q = node(quotes, 'blockquote', '', item.counter?.includes(id) ? 'counter' : '')
    node(q, 'small', (item.counter?.includes(id) ? 'COMPLICATES · ' : 'SUPPORTS · ') + label(r) + (r.private ? ' · private' : ''))
    node(q, 'p', r.text)
  }
}

function convertToGoal(title, ids = [], linkedTileId = '', details = {}) {
  const existing = goals.find(g => g.title.toLowerCase() === title.toLowerCase())
  if (existing) { status('Goal "' + title + '" is already in your Tracker.'); return existing.id }
  const g = {
    id: uid('goal'),
    title,
    quarter: details.quarter || 'Q1: Establish a steady weekly rhythm around this priority',
    monthly: details.monthly || 'Review milestones at month end',
    weekly: details.weekly || 'Schedule one dedicated 45-minute block this week',
    cadence: details.cadence || 'Weekly Friday check-in',
    metric: details.metric || '4 completed sessions this month',
    checkIn: details.checkIn || '',
    trigger: details.trigger || 'If two weeks pass without progress, narrow the weekly step',
    progress: 0,
    status: 'Active',
    ids,
    linkedTileId,
    ...((details.fromPrivate || boardTiles.find(t => t.id === linkedTileId)?.fromPrivate) && {fromPrivate: true})
  }
  goals = [g, ...goals]
  status('Added "' + title + '" to your Goal Tracker.')
  return g.id
}

function askBox(prefill = '') {
  const chat = node(out,'div','','askComposer')
  const labelEl = node(chat, 'label', 'Ask a question or correct an assumption')
  labelEl.htmlFor = 'question'
  const q = node(chat, 'textarea', '')
  q.id = 'question'; q.maxLength = 800; q.placeholder = 'Which months drained me most, and why?'; q.value = prefill
  q.onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) run('ask', q.value) }
  button(chat, 'Ask Echo ↑', () => run('ask', q.value), 'primary')
  return q
}

const state = {
  get wrappedSlide() { return wrappedSlide }, set wrappedSlide(value) { wrappedSlide = value },
  get boardTiles() { return boardTiles }, set boardTiles(value) { boardTiles = value },
  get editingTileId() { return editingTileId }, set editingTileId(value) { editingTileId = value },
  get focusMonth() { return focusMonth }, set focusMonth(value) { focusMonth = value },
  get bookChapter() { return bookChapter }, set bookChapter(value) { bookChapter = value },
  get goals() { return goals }, set goals(value) { goals = value },
  get activities() { return activities }, set activities(value) { activities = value },
  get storyTheme() { return storyTheme }, set storyTheme(value) { storyTheme = value },
  get editingStoryIdx() { return editingStoryIdx }, set editingStoryIdx(value) { editingStoryIdx = value },
  get manual() { return manual }, set manual(value) { manual = value },
}

function render() {
  sessionLabel()
  sources()
  $('review').disabled = !rows.length || !taskRecords('review').length
  $('cloud').hidden = mode.value !== 'cloud'
  $('hostedOption').disabled = !hostedEndpoint
  $('engine').textContent = guided ? 'Prewritten walkthrough. Editing a source exits example mode.' : mode.value === 'manual' ? 'Copy a prepared prompt into your AI chat, then paste the response back.' : mode.value === 'local' ? 'Requires a browser with an installed Prompt API model. No upload.' : mode.value === 'hosted' ? 'Live Gemini analysis through Yearleaf. No key needed. Entries are sent to Google for this request only and are not stored.' : 'Live analysis with Gemini Flash using your key.'
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-current', String(page === b.dataset.page)))
  const setup = (!rows.length && page !== 'tracker') || (page === 'review' && !results.review && !manual && !failure && !active)
  echo.update({rows, page, setup, profile:overview(), mode:mode.value, included:taskRecords('review').length, busy:!!active})
  if (out.getAttribute('aria-busy')) return
  out.replaceChildren()
  if (setup) {
    if (rows.length) timeline()
    return
  }

  const headings = {
    review: 'Your year in focus', wrapped: 'Animated Year Wrapped', ask: 'Ask & challenge',
    vision: 'Vision Board Studio', book: 'Vision Book', plan: 'Experiments & Planner',
    tracker: 'Goal & Activity Tracker', pulse: 'Growth Pulse', story: 'Your shareable story'
  }
  node(out, 'small', guided ? 'GUIDED EXAMPLE · PREWRITTEN' : mode.value === 'cloud' ? 'GEMINI FLASH · LIVE' : mode.value === 'hosted' ? 'YEARLEAF AI · GEMINI · LIVE' : mode.value === 'manual' ? 'YOUR AI CHAT' : 'ON-DEVICE AI · LIVE')
  node(out, 'h2', headings[page] || 'Your review')
  if (guided) {
    node(out, 'p', 'Raipur · Product designer · 2026 · 26 fictional records · 2 private. These findings are prewritten to show the flow.', 'hint')
    button(out, hostedEndpoint ? 'Analyze this sample live with Gemini' : 'Analyze this sample live with my AI', () => { mode.value = defaultMode(); change(); run('review') })
  }

  if (page === 'review') timeline()
  if (manual && manual.task === page) return manualPanel()
  if (failure && failure.task === page) {
    const box = node(out, 'section', '', 'card failed')
    box.setAttribute('role', 'alert')
    node(box, 'h3', 'The analysis did not finish')
    node(box, 'p', failure.message)
    const line = node(box, 'div', '', 'line')
    const {task, question} = failure
    button(line, 'Try again', () => run(task, question), 'primary')
    if (mode.value !== 'manual') button(line, 'Use my AI chat instead', () => { mode.value = 'manual'; change(); run(task, question) })
  }

  if (page === 'wrapped') return renderWrapped({out, rows, guided, results, render, run, evidence, overview, timeline, label, state})
  if (page === 'vision') return renderVision({out, rows, guided, approvedInsights, uid, render, show, run, convertToGoal, sources, label, state})
  if (page === 'book') return renderBook({out, rows, guided, render, run, evidence, byId, bookChapters, state})
  if (page === 'tracker') return renderTracker({out, uid, render: () => { delete results.pulse; render() }, convertToGoal, label, state})
  if (page === 'pulse') return renderPulse({out, guided, rows, results, run, evidence, state})
  if (page === 'story') return renderStoryStudio({out, rows, results, guided, render, run, evidence, sources, stop, label, state})

  if (page === 'ask') {
    if (guided) button(out, 'Was it launches or missing support cover?', () => run('ask', 'Was it launches or missing support cover?'))
    for (const t of (results.thread || []).slice(0,-1)) {
      node(out, 'p', t.question, 'asked')
      node(out, 'p', t.answer, 'pastReply')
    }
    if (results.question) node(out, 'p', results.question, 'asked')
  }
  if (page !== 'ask' && !results[page]) button(out, ({review: 'Analyze entries', plan: guided ? 'Show prewritten plan' : 'Build my plan'})[page], () => run(page), 'primary')

  for (const item of results[page] || []) {
    const card = node(out, 'section', '', 'card animate-in')
    node(card, 'small', [item.kind && item.kind.toUpperCase(), item.month && new Date(item.month + '-01T00:00').toLocaleString('en', {month: 'short', year: 'numeric'}).toUpperCase(), item.support === 'strong' ? 'MULTIPLE SOURCES' : 'LIMITED EVIDENCE'].filter(Boolean).join(' · '), item.support)
    node(card, 'h3', item.title)
    node(card, 'p', item.body)
    if (page === 'plan' && (item.quarter || item.monthly || item.weekly)) {
      const pGrid = node(card, 'div', '', 'plan-grid')
      for (const [k, v] of [['Quarterly', item.quarter], ['Monthly', item.monthly], ['Weekly', item.weekly]]) {
        if (!v) continue
        const c = node(pGrid, 'div', '', 'plan-cell')
        node(c, 'small', k.toUpperCase()); node(c, 'span', v)
      }
      if (item.cadence || item.checkIn || item.trigger) {
        node(card, 'p', [item.cadence, item.metric, item.checkIn && 'Check-in: ' + item.checkIn, item.trigger && 'Adjust if: ' + item.trigger].filter(Boolean).join(' · '), 'hint')
      }
    }
    if (item.uncertainty) node(card, 'p', 'Could be wrong if: ' + item.uncertainty, 'hint')
    evidence(card, item)
    const actions = node(card, 'div', '', 'line')
    if (page === 'review') {
      const pinned = isApproved(item)
      button(actions, pinned ? 'Approved ✓' : 'Approve insight', () => toggleApprove(item), pinned ? 'chip pill-on' : 'chip')
      // A challenge quotes the finding, so findings derived from private entries can only be challenged with opt-in.
      if (!guided && shareable([item], rows, consent()).length) button(actions, 'Challenge this', () => { pendingQuestion = 'I disagree with "' + item.title + '" because '; show('ask'); const q = $('question'); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length) }, 'ghost')
    }
    if (page === 'plan') {
      const added = goals.some(g => g.title.toLowerCase() === item.title.toLowerCase())
      button(actions, added ? 'In Tracker ✓' : 'Add to Tracker', () => { if (!added) convertToGoal(item.title, item.ids, '', item); else show('tracker'); render() }, added ? 'chip pill-on' : 'chip')
    }
  }

  const {list: next, held} = followupsFor(results, page, consent())
  if (held) node(out, 'p', 'Suggested questions came from private entries. Tick “Include private entries” in Evidence to use them.', 'hint')
  if (next.length) {
    const box = node(out, 'div', '', 'followups')
    node(box, 'small', 'SUGGESTED QUESTIONS')
    const line = node(box, 'div', '', 'line')
    for (const q of next) button(line, q, () => run('ask', q), 'chip')
  }
  if (results[page]) {
    const line = node(out, 'div', '', 'line')
    if (page === 'review') button(line, 'Ask a follow-up', () => show('ask'))
    button(line, page === 'plan' ? 'Open Tracker →' : guided ? 'Show prewritten plan' : 'Build my plan →', () => page === 'plan' ? show('tracker') : run('plan'), 'primary')
  }
  if (page === 'ask' && !guided) {
    askBox(pendingQuestion)
    pendingQuestion = ''
  }
}

const storageName = 'yearleaf.notebook.v1'
let vault = null, snapshot = '', stored = ''
function sessionLabel() {
  $('session').textContent = guided ? 'Fictional sample' : vault ? 'Unlocked · Save before leaving' : 'Guest · Session only'
  $('erase').hidden = !vault
  $('account').textContent = vault ? 'Lock' : 'My notebook'
  $('save').hidden = !vault || guided
  $('reset').hidden = $('workspace').hidden
  $('begin').textContent = rows.length ? 'Resume review →' : 'Start my review ↗'
}
function workspace() {
  if ($('workspace').hidden) morph(true)
  sessionLabel()
}
$('home').onclick = () => {
  echo.close()
  morph(false)
  sessionLabel()
  window.scrollTo(0, 0)
}
$('begin').onclick = () => { workspace(); $('workspaceTitle').focus({preventScroll:true}) }
$('explore').onclick = () => $('demo').click()
document.querySelectorAll('.tile').forEach((tile, i) => tile.onclick = () => {
  if (rows.length && !guided) return $('demo').click()
  $('demo').click()
  const entry = $('source' + [25, 16, 18][i])
  if (entry) echo.openEvidence()
  entry?.focus()
  entry?.scrollIntoView({block: 'center'})
})
function current() {
  return JSON.stringify({privacy: PRIVACY_VERSION, rows, results, approvedInsights, boardTiles, bookChapters, goals, activities, storyTheme, draft: $('notes').value})
}
function notice(message) {
  $('notice').textContent = message
  $('notice').scrollIntoView({block: 'nearest'})
}
$('save').onclick = async () => {
  if (!vault || guided) return
  const owner = vault, data = current()
  try {
    const encrypted = await seal(owner.key, owner.salt, JSON.parse(data))
    if (owner !== vault) return
    if (localStorage.getItem(storageName) !== stored) throw Error()
    localStorage.setItem(storageName, encrypted)
    stored = encrypted
    snapshot = data
    notice('Saved on this browser. Lock when you finish.')
  } catch { notice('Save failed. Check storage space or changes in another tab.') }
}
$('erase').onclick = () => {
  if (!vault || !confirm('Permanently delete this browser’s encrypted notebook and clear the current session? This cannot be undone.')) return
  try {
    if (localStorage.getItem(storageName) !== stored) return notice('This notebook changed in another tab. Reopen it before deleting.')
    localStorage.removeItem(storageName)
    snapshot = current()
    $('account').click()
  } catch { notice('Deletion failed. Check browser storage access.') }
}
$('account').onclick = () => {
  if (vault) {
    if (!guided && current() !== snapshot && !confirm('Lock and discard unsaved changes?')) return
    stop()
    vault = null; snapshot = stored = ''
    resetWorkspaceData()
    $('key').value = $('notes').value = ''
    $('notice').textContent = ''
    status('')
    mode.value = defaultMode()
    page = 'review'
    render()
    $('home').click()
    return
  }
  try { stored = localStorage.getItem(storageName) }
  catch { return alert('Browser storage is disabled. Guest mode remains available.') }
  $('credentials').reset()
  $('authError').textContent = ''
  $('repeat').hidden = !!stored
  $('again').required = !stored
  $('pass').autocomplete = stored ? 'current-password' : 'new-password'
  $('authTitle').textContent = stored ? 'Unlock your notebook' : 'Create your notebook'
  $('authHelp').textContent = stored ? 'Unlocking replaces this session with your last save. Only available in this browser.' : 'One encrypted notebook on this browser. No recovery if you forget your passphrase or clear browser data. Use Save to keep entries, drafts and results.'
  $('unlock').textContent = stored ? 'Unlock' : 'Create notebook'
  $('auth').showModal()
  $('pass').focus()
}
$('dismiss').onclick = () => $('auth').close()
$('auth').onclose = () => $('credentials').reset()
$('credentials').onsubmit = async event => {
  event.preventDefault()
  const password = $('pass').value
  if (!stored && password !== $('again').value) { $('authError').textContent = 'Passphrases do not match.'; return }
  $('unlock').disabled = true
  $('authError').textContent = 'Working…'
  try {
    const opened = stored ? await openBook(password, stored) : await createBook(password)
    if (!$('auth').open) return
    if (stored) {
      stop()
      rows = restoreRows(opened.book.rows, annotate)
      ;({results, approvedInsights, boardTiles, bookChapters, goals} = restoreDerived(opened.book, rows))
      $('includePrivate').checked = false
      activities = opened.book.activities || []
      storyTheme = opened.book.storyTheme || 'ivory'
      sequence = Math.max(0, ...rows.map(r => r.id))
      $('notes').value = opened.book.draft || ''
      $('key').value = ''
      mode.value = defaultMode()
      guided = false; failure = null; manual = null; focusMonth = null
      status('')
    } else {
      const empty = {rows: [], results: {}, approvedInsights: [], boardTiles: [], bookChapters: [], goals: [], activities: [], storyTheme: 'ivory', draft: ''}
      const encrypted = await seal(opened.key, opened.salt, empty)
      if (!$('auth').open || localStorage.getItem(storageName)) return
      localStorage.setItem(storageName, encrypted)
      stored = encrypted
    }
    vault = {key: opened.key, salt: opened.salt}
    snapshot = stored && opened.book ? current() : JSON.stringify({rows: [], results: {}, approvedInsights: [], boardTiles: [], bookChapters: [], goals: [], activities: [], storyTheme: 'ivory', draft: ''})
    $('auth').close()
    workspace()
    page = 'review'
    render()
    notice('Notebook unlocked. Use Save to keep your work on this browser.')
  } catch { $('authError').textContent = stored ? 'Could not unlock. Check your passphrase.' : 'Could not create notebook. Check browser storage and HTTPS.' }
  finally { $('unlock').disabled = false }
}
render()
$('includePrivate').onchange = () => change()
detectHosted()
