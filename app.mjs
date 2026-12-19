import {parse, eligible, prompt, check, LIMITS, CHAPTERS, LAYOUTS, PALETTES, MOTIFS} from './core.mjs?v=35'
import {annotate, profile, leaks, growthMetrics} from './data.mjs?v=35'
import {generate} from './ai.mjs?v=35'
import {example, notes, privateIds} from './example.mjs?v=35'
import {motifArt, MOTIF_LABELS, PALETTE_LABELS, readPhotoFile} from './studio.mjs?v=35'
import {createBook, openBook, seal} from './vault.mjs?v=35'

const $ = id => document.getElementById(id)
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
      if (!rows.length || (!guided && mode.value === 'manual' && !results.review)) mode.value = 'hosted'
      render()
    }
  } catch {}
}

let rows = [], page = 'review', results = {}, active, sequence = 0, guided = false, focusMonth = null, failure = null, manual = null
let approvedInsights = [], boardTiles = [], bookChapters = [], goals = [], activities = []
let storyTheme = 'ivory', wrappedSlide = 0, bookChapter = 'reflection', editingTileId = null, editingStoryIdx = null, pendingQuestion = ''
let uidSeq = 0
const uid = prefix => prefix + '-' + (++uidSeq) + '-' + Math.random().toString(36).slice(2, 6)

function node(parent, tag, text = '', cls = '') {
  const el = document.createElement(tag)
  if (text) el.textContent = text
  if (cls) el.className = cls
  parent.append(el)
  return el
}
function button(parent, text, action, cls = '') {
  const b = node(parent, 'button', text, cls)
  b.type = 'button'
  b.onclick = action
  return b
}
function selectField(parent, options, value, ariaLabel, onChange) {
  const s = document.createElement('select')
  s.setAttribute('aria-label', ariaLabel)
  for (const [val, label] of options) {
    const o = document.createElement('option')
    o.value = val; o.textContent = label
    if (val === value) o.selected = true
    s.append(o)
  }
  s.onchange = () => onChange(s.value)
  parent.append(s)
  return s
}

function status(message) { $('status').textContent = message }
// In the guided sample every task returns prewritten text, so buttons must not claim AI.
const act = (live, what) => guided ? 'Show prewritten ' + what : live
function stop() {
  active?.abort()
  active = null
  $('cancel').hidden = true
  out.removeAttribute('aria-busy')
}
function resetWorkspaceData() {
  rows = []; results = {}; sequence = 0; guided = false; failure = null; manual = null; focusMonth = null
  approvedInsights = []; boardTiles = []; bookChapters = []; goals = []; activities = []
  storyTheme = 'ivory'; wrappedSlide = 0; bookChapter = 'reflection'; editingTileId = null; editingStoryIdx = null
}
function change() {
  stop()
  guided = false
  failure = null
  manual = null
  if (mode.value === 'sample') mode.value = defaultMode()
  results = {}
  approvedInsights = []
  status('Evidence or engine changed. Generate a fresh review.')
  render()
}

const byId = id => rows.find(r => r.id === id)
const label = r => '#' + r.id + (r.date ? ' · ' + r.date : r.month ? ' · ' + r.month : '')
const isApproved = item => approvedInsights.some(a => a.title === item.title)
function toggleApprove(item) {
  if (isApproved(item)) approvedInsights = approvedInsights.filter(a => a.title !== item.title)
  else approvedInsights = [...approvedInsights, {kind: item.kind || 'pattern', title: item.title, body: item.body, ids: item.ids || []}]
  status(isApproved(item) ? 'Insight approved for Vision Board, Book and Planner.' : 'Insight removed from approved list.')
  render()
}

function sources() {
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
    node(box, 'small', label(row) + (row.category ? ' · ' + row.category : '') + (row.ambiguous ? ' · day-first' : ''))
    node(box, 'p', row.text)
    const line = node(box, 'div', '', 'line')
    const tag = node(line, 'label', ' Private')
    const checkBox = document.createElement('input')
    checkBox.type = 'checkbox'
    checkBox.checked = row.private
    checkBox.setAttribute('aria-label', 'Private entry ' + row.id)
    tag.prepend(checkBox)
    checkBox.onchange = () => { row.private = checkBox.checked; change(); $('source' + row.id)?.querySelector('input').focus() }
    button(line, 'Remove', () => { rows = rows.filter(r => r !== row); change(); $('notes').focus() }).setAttribute('aria-label', 'Remove entry ' + row.id)
  }
}

