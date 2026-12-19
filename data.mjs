// Deterministic parsing and statistics. Runs before any AI call; the model interprets these facts, never recounts them.
export const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
const FULL = ['january','february','march','april','may','june','july','august','september','october','november','december']
const monthIndex = name => name.length < 3 ? -1 : FULL.findIndex(m => m.startsWith(name.toLowerCase()))
const pad = n => String(n).padStart(2, '0')
const real = (y, m, d) => {
  if (m < 1 || m > 12 || y < 1900 || y > 2100) return false
  return !d || (d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate())
}
const result = (y, m, d, ambiguous = false, yearless = false) =>
  real(y, m, d) ? {date: d ? `${y}-${pad(m)}-${pad(d)}` : null, month: `${y}-${pad(m)}`, ambiguous, yearless} : null

// Finds the first recognisable date near the start of an entry. Day-first is assumed for ambiguous numeric dates.
export function findDate(text, fallbackYear) {
  const head = text.slice(0, 60)
  const numeric = (m, twoDigit) => {
    const [a, b] = [+m[1], +m[2]], y = twoDigit ? 2000 + +m[3] : +m[3]
    return a > 12 || b > 12 ? (a > 12 ? result(y, b, a) : result(y, a, b)) : result(y, b, a, a !== b)
  }
  // Each rule returns a date, null (try the next rule) or false (malformed: stop).
  const rules = [
    [/(?<![\d.])(\d{4})-(\d{1,2})-(\d{1,2})(?![\d.])/, m => result(+m[1], +m[2], +m[3])],
    [/\b(\d{4})(\d{2})(\d{2})(?:T\d{4,6}Z?)?\b/, m => result(+m[1], +m[2], +m[3])],
    [/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/, m => monthIndex(m[2]) < 0 ? null : result(+m[3], monthIndex(m[2]) + 1, +m[1]) || false],
    [/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/, m => monthIndex(m[1]) < 0 ? null : result(+m[3], monthIndex(m[1]) + 1, +m[2]) || false],
    [/(?<![\d.])(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?![\d.])/, m => numeric(m, false)],
    [/\b([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/, m => monthIndex(m[1]) < 0 ? null : result(+m[2], monthIndex(m[1]) + 1)],
    [/(?<![\d.])(\d{4})-(\d{2})(?![\d.-])/, m => result(+m[1], +m[2])],
    [/(?<![\d./])(\d{1,2})\/(\d{1,2})\/(\d{2})(?![\d./])/, m => numeric(m, true)],
    ...(fallbackYear ? [
      [/^\W*([A-Za-z]{3,9})\.?\s+(\d{1,2})\b/, m => monthIndex(m[1]) < 0 ? null : result(fallbackYear, monthIndex(m[1]) + 1, +m[2], false, true)],
      [/^\W*(\d{1,2})\s+([A-Za-z]{3,9})\b/, m => monthIndex(m[2]) < 0 ? null : result(fallbackYear, monthIndex(m[2]) + 1, +m[1], false, true)],
      [/^\W*([A-Za-z]{3,9})\s*[—–:·]/, m => monthIndex(m[1]) < 0 ? null : result(fallbackYear, monthIndex(m[1]) + 1, 0, false, true)]
    ] : [])
  ]
  for (const [pattern, read] of rules) {
    for (const m of head.matchAll(new RegExp(pattern.source, 'g'))) {
      const found = read(m)
      if (found === false) return null // a written month with an impossible day is malformed, not a different date
      if (found) return found
    }
  }
  return null
}

// Quote-aware delimited text parser (RFC 4180 style, any single-character delimiter).
export function table(text, delimiter) {
  const out = [[]]
  let field = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"' && !field.trim()) { quoted = true; field = '' }
    else if (c === delimiter) { out.at(-1).push(field.trim()); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      out.at(-1).push(field.trim()); field = ''; out.push([])
    } else field += c
  }
  out.at(-1).push(field.trim())
  return out.filter(r => r.some(Boolean))
}

const HEADER = /^(date|day|month|when|time|timestamp|start|title|summary|note|notes|text|entry|event|description|details|category|type|tag|tags|project|status|hours|mood|outcome|value|owner)$/i
const DATE_COL = /^(date|day|month|when|time|timestamp|start|start date|created|created at)$/i
const KIND_COL = /^(category|type|tag|tags|project|kind|area)$/i
const TEXT_COL = /^(title|summary|note|notes|text|entry|event|description|details|activity|subject|outcome)$/i

export function delimited(text) {
  const first = text.trim().split(/\r?\n/)[0]
  const delimiter = ['\t', ';', ','].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0]
  if (delimiter[1] < 2) return null
  const rows = table(text.trim(), delimiter[0])
  const header = rows[0].map(h => h.replace(/^\uFEFF/, '').trim())
  if (!header.some(h => HEADER.test(h)) || header.some(h => !h || h.length > 40 || /^\d+$/.test(h) || findDate(h))) return null
  if (rows.length > 1 && rows.slice(1).filter(r => r.length >= header.length).length < (rows.length - 1) / 2) return null
  const dateAt = header.findIndex(h => DATE_COL.test(h))
  const kindAt = header.findIndex(h => KIND_COL.test(h))
  const textAt = header.map((h, i) => TEXT_COL.test(h) ? i : -1).filter(i => i >= 0)
  return rows.slice(1).map(cells => {
    // Unquoted commas in free text create extra cells: fold them back into the last text column.
    const overflow = cells.length - header.length, at = textAt.at(-1) ?? header.length - 1
    if (overflow > 0) cells = [...cells.slice(0, at), cells.slice(at, at + overflow + 1).join(', '), ...cells.slice(at + overflow + 1)]
    const used = new Set([dateAt, kindAt, ...textAt])
    const main = textAt.map(i => cells[i]).filter(Boolean).join(' — ')
    const extra = header.map((h, i) => !used.has(i) && cells[i] ? `${h}: ${cells[i]}` : '').filter(Boolean).join('; ')
    const lead = [cells[dateAt], cells[kindAt]].filter(Boolean).join(' · ')
    const body = [main, extra].filter(Boolean).join('; ')
    return lead && body ? `${lead} — ${body}` : lead || body
  })
}

