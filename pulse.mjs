import {$, node, button} from './dom.mjs?v=50'
import {growthMetrics} from './data.mjs?v=50'

export function renderPulse({out, guided, rows, results, run, evidence, state}) {
  const gm = growthMetrics(rows, state.goals, state.activities)
  const bar = node(out, 'div', '', 'studio-bar')
  node(bar, 'p', 'Self-comparison only: measures your change against your own earlier baseline. Never ranked against external benchmarks.')
  button(bar, guided ? 'Show prewritten Growth Pulse' : results.pulse ? 'Refresh Growth Pulse' : 'Generate Growth Pulse', () => run('pulse'), 'primary')

  const compare = node(out, 'div', '', 'pulse-compare animate-in')
  const signed = n => (n >= 0 ? '+' : '') + n
  const waiting = 'Add entries from both halves of the year to compare.'
  for (const [labelText, value, sub] of [
    ['H1 → H2 Consistency', `${gm.h1.activeMonths}/6 → ${gm.h2.activeMonths}/6`, gm.comparable ? `${signed(gm.consistencyDelta)} active months in second half` : waiting],
    ['Tone Shift (H1 → H2)', `${gm.h1.keywordTone} → ${gm.h2.keywordTone}`, gm.comparable ? `${signed(gm.toneDelta)} keyword-tone delta from your baseline` : waiting],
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