function add(text) {
  const values = parse(text)
  const current = guided ? [] : rows
  const {fresh, duplicates} = annotate(values, current)
  if (current.length + fresh.length > LIMITS.entries || [...current, ...fresh].map(r => r.text).join('').length > LIMITS.chars)
    throw Error('Too much material. Use a smaller batch: up to 150 entries and 32,000 characters.')
  if (!fresh.length) throw Error('All ' + duplicates.length + ' entries were already added.')
  rows = current.concat(fresh.map(r => ({...r, id: ++sequence, private: false})))
  focusMonth = null
  change()
  const undated = fresh.filter(r => !r.month).length
  status(fresh.length + ' entries added' + (duplicates.length ? ', ' + duplicates.length + ' duplicates skipped' : '') + (undated ? ', ' + undated + ' without a date' : '') + '. Check privacy before analysis.')
}
$('add').onclick = () => { try { add($('notes').value); $('notes').value = '' } catch (e) { status(e.message) } }
$('file').onchange = async e => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  try {
    if (file.size > LIMITS.chars) throw Error('Choose a file under 32 KB.')
    add(await file.text())
  } catch (e) { status(e.message) }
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
    photoDataUrl: '', ids: it.ids || [], linkedGoalId: ''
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
      edited: false
    }
  })
}

$('demo').onclick = () => {
  if (rows.length && !guided && !confirm('Replace your evidence with fictional examples?')) return
  stop()
  resetWorkspaceData()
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
  if (mode.value === 'sample') { mode.value = defaultMode(); change(); $('demo').click(); return }
  if (mode.value !== 'cloud') $('key').value = ''
  change()
}
$('cancel').onclick = () => { stop(); status('Cancelled. Your evidence is unchanged.'); render() }
$('review').onclick = () => run('review')
document.querySelectorAll('nav button').forEach(b => b.onclick = () => show(b.dataset.page))

function show(next) {
  workspace()
  page = next
  render()
  if (matchMedia('(max-width:800px)').matches && rows.length) $('status').scrollIntoView({block: 'center'})
}
const previousFor = task => task === 'plan' ? [...(results.review || []), ...(results.ask || [])] : results.review
const extraFor = task => task === 'story' ? {} : {approved: approvedInsights, goals, activities}

function accept(task, reply, question) {
  if (task === 'review') { results = {}; approvedInsights = [] }
  results[task] = reply.items
  results.followups = {...results.followups, [task]: reply.followups || []}
  if (task === 'ask') {
    results.question = question
    results.thread = [...(results.thread || []), {question, answer: reply.items.map(i => i.title + ': ' + i.body).join(' ')}].slice(-3)
    results.plan = null
  }
  if (task === 'vision') syncVisionFromItems(reply.items)
  if (task === 'book') syncBookFromItems(reply.items)
  if (task === 'wrapped') wrappedSlide = 0
}

