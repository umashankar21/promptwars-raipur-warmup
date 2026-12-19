import {$, node, button} from './dom.mjs'

export function renderWrapped({out, guided, results, render, run, evidence, overview, timeline, label, state}) {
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
  const controls = node(stage, 'div', '', 'line wrapped-dots')
  button(controls, '← Previous', () => { state.wrappedSlide = (idx - 1 + slides.length) % slides.length; render() })
  slides.forEach((_, i) => {
    const d = button(controls, String(i + 1), () => { state.wrappedSlide = i; render() }, i === idx ? 'primary' : 'chip')
    d.setAttribute('aria-current', String(i === idx))
    d.setAttribute('aria-label', 'Highlight ' + (i + 1))
  })
  button(controls, 'Next →', () => { state.wrappedSlide = (idx + 1) % slides.length; render() })
}
