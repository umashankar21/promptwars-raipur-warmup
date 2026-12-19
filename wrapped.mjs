import {finale} from './fable.mjs?v=53'
import {node, button} from './dom.mjs?v=53'

const themes = ['pine', 'apricot', 'lagoon', 'plum']
const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')

// Build the illustration from fixed geometry. Record text only enters text nodes.
function drawBloom(parent, index) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '-180 -180 360 360')
  svg.setAttribute('aria-hidden', 'true')
  const paths = [
    'M0 0 Q-78 -110 0 -169 Q78 -110 0 0Z',
    'M0 0 Q-35 -120 80 -146 Q102 -34 0 0Z',
    'M0 0 C-160 -86 84 -190 24 -135 Q-9 -102 0 0Z',
    'M0 0 Q-50 -82 -11 -164 L29 -96 Q36 -40 0 0Z'
  ]
  const petals = [18, 24, 20, 16][index]
  for (let i = 0; i < petals; i++) {
    const path = document.createElementNS(svg.namespaceURI, 'path')
    path.setAttribute('transform', 'rotate(' + 360 * i / petals + ')')
    path.setAttribute('d', paths[index])
    svg.append(path)
  }
  parent.append(svg)
}

function artwork(parent, profile, item, index) {
  const art = node(parent, 'div', '', 'recap-art')
  drawBloom(art, index)
  const stamp = node(art, 'div', '', 'recap-stamp')
  const month = profile.months.find(m => m.key === item?.month)
  const sources = new Set(item?.ids || []).size
  const value = !item ? profile.total : month ? month.name : sources
  node(stamp, 'strong', String(value))
  node(stamp, 'span', !item ? (value === 1 ? 'moment' : 'moments') :
    month ? String(profile.year) : sources === 1 ? 'source' : 'sources')
}

// A month strip links each chapter to its evidence without implying a mood or a trend.
function monthStrip(parent, profile, item) {
  if (!profile.covered) return
  const strip = node(parent, 'div', '', 'recap-months')
  const ids = new Set(item?.ids || [])
  const months = profile.months.filter(m => item ? m.ids.some(id => ids.has(id)) : m.count)
  if (!months.length) return strip.remove()
  strip.setAttribute('role', 'img')
  strip.setAttribute('aria-label', (item ? 'Cited months in ' : 'Months recorded in ') +
    profile.year + ' — ' + months.map(m => m.name).join(', '))
  for (const m of profile.months) {
    const cell = node(strip, 'span', m.name[0], months.includes(m) ? 'lit' : '')
    cell.title = m.name + ' · ' + count(m.count, 'entry').replace('entrys', 'entries')
  }
}

function navigation(stage, index, total, go) {
  const controls = node(stage, 'div', '', 'recap-controls')
  const prev = button(controls, '← Previous', () => go(index - 1))
  prev.disabled = index === 0
  const steps = node(controls, 'div', '', 'recap-steps')
  for (let i = 0; i < total; i++) {
    const step = button(steps, String(i + 1), () => go(i))
    step.setAttribute('aria-label', 'Highlight ' + (i + 1) + ' of ' + total)
    if (i === index) step.setAttribute('aria-current', 'step')
  }
  if (index < total - 1) button(controls, 'Next →', () => go(index + 1), 'primary')
  else button(controls, 'My fable ↓', () => {
    const reveal = stage.parentElement.querySelector('.finale button')
    reveal?.focus()
    reveal?.scrollIntoView({block:'center'})
  }, 'primary')
}

function gestures(stage, index, total, go) {
  const move = delta => {
    const next = index + delta
    if (next >= 0 && next < total) go(next)
  }
  stage.onkeydown = e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    move(e.key === 'ArrowRight' ? 1 : -1)
  }
  let start
  stage.ontouchstart = e => {
    start = e.touches.length === 1 && !e.target.closest('button,details,a') ? e.touches[0] : null
  }
  stage.ontouchend = e => {
    if (!start || e.touches.length) return
    const dx = e.changedTouches[0].clientX - start.clientX
    const dy = e.changedTouches[0].clientY - start.clientY
    start = null
    if (Math.abs(dx) > 55 && Math.abs(dx) > 2 * Math.abs(dy)) move(dx < 0 ? 1 : -1)
  }
}