async function run(task, question = '') {
  if (!rows.length) return status('Add entries or load the example first.')
  const input = eligible(rows, task, {includePrivate: $('includePrivate').checked})
  if (!input.length) return status(task === 'story' ? 'All entries are private. No story can be created.' : 'All entries are private. Tick “Include private entries” to analyze them.')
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
  if (mode.value === 'cloud' && !key) { status('Enter your Gemini API key.'); return $('key').focus() }
  stop()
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
      : await generate({rows: input, task, question, previous: previousFor(task), history: results.thread, extra: extraFor(task), engine: {cloud: 'gemini', hosted: 'hosted', local: 'local'}[mode.value], key, endpoint: hostedEndpoint, signal: request.signal})
    if (active !== request) return
    accept(task, reply, question)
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
  const input = eligible(rows, task, {includePrivate: $('includePrivate').checked})
  const instructions = prompt(input, task, question, previousFor(task), results.thread, extraFor(task))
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
  const p = profile(rows)
  const wrap = node(out, 'section', '', 'overview')
  const facts = node(wrap, 'p', '', 'facts')
  for (const [value, text] of [[p.total, 'entries'], [p.covered + '/12', 'months'], [p.private, 'private'], [p.busiest ? p.busiest.month : '—', 'busiest']]) {
    const f = node(facts, 'span', '')
    node(f, 'strong', String(value))
    f.append(' ' + text)
  }
  if (p.year) {
    const turns = new Set((results.review || []).filter(i => i.kind === 'turning point' && i.month).map(i => i.month))
    const max = Math.max(1, ...p.months.map(m => m.count))
    const chart = node(wrap, 'div', '', 'timeline')
    chart.setAttribute('role', 'group')
    chart.setAttribute('aria-label', 'Entries per month in ' + p.year + '. Select a month to filter evidence.')
    for (const m of p.months) {
      const b = button(chart, '', () => { focusMonth = focusMonth === m.key ? null : m.key; render(); if (focusMonth) status('Evidence filtered to ' + m.name + '.'); $('m' + m.key)?.focus() }, 'month ' + m.mood + (focusMonth === m.key ? ' on' : ''))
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
    linkedTileId
  }
  goals = [g, ...goals]
  status('Added "' + title + '" to your Goal Tracker.')
  return g.id
}

function renderWrapped() {
  const p = profile(rows)
  const topCat = Object.entries(p.categories).sort((a, b) => b[1] - a[1])[0]
  const hero = node(out, 'section', '', 'wrapped-hero animate-in')
  node(hero, 'small', (p.year || 'YEAR') + ' · EDITORIAL RECAP')
  node(hero, 'h3', p.covered >= 10 ? 'A full-arc year in ' + p.total + ' moments.' : 'Your year across ' + p.total + ' captured moments.')
  node(hero, 'p', p.busiest ? `Activity peaked in ${p.busiest.month} (${p.busiest.count} entries)${p.positive.length ? `, with clearest momentum in ${p.positive.join(', ')}` : ''}.` : 'Every number below comes deterministically from your imported records.')
  const stats = node(hero, 'div', '', 'wrapped-stats')
  for (const [val, cap] of [[p.total, 'Moments logged'], [p.covered + '/12', 'Months covered'], [p.shifts.length, 'Tone shifts'], [topCat ? topCat[0] : 'Mixed', 'Primary focus']]) {
    const s = node(stats, 'div', '', 'wrapped-stat')
    node(s, 'strong', String(val))
    node(s, 'span', cap)
  }
  timeline()
  const slides = results.wrapped || []
  if (!slides.length) {
    button(out, act('Generate Year Wrapped', 'Wrapped'), () => run('wrapped'), 'primary')
    return
  }
  const idx = Math.min(wrappedSlide, slides.length - 1)
  const item = slides[idx]
  const stage = node(out, 'section', '', 'wrapped-stage animate-in')
  node(stage, 'small', `HIGHLIGHT ${idx + 1} OF ${slides.length}` + (item.month ? ' · ' + item.month : '') + ' · ' + (item.support === 'strong' ? 'MULTIPLE SOURCES' : 'LIMITED EVIDENCE'))
  node(stage, 'h3', item.title)
  node(stage, 'p', item.body)
  evidence(stage, item)
  const controls = node(stage, 'div', '', 'line wrapped-dots')
  button(controls, '← Previous', () => { wrappedSlide = (idx - 1 + slides.length) % slides.length; render() })
  slides.forEach((_, i) => {
    const d = button(controls, String(i + 1), () => { wrappedSlide = i; render() }, i === idx ? 'primary' : 'chip')
    d.setAttribute('aria-current', String(i === idx))
    d.setAttribute('aria-label', 'Highlight ' + (i + 1))
  })
  button(controls, 'Next →', () => { wrappedSlide = (idx + 1) % slides.length; render() })
}

function renderVision() {
  const bar = node(out, 'div', '', 'studio-bar')
  node(bar, 'p', `${approvedInsights.length} approved insights · ${goals.length} tracked goals feeding your board.`)
  const actions = node(bar, 'div', '', 'line')
  button(actions, act(boardTiles.length ? 'Regenerate with AI' : 'Generate Vision Board', 'board'), () => run('vision'), 'primary')
  button(actions, '+ Add tile', () => {
    const t = {id: uid('tile'), title: 'New aspiration', body: 'Describe the rhythm or outcome you want to build.', layout: 'compact', palette: 'linen', motif: 'spark', photoDataUrl: '', ids: [], linkedGoalId: ''}
    boardTiles = [t, ...boardTiles]; editingTileId = t.id; render()
  })

  if (!boardTiles.length) {
    const empty = node(out, 'div', '', 'empty')
    node(empty, 'h3', 'Curate your Vision Board Studio')
    node(empty, 'p', 'Approve insights in the Insights tab (or add tiles directly) to compose an editable editorial collage with custom illustrations, local photos and goal conversion.')
    return
  }

  const grid = node(out, 'div', '', 'collage')
  for (const tile of boardTiles) {
    const card = node(grid, 'section', '', `vtile ${tile.layout} ${tile.palette} animate-in`)
    if (tile.photoDataUrl) {
      const img = document.createElement('img')
      img.src = tile.photoDataUrl; img.alt = tile.title; img.className = 'tile-photo'
      card.append(img)
    } else {
      card.append(motifArt(tile.motif, tile.palette))
    }
    node(card, 'small', MOTIF_LABELS[tile.motif] || 'VISION TILE')
    node(card, 'h3', tile.title)
    node(card, 'p', tile.body)
    if (tile.ids?.length) {
      const cites = node(card, 'div', '', 'line')
      for (const id of tile.ids) button(cites, 'Source ' + id, () => { focusMonth = null; sources(); $('source' + id)?.scrollIntoView({block: 'nearest'}); $('source' + id)?.focus() }, 'chip')
    }

    if (editingTileId === tile.id) {
      const form = node(card, 'div', '', 'vtile-edit')
      const tInput = node(form, 'input'); tInput.value = tile.title; tInput.setAttribute('aria-label', 'Tile title')
      tInput.oninput = () => { tile.title = tInput.value }
      const bInput = node(form, 'textarea'); bInput.rows = 2; bInput.value = tile.body; bInput.setAttribute('aria-label', 'Tile caption')
      bInput.oninput = () => { tile.body = bInput.value }
      selectField(form, LAYOUTS.map(l => [l, 'Size: ' + l]), tile.layout, 'Tile size', v => { tile.layout = v; render() })
      selectField(form, PALETTES.map(p => [p, PALETTE_LABELS[p]]), tile.palette, 'Tile palette', v => { tile.palette = v; render() })
      selectField(form, MOTIFS.map(m => [m, 'Art: ' + MOTIF_LABELS[m]]), tile.motif, 'Illustration motif', v => { tile.motif = v; tile.photoDataUrl = ''; render() })
      const uploadLabel = node(form, 'label', 'Replace with photo', 'upload')
      const photoIn = document.createElement('input')
      photoIn.type = 'file'; photoIn.accept = 'image/*'; photoIn.setAttribute('aria-label', 'Upload photo for ' + tile.title)
      photoIn.onchange = async e => {
        try { tile.photoDataUrl = await readPhotoFile(e.target.files[0]); status('Photo updated locally.'); render() }
        catch (err) { status(err.message) }
      }
      uploadLabel.append(photoIn)
      if (tile.photoDataUrl) button(form, 'Use illustration instead', () => { tile.photoDataUrl = ''; render() }, 'ghost')
      button(form, 'Done editing', () => { editingTileId = null; render() }, 'primary')
    } else {
      const row = node(card, 'div', '', 'line')
      button(row, 'Edit', () => { editingTileId = tile.id; render() }, 'chip')
      if (tile.linkedGoalId && goals.some(g => g.id === tile.linkedGoalId)) {
        button(row, 'Goal linked ✓', () => show('tracker'), 'chip pill-on')
      } else {
        button(row, 'Convert to goal', () => { tile.linkedGoalId = convertToGoal(tile.title, tile.ids, tile.id); render() }, 'chip')
      }
      button(row, 'Delete', () => { boardTiles = boardTiles.filter(t => t.id !== tile.id); render() }, 'ghost')
    }
  }
}

function renderBook() {
  const bar = node(out, 'div', '', 'studio-bar')
  node(bar, 'p', 'Five connected chapters from reflection to the year ahead.')
  const actions = node(bar, 'div', '', 'line')
  button(actions, act(bookChapters.length ? 'Redraft with AI' : 'Draft Vision Book', 'book'), () => run('book'), 'primary')
  if (bookChapters.length) {
    // Built from the current chapters at click time so unsaved edits are exported and checked.
    const booklet = () => '# Yearleaf Vision Book\n\n' + bookChapters.map((c, i) => `## ${i + 1}. ${c.title}\n\n${c.body}`).join('\n\n')
    const dl = node(actions, 'a', 'Export booklet (.md)')
    dl.download = 'yearleaf-vision-book.md'
    dl.href = '#'
    dl.onclick = e => {
      const md = booklet(), found = leaks(md, rows)
      if (found.length && !confirm('The booklet contains private details (' + found.join(', ') + '). Download anyway?')) { e.preventDefault(); return }
      dl.href = 'data:text/markdown;charset=utf-8,' + encodeURIComponent(md)
    }
    // The booklet is meant to leave the device, so it gets the same private-word and contact check as the story.
    const found = leaks(booklet(), rows)
    if (found.length) {
      const warn = node(bar, 'p', 'Privacy check: the booklet mentions ' + found.join(', ') + ', which appears only in private entries or looks like contact details. Edit the chapters before sharing.', 'error')
      warn.setAttribute('role', 'alert')
    } else node(bar, 'p', 'Privacy check passed: no words unique to private entries, emails or phone numbers.', 'hint')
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
    button(tabs, names[ch.chapter] || ch.chapter, () => { bookChapter = ch.chapter; render() }, ch.chapter === bookChapter ? 'primary' : 'chip')
  }
  const activeCh = bookChapters.find(c => c.chapter === bookChapter) || bookChapters[0]
  const spread = node(out, 'section', '', 'chapter-spread animate-in')
  node(spread, 'small', (names[activeCh.chapter] || activeCh.chapter).toUpperCase() + (activeCh.edited ? ' · EDITED BY YOU' : ''))
  const titleIn = node(spread, 'input'); titleIn.value = activeCh.title; titleIn.setAttribute('aria-label', 'Chapter title')
  titleIn.oninput = () => { activeCh.title = titleIn.value; activeCh.edited = true }
  titleIn.onchange = () => render()
  const bodyIn = node(spread, 'textarea'); bodyIn.rows = 5; bodyIn.value = activeCh.body; bodyIn.setAttribute('aria-label', 'Chapter narrative')
  bodyIn.oninput = () => { activeCh.body = bodyIn.value; activeCh.edited = true }
  bodyIn.onchange = () => render()
  if (activeCh.ids?.length) evidence(spread, {ids: activeCh.ids})
  const navLine = node(spread, 'div', '', 'line')
  const idx = bookChapters.indexOf(activeCh)
  if (idx > 0) button(navLine, '← Previous chapter', () => { bookChapter = bookChapters[idx - 1].chapter; render() })
  if (idx < bookChapters.length - 1) button(navLine, 'Next chapter →', () => { bookChapter = bookChapters[idx + 1].chapter; render() }, 'primary')
}

function renderTracker() {
  const bar = node(out, 'div', '', 'studio-bar')
  node(bar, 'p', `${goals.length} active commitments · ${activities.length} logged activities.`)
  button(bar, '+ Add goal', () => { convertToGoal('New personal commitment'); render() }, 'primary')

  const list = node(out, 'div', '', 'tracker-grid')
  if (!goals.length) {
    const empty = node(list, 'div', '', 'empty')
    node(empty, 'h3', 'No commitments tracked yet')
    node(empty, 'p', 'Convert a Vision Board tile, add an experiment from Planner, or click "+ Add goal" above.')
  }
  for (const g of goals) {
    const card = node(list, 'section', '', 'goal-card animate-in')
    const head = node(card, 'div', '', 'line')
    node(head, 'h3', g.title)
    selectField(head, ['Active', 'On track', 'Adjusted', 'Completed'].map(s => [s, s]), g.status, 'Status for ' + g.title, v => { g.status = v; if (v === 'Completed') g.progress = 100; render() })
    const track = node(card, 'div', '', 'progress-track')
    const fill = node(track, 'div', '', 'progress-fill')
    fill.style.width = (g.progress || 0) + '%'
    const sliderLabel = node(card, 'label', `Progress: ${g.progress}%`)
    const range = document.createElement('input')
    range.type = 'range'; range.min = '0'; range.max = '100'; range.value = String(g.progress || 0)
    range.setAttribute('aria-label', 'Progress percentage for ' + g.title)
    range.onchange = () => { g.progress = +range.value; if (g.progress === 100) g.status = 'Completed'; render() }
    sliderLabel.append(range)
    const grid = node(card, 'div', '', 'plan-grid')
    for (const [k, v] of [['Quarterly milestone', g.quarter], ['Monthly goal', g.monthly], ['Weekly action', g.weekly]]) {
      const cell = node(grid, 'div', '', 'plan-cell')
      node(cell, 'small', k.toUpperCase())
      node(cell, 'span', v)
    }
    node(card, 'p', `Review: ${g.cadence}${g.checkIn ? ' · Next check-in ' + g.checkIn : ''} · Adjust if: ${g.trigger}`, 'hint')
    button(card, 'Delete goal', () => { goals = goals.filter(x => x.id !== g.id); render() }, 'ghost')
  }

  const logBox = node(out, 'section', '', 'card')
  node(logBox, 'h3', 'Log an activity')
  const goalSel = goals.length ? selectField(logBox, goals.map(g => [g.id, g.title]), goals[0].id, 'Choose goal', () => {}) : null
  const dateIn = node(logBox, 'input'); dateIn.type = 'date'; dateIn.value = new Date().toISOString().slice(0, 10); dateIn.setAttribute('aria-label', 'Activity date')
  const noteIn = node(logBox, 'input'); noteIn.placeholder = 'What did you complete or observe?'; noteIn.setAttribute('aria-label', 'Activity note')
  const effortIn = node(logBox, 'input'); effortIn.placeholder = 'Duration or count (e.g. 45m, 1 call)'; effortIn.setAttribute('aria-label', 'Effort or duration')
  button(logBox, 'Log activity', () => {
    if (!noteIn.value.trim()) return status('Enter an activity note.')
    activities = [{id: uid('act'), goalId: goalSel?.value || '', date: dateIn.value, note: noteIn.value.trim(), effort: effortIn.value.trim()}, ...activities]
    status('Activity logged.')
    render()
  }, 'primary')

  if (activities.length) {
    const feed = node(out, 'div', '', 'log-list')
    for (const a of activities) {
      const row = node(feed, 'div', '', 'log-item')
      const gName = goals.find(g => g.id === a.goalId)?.title
      node(row, 'span', `${a.date || 'Today'}${gName ? ' · ' + gName : ''} — ${a.note}${a.effort ? ' (' + a.effort + ')' : ''}`)
      button(row, 'Remove', () => { activities = activities.filter(x => x.id !== a.id); render() }, 'ghost')
    }
  }
}

function renderPulse() {
  const gm = growthMetrics(rows, goals, activities)
  const bar = node(out, 'div', '', 'studio-bar')
  node(bar, 'p', 'Self-comparison only: measures your change against your own earlier baseline. Never ranked against external benchmarks.')
  button(bar, act(results.pulse ? 'Refresh Growth Pulse' : 'Generate Growth Pulse', 'Growth Pulse'), () => run('pulse'), 'primary')

  const compare = node(out, 'div', '', 'pulse-compare animate-in')
  for (const [labelText, value, sub] of [
    ['H1 → H2 Consistency', `${gm.h1.activeMonths}/6 → ${gm.h2.activeMonths}/6`, `${gm.consistencyDelta >= 0 ? '+' : ''}${gm.consistencyDelta} active months in second half`],
    ['Tone Shift (H1 → H2)', `${gm.h1.keywordTone} → ${gm.h2.keywordTone}`, `${gm.toneDelta >= 0 ? '+' : ''}${gm.toneDelta} keyword-tone delta from your baseline`],
    ['Commitment Momentum', `${gm.goals.avgProgress}% avg`, `${gm.goals.completed}/${gm.goals.total} goals completed · ${gm.activities.total} activities logged`]
  ]) {
    const box = node(compare, 'div', '', 'pulse-box')
    node(box, 'small', labelText.toUpperCase())
    node(box, 'strong', value)
    node(box, 'span', sub, 'hint')
  }
  for (const item of results.pulse || []) {
    const card = node(out, 'section', '', 'card animate-in')
    node(card, 'small', 'PERSONAL GROWTH PULSE · ' + (item.support === 'strong' ? 'MULTIPLE SOURCES' : 'LIMITED EVIDENCE'), item.support)
    node(card, 'h3', item.title)
    node(card, 'p', item.body)
    if (item.uncertainty) node(card, 'p', 'Caveat: ' + item.uncertainty, 'hint')
    evidence(card, item)
  }
}

function renderStoryStudio() {
  const publicCount = eligible(rows, 'story').length
  const bar = node(out, 'div', '', 'studio-bar')
  node(bar, 'p', `${publicCount} public entries eligible. Private records and AI chat history are strictly excluded.`)
  const controls = node(bar, 'div', '', 'line')
  selectField(controls, [['ivory', 'Theme: Ivory'], ['forest', 'Theme: Forest'], ['terracotta', 'Theme: Terracotta']], storyTheme, 'Story visual theme', v => { storyTheme = v; render() })
  button(controls, act(results.story ? 'Regenerate story' : 'Create story', 'story'), () => run('story'), 'primary')
  if (!results.story) return

  const spread = node(out, 'div', '', `story-spread ${storyTheme}`)
  results.story.forEach((item, idx) => {
    const card = node(spread, 'section', '', 'story-card animate-in')
    node(card, 'small', `CHAPTER 0${idx + 1} · ` + (item.support === 'strong' ? 'MULTIPLE SOURCES' : 'LIMITED EVIDENCE'), item.support)
    if (editingStoryIdx === idx) {
      const tIn = node(card, 'input'); tIn.value = item.title; tIn.setAttribute('aria-label', 'Story section title')
      tIn.oninput = () => { item.title = tIn.value }
      const bIn = node(card, 'textarea'); bIn.rows = 4; bIn.value = item.body; bIn.setAttribute('aria-label', 'Story section body')
      bIn.oninput = () => { item.body = bIn.value }
      button(card, 'Save section', () => { editingStoryIdx = null; render() }, 'primary')
    } else {
      node(card, 'h3', item.title)
      node(card, 'p', item.body)
      const actions = node(card, 'div', '', 'line')
      button(actions, 'Edit section', () => { editingStoryIdx = idx; render() }, 'chip')
      evidence(card, item)
    }
  })

  const storyText = results.story.map(i => i.title + '\n' + i.body).join('\n\n')
  const found = leaks(storyText, rows)
  if (found.length) {
    const warn = node(out, 'p', 'Privacy check: the story mentions ' + found.join(', ') + ', which appears only in private entries or looks like contact details. Edit before sharing.', 'error')
    warn.setAttribute('role', 'alert')
  } else {
    node(out, 'p', 'Privacy check passed: no words unique to private entries, emails or phone numbers found.', 'hint')
  }
  const line = node(out, 'div', '', 'line')
  button(line, 'Copy story', async () => { try { await navigator.clipboard.writeText(storyText); status('Story copied.') } catch { status('Clipboard unavailable. Download the text instead.') } }, 'primary')
  const link = node(line, 'a', 'Download text')
  link.download = 'my-year.txt'
  link.href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(storyText)
}

function askBox(prefill = '') {
  const labelEl = node(out, 'label', 'Ask a question or correct an assumption')
  labelEl.htmlFor = 'question'
  const q = node(out, 'textarea', '')
  q.id = 'question'; q.maxLength = 800; q.placeholder = 'Which months drained me most, and why?'; q.value = prefill
  q.onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) run('ask', q.value) }
  button(out, 'Ask analyst', () => run('ask', q.value), 'primary')
  return q
}

