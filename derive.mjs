// Pure transforms from AI replies to workspace state. No DOM, no globals: app.mjs owns state,
// these functions decide its shape, so privacy markers and defaults are tested in one place.
import {CHAPTERS, PALETTES, MOTIFS} from './core.mjs?v=53'

const CHAPTER_TITLES = {reflection: 'Reflection', lessons: 'Lessons', aspirations: 'Aspirations', priorities: 'Priorities', ahead: 'The Year Ahead'}
const LAYOUT_CYCLE = ['hero', 'tall', 'wide', 'compact']
const privateFlag = on => on ? {fromPrivate: true} : {}

export const citedIds = items => [...new Set((items || []).flatMap(i => [...(i.ids || []), ...(i.counter || [])]))]

export function tilesFrom(items, uid) {
  return (items || []).map((it, i) => ({
    id: uid('tile'), title: it.title, body: it.body,
    layout: it.layout || LAYOUT_CYCLE[i % LAYOUT_CYCLE.length],
    palette: it.palette || PALETTES[i % PALETTES.length],
    motif: it.motif || MOTIFS[i % MOTIFS.length],
    photoDataUrl: '', ids: it.ids || [], linkedGoalId: '', ...privateFlag(it.fromPrivate)
  }))
}

export function chaptersFrom(items) {
  const list = items || []
  return CHAPTERS.map((chapter, i) => {
    const found = list.find(it => it.chapter === chapter) || list[i]
    return {chapter, title: found?.title || CHAPTER_TITLES[chapter], body: found?.body || '', ids: found?.ids || [], ...privateFlag(found?.fromPrivate), edited: false}
  })
}

// Keeps the last three turns: enough context for a follow-up without resending the whole chat.
export function appendTurn(thread, question, items, fromPrivate) {
  const answer = items.map(i => i.title + ': ' + i.body).join(' ')
  return [...(thread || []), {question, answer, ids: citedIds(items), ...privateFlag(fromPrivate)}].slice(-3)
}

// Vision uses only entries behind approved insights and goals, unless the guided sample is open.
export function visionRecords(records, picks, guided) {
  if (guided) return records
  const selected = new Set(picks.flatMap(item => item.ids || []))
  return records.filter(r => selected.has(r.id))
}

export const EMPTY_BOOK = Object.freeze({rows: [], results: {}, approvedInsights: [], boardTiles: [], bookChapters: [], goals: [], activities: [], storyTheme: 'ivory', draft: ''})

export const GOAL_DEFAULTS = {
  quarter: 'Q1: Establish a steady weekly rhythm around this priority',
  monthly: 'Review milestones at month end',
  weekly: 'Schedule one dedicated 45-minute block this week',
  cadence: 'Weekly Friday check-in',
  metric: '4 completed sessions this month',
  checkIn: '',
  trigger: 'If two weeks pass without progress, narrow the weekly step'
}

const titleKey = title => title.trim().toLowerCase()
export const findGoal = (goals, title) => goals.find(g => titleKey(g.title) === titleKey(title))

export function newGoal({title, ids = [], linkedTileId = '', details = {}, fromPrivate = false}, uid) {
  const filled = Object.fromEntries(Object.entries(GOAL_DEFAULTS).map(([k, v]) => [k, details[k] || v]))
  return {id: uid('goal'), title, ...filled, progress: 0, status: 'Active', ids, linkedTileId, ...privateFlag(fromPrivate || details.fromPrivate)}
}
