// Offline benchmark. No notebook data or network services.
import {annotate, profile, facts} from './data.mjs'
import {performance} from 'node:perf_hooks'

for (const count of [25, 150]) {
  const notes = Array.from({length: count}, (_, i) =>
    `2026-${String(1+i%12).padStart(2,'0')}-12 Project ${i} launched after a busy week`)
  const times = []
  for (let i = 0; i < 220; i++) {
    const start = performance.now()
    const rows = annotate(notes).fresh.map((r, j) => ({...r,id:j+1}))
    if (rows.length !== count) throw Error('Unexpected record count')
    profile(rows)
    facts(rows)
    if (i >= 20) times.push(performance.now() - start)
  }
  times.sort((a,b) => a-b)
  console.log(process.version, count, 'entries, ms', {median:times[99].toFixed(3), p95:times[189].toFixed(3)})
  // Budget: profiling a full 150-entry year must stay far below one animation frame, even on a slow CI runner.
  if (times[189] > 16) throw Error(`Performance budget exceeded: p95 ${times[189].toFixed(2)} ms for ${count} entries`)
}