export function calendar(text) {
  const unfolded = text.replace(/\r?\n[ \t]/g, '')
  const unescape = s => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim()
  return unfolded.split(/BEGIN:VEVENT/i).slice(1).map(event => {
    const field = name => event.match(new RegExp('^' + name + '(?:;[^:\\n]*)?:(.*)$', 'mi'))?.[1]
    const start = field('DTSTART')?.match(/(\d{4})(\d{2})(\d{2})/)
    const summary = field('SUMMARY'), description = field('DESCRIPTION')
    const repeats = /^RRULE/mi.test(event) ? ' (recurring)' : ''
    const words = [summary && unescape(summary), description && unescape(description).slice(0, 240)].filter(Boolean).join(' — ')
    return [start && `${start[1]}-${start[2]}-${start[3]}`, words && 'Event — ' + words + repeats].filter(Boolean).join(' · ')
  })
}

// Journals and retrospective documents: a dated heading applies to the lines below it.
export function journal(text) {
  let heading = ''
  const out = []
  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/^\s*(?:[-*•+]|\d+[.)])\s+/, '').trim()
    if (!line || /^(-{3,}|={3,})$/.test(line)) continue
    const title = line.match(/^#{1,6}\s*(.+)$/)
    const bare = (title ? title[1] : line).trim()
    const dateOnly = bare.replace(/[:#\s]+$/, '')
    const leftover = dateOnly.replace(/\b\d{1,4}(?:st|nd|rd|th)?\b|[\s,./-]|\b(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/gi, '')
    if (dateOnly.length <= 30 && (leftover ? monthIndex(leftover) >= 0 : !!findDate(dateOnly))) {
      heading = dateOnly
      continue
    }
    if (title) {
      const dated = findDate(bare)
      heading = dated ? dated.date || dated.month : ''
      if (!dated) out.push(bare)
      continue
    }
    out.push(heading && !findDate(line, 2000) ? `${heading} — ${line}` : line)
  }
  return out
}

const CATEGORIES = [
  ['Health', /\b(doctor|dental|hospital|sick|ill|health|gym|run|ran|walk|sleep|medic|therapy|yoga|workout)/i],
  ['Money', /(₹|\$|€|£|\brs\.?\s?\d|\bexpense|\bpaid\b|\bbudget|\bsalary|\binvoice|\bfees?\b|\bcost)/i],
  ['People', /\b(family|friend|dad|mom|mum|mother|father|wife|husband|partner|kids?|team|colleague|mentor|wedding)\b/i],
  ['Learning', /\b(course|learn|read|book|workshop|research|study|interview|class|certif|talk)/i],
  ['Work', /\b(launch|release|ship|meeting|client|project|deadline|support|ticket|sprint|retro|pilot|prototype|design|review)/i]
]
export const NEGATIVE = /\b(drain\w*|exhaust\w*|worn out|tired|stress\w*|burn\w*out|overwhelm\w*|frustrat\w*|anxious|anxiety|sick|cancel\w*|late (?:shift|night|evening)s?|stayed past|missed|failed|lost|conflict|struggl\w*|sad|angry|duplicate)\b/gi
export const POSITIVE = /\b(enjoy\w*|happy|proud|grateful|celebrat\w*|finished|shipped|launched|kept|win|won|improv\w*|relax\w*|calm|clear|progress|excited|easier|great|unaided)\b/gi

export function category(text) {
  const label = text.match(/^[^—–]{0,40}?·\s*([A-Za-z][A-Za-z ]{1,24}?)\s+[—–]\s/)
  if (label) return label[1].trim()
  return CATEGORIES.find(([, re]) => re.test(text))?.[0] || 'Other'
}
export const tone = text => (text.match(POSITIVE) || []).length - (text.match(NEGATIVE) || []).length

export const fingerprint = text => text.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

// Adds date, category and tone to each record and removes exact duplicates (case and punctuation insensitive).
export function annotate(texts, existing = [], {dedupe = true} = {}) {
  const seen = new Set(existing.map(r => fingerprint(r.text)))
  const years = {}
  for (const t of [...existing.map(r => r.text), ...texts]) {
    const y = findDate(t)?.month?.slice(0, 4)
    if (y) years[y] = (years[y] || 0) + 1
  }
  const year = +dominantYear(years) || 0
  const fresh = [], duplicates = []
  for (const text of texts) {
    const key = fingerprint(text)
    if (!key && dedupe) continue
    if (dedupe && seen.has(key)) { duplicates.push(text); continue }
    seen.add(key)
    const found = findDate(text, year)
    fresh.push({text, date: found?.date || null, month: found?.month || null, ambiguous: !!found?.ambiguous, yearless: !!found?.yearless, category: category(text), tone: tone(text)})
  }
  return {fresh, duplicates}
}

// Most frequent year; ties go to the latest year (a year in review is usually the most recent one).
const dominantYear = years => Object.entries(years).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0]

// Deterministic year profile computed from exactly the rows given (callers pass privacy-filtered rows when needed).
export function profile(rows) {
  // Bucket once, preserving source order. Keep the aggregation local to this privacy selection.
  const years = Object.create(null), counts = new Map(), buckets = new Map()
  let undated = 0, ambiguous = 0, privateCount = 0
  for (const row of rows) {
    const category = row.category || 'Other'
    counts.set(category, (counts.get(category) || 0) + 1)
    if (row.private) privateCount++
    if (row.ambiguous) ambiguous++
    const key = row.month
    if (!key) { undated++; continue }
    const y = key.slice(0, 4)
    years[y] = (years[y] || 0) + 1
    let bucket = buckets.get(key)
    if (!bucket) {
      bucket = {ids: [], private: 0, score: 0}
      buckets.set(key, bucket)
    }
    bucket.ids.push(row.id)
    bucket.score += row.tone || 0
    if (row.private) bucket.private++
  }
  const categories = Object.fromEntries(counts)
  const year = dominantYear(years) || null
  const months = MONTHS.map((name, i) => {
    const key = `${year}-${pad(i + 1)}`
    const {ids, private: hidden, score} = buckets.get(key) || {ids: [], private: 0, score: 0}
    const count = ids.length
    const mood = !count ? 'none' : Math.abs(score) < (count < 3 ? 1 : 2) ? 'mixed' : score < 0 ? 'strained' : 'positive'
    return {key, name, count, ids, private: hidden, score, mood}
  })
  const covered = months.filter(m => m.count)
  const first = covered[0], last = covered.at(-1)
  const gaps = first ? months.filter(m => !m.count && m.key > first.key && m.key < last.key).map(m => m.name) : []
  const shifts = []
  for (let i = 1; i < months.length; i++) {
    const [a, b] = [months[i - 1], months[i]]
    if (a.count && b.count && Math.abs(b.score - a.score) >= 3) shifts.push({from: a.name, to: b.name, direction: b.score > a.score ? 'lifted' : 'dipped', ids: [...a.ids, ...b.ids]})
  }
  const busiest = covered.reduce((best, m) => !best || m.count > best.count ? m : best, undefined)
  const warnings = []
  if (rows.length < 8) warnings.push(`Only ${rows.length} entries. Treat patterns as tentative.`)
  if (year && covered.length < 6) warnings.push(`Entries cover ${covered.length} of 12 months in ${year}.`)
  if (gaps.length) warnings.push(`No entries in ${gaps.join(', ')}. Silence is not evidence of a quiet month.`)
  if (Object.keys(years).length > 1) warnings.push(`Entries span ${Object.keys(years).sort().join(', ')}. Timeline shows ${year}; other years are analyzed but not charted.`)
  if (undated) warnings.push(`${undated} ${undated === 1 ? 'entry has' : 'entries have'} no recognisable date.`)
  if (ambiguous) warnings.push(`${ambiguous} numeric ${ambiguous === 1 ? 'date was' : 'dates were'} read day-first.`)
  return {total: rows.length, year: year && +year, months, categories, gaps, shifts, undated, ambiguous, warnings,
    covered: covered.length, private: privateCount,
    busiest: busiest && {month: busiest.name, count: busiest.count},
    strained: months.filter(m => m.mood === 'strained').map(m => m.name),
    positive: months.filter(m => m.mood === 'positive').map(m => m.name)}
}

// Compact fact sheet handed to the model. Keyword tone is a heuristic, labelled as such.
export function facts(rows) {
  return profileFacts(profile(rows))
}

export function profileFacts(p) {
  return {
    entries: p.total, year: p.year, monthsCovered: p.covered, emptyMonthsInRange: p.gaps, undatedEntries: p.undated,
    perMonth: Object.fromEntries(p.months.filter(m => m.count).map(m => [m.name, {entries: m.count, keywordTone: m.score, ids: m.ids}])),
    categories: p.categories, keywordToneShifts: p.shifts.map(({from, to, direction}) => `${from}→${to} ${direction}`),
    caveats: p.warnings
  }
}

// Post-generation privacy check: distinctive words, numbers and contacts that appear only in private records.
const COMMON = new Set('about after again also because before being could every first great other their there these thing think those through today under until where which while would years month months week weeks entry entries again people started with that this from have were they been took went when what more some just into than then them only will your also much each like make over such very well'.split(' '))
export function leaks(output, rows) {
  const words = t => new Set(t.toLowerCase().match(/[\p{L}][\p{L}'’]{3,}|₹?\d[\d,]{2,}/gu) || [])
  const publicWords = new Set(rows.filter(r => !r.private).flatMap(r => [...words(r.text)]))
  const secret = new Set(rows.filter(r => r.private).flatMap(r => [...words(r.text)]).filter(w => !publicWords.has(w) && !COMMON.has(w)))
  const found = [...words(output)].filter(w => secret.has(w))
  const contacts = (output.match(/[\w.+-]+@[\w-]+\.[\w.]+|\+?\d[\d\s-]{8,}\d/g) || [])
    .filter(c => c.includes('@') || c.replace(/\D/g, '').length >= 10 && !/^\d{4}\s*[-–]\s*\d{4}$/.test(c))
  return [...new Set([...found, ...contacts])]
}

// Deterministic self-comparison Growth Pulse metrics: compares user's own H1 vs H2 & tracker momentum. Never invents benchmarks.
export function growthMetrics(rows, goals = [], activities = []) {
  return profileGrowth(profile(rows), goals, activities)
}

export function profileGrowth(p, goals = [], activities = []) {
  const h1 = p.months.slice(0, 6), h2 = p.months.slice(6, 12)
  const sum = (list, k) => list.reduce((s, m) => s + (m[k] || 0), 0)
  const h1Entries = sum(h1, 'count'), h2Entries = sum(h2, 'count')
  const h1Tone = sum(h1, 'score'), h2Tone = sum(h2, 'score')
  const activeMonthsH1 = h1.filter(m => m.count > 0).length
  const activeMonthsH2 = h2.filter(m => m.count > 0).length
  const topCategories = Object.entries(p.categories).sort((a, b) => b[1] - a[1]).slice(0, 4)
  const completedGoals = goals.filter(g => g.status === 'Completed' || (g.progress || 0) >= 100).length
  const avgProgress = goals.length ? Math.round(goals.reduce((s, g) => s + (Number(g.progress) || 0), 0) / goals.length) : 0
  const recentLogs = activities.slice(0, 5).length
  const olderLogs = activities.slice(5, 10).length
  return {
    year: p.year,
    totalEntries: p.total,
    monthsCovered: p.covered,
    h1: {entries: h1Entries, activeMonths: activeMonthsH1, keywordTone: h1Tone},
    h2: {entries: h2Entries, activeMonths: activeMonthsH2, keywordTone: h2Tone},
    // Deltas need entries in both halves; otherwise an empty half would read as a decline or a jump.
    comparable: h1Entries > 0 && h2Entries > 0,
    toneDelta: h1Entries > 0 && h2Entries > 0 ? h2Tone - h1Tone : null,
    consistencyDelta: h1Entries > 0 && h2Entries > 0 ? activeMonthsH2 - activeMonthsH1 : null,
    positiveMonths: p.positive,
    strainedMonths: p.strained,
    topCategories,
    goals: {total: goals.length, completed: completedGoals, avgProgress},
    activities: {total: activities.length, recent5: recentLogs, previous5: olderLogs}
  }
}
