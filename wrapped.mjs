import {finale} from './fable.mjs?v=51'
import {$, node, button} from './dom.mjs?v=51'

export function renderWrapped({out, rows, guided, results, render, run, evidence, overview, timeline, label, state}) {
  const p = overview()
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
    if (!guided && results.review?.length) {
      const recap = node(out,'details','','wrapped-stage')
      node(recap,'summary','Find my fable from existing insights')
      node(recap,'p','This uses your cited review without making a new AI request.')
      finale(recap,results.review,rows,evidence)
    }
    button(out, guided ? 'Show prewritten Wrapped' : 'Generate Year Wrapped', () => run('wrapped'), 'primary')
    return
  }
  const idx = Math.min(state.wrappedSlide, slides.length - 1)
  const item = slides[idx]
  const stage = node(out, 'section', '', 'wrapped-stage animate-in')
  node(stage, 'small', `HIGHLIGHT ${idx + 1} OF ${slides.length}` + (item.month ? ' · ' + item.month : '') + ' · ' + (item.support === 'strong' ? 'MULTIPLE SOURCES' : 'LIMITED EVIDENCE'))
  node(stage, 'h3', item.title)
  node(stage, 'p', item.body)
  evidence(stage, item)
  const go = next => {
    state.wrappedSlide = next
    render()
    const current = out.querySelector('.wrapped-stage h3')
    if (current) { current.tabIndex = -1; current.focus({preventScroll:true}); current.scrollIntoView({block:'center'}) }
  }
  const controls = node(stage, 'div', '', 'line wrapped-dots')
  button(controls, '← Previous', () => go((idx - 1 + slides.length) % slides.length))
  slides.forEach((_, i) => {
    const d = button(controls, String(i + 1), () => go(i), i === idx ? 'primary' : 'chip')
    d.setAttribute('aria-current', String(i === idx))
    d.setAttribute('aria-label', 'Highlight ' + (i + 1))
  })
  if (idx + 1 < slides.length) {
    button(controls, 'Next →', () => go(idx + 1))
  } else {
    finale(out, slides, rows, evidence)
  }
}