function chapter(deck, profile, slides, index, evidence, go) {
  const item = slides[index]
  const theme = index % themes.length
  const stage = node(deck, 'section', '', 'wrapped-stage recap-page ' + themes[theme])
  stage.setAttribute('aria-label', 'Highlight ' + (index + 1) + ' of ' + slides.length)
  artwork(stage, profile, item, theme)
  const copy = node(stage, 'div', '', 'recap-copy')
  node(copy, 'small', 'HIGHLIGHT ' + (index + 1) + ' OF ' + slides.length +
    ' · ' + (item.support === 'strong' ? 'MULTIPLE SOURCES' : 'LIMITED EVIDENCE'))
  const title = node(copy, 'h3', item.title)
  title.tabIndex = -1
  node(copy, 'p', item.body)
  monthStrip(copy, profile, item)
  const proof = node(copy, 'details', '', 'recap-proof')
  node(proof, 'summary', 'Why this insight?')
  if (item.uncertainty) node(proof, 'p', item.uncertainty)
  evidence(proof, item)
  navigation(stage, index, slides.length, go)
  gestures(stage, index, slides.length, go)
  return title
}

function cover(deck, profile, guided, run) {
  const page = node(deck, 'section', '', 'recap-page pine')
  artwork(page, profile, null, 0)
  const copy = node(page, 'div', '', 'recap-copy')
  node(copy, 'small', guided ? 'FICTIONAL YEAR · PREWRITTEN' : 'YOUR RECORDS')
  node(copy, 'h3', 'What changed along the way?')
  node(copy, 'p', profile.covered ?
    'Your entries span ' + count(profile.covered, 'month') + ' in ' + profile.year + '. Explore the moments and the gaps between them.' :
    'Explore the patterns in your notes. Without dates, Echo can’t place them on a timeline.')
  monthStrip(copy, profile)
  button(copy, guided ? 'Show prewritten Wrapped' : 'Generate Year Wrapped', () => run('wrapped'), 'primary')
}

export function renderWrapped({out, rows, guided, results, run, evidence, overview, timeline, state, show}) {
  const profile = overview()
  const dedicated = results.wrapped?.length
  const slides = dedicated ? results.wrapped : guided ? [] : results.review || []
  const root = node(out, 'div', '', 'recap')
  const header = node(root, 'div', '', 'wrapped-hero recap-heading')
  node(header, 'strong', (profile.year || 'Year') + ' Wrapped')
  node(header, 'span', count(profile.total, 'moment') + (guided ? ' · Example' : ''))
  const deck = node(root, 'div', '', 'recap-deck')
  function go(index, focus = true) {
    state.wrappedSlide = index
    deck.replaceChildren()
    const title = chapter(deck, profile, slides, index, evidence, go)
    if (index === slides.length - 1) {
      finale(deck, slides, rows, evidence)
      const actions = node(deck, 'div', '', 'recap-actions')
      button(actions, 'Replay', () => go(0))
      button(actions, 'Plan my next step →', () => show('plan'), 'primary')
      button(actions, 'Choose story sources', () => show('story'))
    }
    if (focus) {
      title.focus({preventScroll:true})
      deck.scrollIntoView({block:'start', behavior:'instant'})
    }
  }
  if (slides.length) go(Math.min(state.wrappedSlide, slides.length - 1), false)
  else cover(deck, profile, guided, run)

  const actions = node(root, 'div', '', 'recap-actions')
  if (slides.length && !dedicated) button(actions, 'Generate Year Wrapped', () => run('wrapped'))
  if (!guided && slides.length) button(actions, 'Challenge a finding', () => show('ask'))
  button(actions, 'Back to insights', () => show('review'))
  timeline()
  // Keep the existing, interactive evidence filters reachable below the story.
  if (out.lastElementChild?.classList.contains('overview')) {
    const details = node(root, 'details', '', 'recap-history')
    node(details, 'summary', 'Explore your timeline and data gaps')
    details.append(out.lastElementChild)
    details.open = !!details.querySelector('.month.on')
  }
}