function render() {
  sessionLabel()
  sources()
  $('cloud').hidden = mode.value !== 'cloud'
  $('hostedOption').disabled = !hostedEndpoint
  $('engine').textContent = guided ? 'Prewritten walkthrough. Editing a source exits example mode.' : mode.value === 'manual' ? 'Copy a prepared prompt into your AI chat, then paste the response back.' : mode.value === 'local' ? 'Requires a browser with an installed Prompt API model. No upload.' : mode.value === 'hosted' ? 'Live Gemini analysis through Yearleaf. No key needed. Entries are sent to Google for this request only and are not stored.' : 'Live analysis with Gemini Flash using your key.'
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-current', String(page === b.dataset.page)))
  // Keep the current tab visible when the tab row scrolls horizontally on narrow screens (no vertical page jump).
  const tabs = document.querySelector('nav[aria-label="Review sections"]'), currentTab = tabs?.querySelector('[aria-current=true]')
  if (tabs && currentTab && tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = Math.max(0, currentTab.offsetLeft - tabs.offsetLeft - 16)
  if (out.getAttribute('aria-busy')) return
  out.replaceChildren()
  if (!rows.length && page !== 'tracker') {
    const box = node(out, 'div', '', 'empty')
    node(box, 'small', '01   /   BEGIN')
    node(box, 'h2', 'Start with a few moments.')
    node(box, 'p', 'Add dated notes, a CSV or a calendar export. Yearleaf counts months, gaps and duplicates first, then the AI interprets them with citations you can open.')
    node(box, 'p', 'Meet a product designer in Raipur building a booking app for repair shops. Explore 26 fictional entries from January to December 2026, including two marked private.', 'hint')
    button(box, 'Explore a sample year →', () => $('demo').click(), 'primary')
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

  if (page === 'wrapped') return renderWrapped()
  if (page === 'vision') return renderVision()
  if (page === 'book') return renderBook()
  if (page === 'tracker') return renderTracker()
  if (page === 'pulse') return renderPulse()
  if (page === 'story') return renderStoryStudio()

  if (page === 'ask') {
    if (guided) button(out, 'Was it launches or missing support cover?', () => run('ask', 'Was it launches or missing support cover?'))
    else askBox(pendingQuestion)
    pendingQuestion = ''
    for (const t of results.thread || []) { if (t.question !== results.question) node(out, 'p', 'Earlier: ' + t.question, 'hint') }
    if (results.question) node(out, 'p', 'You asked: ' + results.question, 'asked')
  }
  if (page !== 'ask' && !results[page]) button(out, act(({review: 'Analyze entries', plan: 'Build my plan'})[page], page === 'plan' ? 'plan' : 'insights'), () => run(page), 'primary')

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
      if (!guided) button(actions, 'Challenge this', () => { pendingQuestion = 'I disagree with "' + item.title + '" because '; show('ask'); const q = $('question'); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length) }, 'ghost')
    }
    if (page === 'plan') {
      const added = goals.some(g => g.title.toLowerCase() === item.title.toLowerCase())
      button(actions, added ? 'In Tracker ✓' : 'Add to Tracker', () => { if (!added) convertToGoal(item.title, item.ids, '', item); else show('tracker'); render() }, added ? 'chip pill-on' : 'chip')
    }
  }

  const next = results.followups?.[page] || []
  if (next.length) {
    const box = node(out, 'div', '', 'followups')
    node(box, 'small', 'SUGGESTED QUESTIONS')
    const line = node(box, 'div', '', 'line')
    for (const q of next) button(line, q, () => run('ask', q), 'chip')
  }
  if (results[page]) {
    const line = node(out, 'div', '', 'line')
    if (page === 'review') button(line, 'Ask a follow-up', () => show('ask'))
    button(line, page === 'plan' ? 'Open Tracker →' : act('Build my plan →', 'plan →'), () => page === 'plan' ? show('tracker') : run('plan'), 'primary')
  }
}

const storageName = 'yearleaf.notebook.v1'
let vault = null, snapshot = '', stored = ''
function sessionLabel() {
  $('session').textContent = guided ? 'Fictional sample' : vault ? 'Unlocked · Save before leaving' : 'Guest · Session only'
  $('account').textContent = vault ? 'Lock' : 'My notebook'
  $('save').hidden = !vault || guided
  $('reset').hidden = $('workspace').hidden
  $('begin').textContent = rows.length ? 'Resume review →' : 'Start my review ↗'
}
function workspace() {
  $('landing').hidden = true
  $('workspace').hidden = false
  sessionLabel()
}
$('home').onclick = () => {
  $('workspace').hidden = true
  $('landing').hidden = false
  sessionLabel()
  window.scrollTo(0, 0)
}
$('begin').onclick = () => { workspace(); $('workspaceTitle').focus() }
$('explore').onclick = () => $('demo').click()
document.querySelectorAll('.tile').forEach((tile, i) => tile.onclick = () => {
  if (rows.length && !guided) return $('demo').click()
  $('demo').click()
  const entry = $('source' + [25, 16, 18][i])
  entry?.focus()
  entry?.scrollIntoView({block: 'center'})
})
function current() {
  return JSON.stringify({rows, results, approvedInsights, boardTiles, bookChapters, goals, activities, storyTheme, draft: $('notes').value})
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
  } catch (e) { notice(e?.name === 'QuotaExceededError' ? 'Save failed: browser storage is full. Remove some board photos and save again.' : 'Save failed. Check storage space or changes in another tab.') }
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
      const saved = Array.isArray(opened.book.rows) ? opened.book.rows : []
      const {fresh} = annotate(saved.map(r => String(r.text)), [], {dedupe: false})
      rows = saved.map((r, i) => ({...fresh[i], text: String(r.text), id: r.id, private: !!r.private}))
      results = opened.book.results || {}
      approvedInsights = opened.book.approvedInsights || []
      boardTiles = opened.book.boardTiles || []
      bookChapters = opened.book.bookChapters || []
      goals = opened.book.goals || []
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
