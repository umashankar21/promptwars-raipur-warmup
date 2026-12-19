// Yearleaf hosted analysis (Vercel Node.js function, Web Request/Response handlers).
// Holds GEMINI_API_KEY server-side. Accepts structured records only, never a free-form prompt, so it cannot act as an open Gemini proxy.
import {generate} from '../ai.mjs?v=53'
import {annotate} from '../data.mjs?v=53'
import {LIMITS} from '../core.mjs?v=53'

const TASKS = new Set(['review', 'ask', 'plan', 'story', 'wrapped', 'vision', 'book', 'pulse'])
const DEFAULT_ORIGINS = ['https://umashankar21.github.io']
const WINDOW = 60_000, PER_MINUTE = 6, PER_HOUR = 40
const hits = new Map()

const str = (v, max) => typeof v === 'string' && v.length <= max
// Visitors only ever see one of these fixed messages, never text from an exception, the provider or the model.
const PUBLIC_ERRORS = {
  timeout: ['Analysis timed out. Try again, use fewer entries, or use your AI chat.', 504],
  429: ['Gemini quota reached. Wait a minute, try fewer entries, or use your AI chat.', 429],
  auth: ['Yearleaf AI is misconfigured right now. Use your own key or your AI chat.', 502],
  busy: ['Gemini is busy or unavailable. Try again shortly, or use your AI chat.', 502],
  invalid: ['Gemini’s reply could not be verified against your entries. Try again, or use your AI chat.', 502]
}
export function publicError(error, aborted) {
  const s = error?.status
  const [message, status] = PUBLIC_ERRORS[aborted || error?.trail?.at?.(-1)?.status === 'timeout' && !Number.isInteger(s) ? 'timeout'
    : s === 429 ? 429 : s === 401 || s === 403 ? 'auth' : !Number.isInteger(s) && /^(Item \d+ |Reply )/.test(error?.message) ? 'invalid' : 'busy']
  return {message, status}
}

// Operator log for a failed analysis: allowlisted metadata only. Never user text, provider messages, prompts or keys.
export function failureLog(input, error, aborted) {
  const status = v => Number.isInteger(v) ? v : v === 'timeout' ? 'timeout' : null
  return JSON.stringify({
    event: 'analyze_failed',
    task: TASKS.has(input?.task) ? input.task : 'unknown',
    records: Array.isArray(input?.rows) ? input.rows.length : 0,
    outcome: aborted || error?.trail?.at?.(-1)?.status === 'timeout' && !Number.isInteger(error?.status) ? 'timeout'
      : Number.isInteger(error?.status) || error?.trail?.length ? 'upstream' : 'invalid_reply',
    status: status(error?.status),
    attempts: (Array.isArray(error?.trail) ? error.trail : []).slice(0, 8).map(a => ({
      model: /^[a-z0-9][a-z0-9.-]{0,60}$/i.test(a?.model) ? a.model : 'other', status: status(a?.status)}))
  })
}

function fail(message, status = 400) { throw Object.assign(Error(message), {status}) }

// Validates and rebuilds the request. Dates, categories and facts are recomputed here, not trusted from the client.
export function readBody(body) {
  if (!body || typeof body !== 'object') fail('Send a JSON object.')
  const {task, question = '', previous = [], history = [], approved = [], goals = [], activities = [], records} = body
  if (!TASKS.has(task)) fail('Unknown task.')
  if (!Array.isArray(records) || !records.length || records.length > LIMITS.entries) fail('Send 1–150 records.')
  const ids = new Set()
  for (const r of records) {
    if (!Number.isInteger(r?.id) || r.id < 1 || ids.has(r.id) || !str(r.text, 1200) || !r.text.trim()) fail('Each record needs a unique positive id and text up to 1,200 characters.')
    ids.add(r.id)
  }
  if (records.reduce((n, r) => n + r.text.length, 0) > LIMITS.chars) fail('Records exceed 32,000 characters.')
  if (!str(question, 800) || (task === 'ask' && !question.trim())) fail('Questions must be 1–800 characters.')
  if (!Array.isArray(previous) || previous.length > 10 || !previous.every(p => str(p?.title, 300) && str(p?.body, 1200))) fail('Invalid previous findings.')
  if (!Array.isArray(history) || history.length > 3 || !history.every(h => str(h?.question, 800) && str(h?.answer, 3000))) fail('Invalid conversation history.')
  if (!Array.isArray(approved) || approved.length > 10 || !approved.every(a => str(a?.title, 300) && str(a?.body, 1200))) fail('Invalid approved insights.')
  if (!Array.isArray(goals) || goals.length > 10 || !goals.every(g => str(g?.title, 240))) fail('Invalid goals context.')
  if (!Array.isArray(activities) || activities.length > 20 || !activities.every(a => str(a?.note || '', 300))) fail('Invalid activities context.')
  const {fresh} = annotate(records.map(r => r.text), [], {dedupe: false})
  const extra = task === 'story' ? {} : {
    approved,
    goals: goals.map(g => ({title: g.title, progress: Number(g.progress) || 0, status: str(g.status, 40) ? g.status : 'Active', weeklyAction: str(g.weeklyAction, 240) ? g.weeklyAction : ''})),
    activities: activities.map(a => ({date: str(a.date, 40) ? a.date : '', note: a.note || ''}))
  }
  return {task, question, history: task === 'story' ? [] : history, previous: task === 'story' ? [] : previous, extra,
    rows: records.map((r, i) => ({...fresh[i], id: r.id, private: false}))}
}

export function limited(ip, now = Date.now()) {
  const recent = (hits.get(ip) || []).filter(t => now - t < 3_600_000)
  if (recent.filter(t => now - t < WINDOW).length >= PER_MINUTE || recent.length >= PER_HOUR) return true
  recent.push(now)
  hits.set(ip, recent)
  if (hits.size > 5000) hits.delete(hits.keys().next().value)
  return false
}

function cors(request) {
  const origin = request.headers.get('origin')
  const allowed = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean).concat(DEFAULT_ORIGINS)
  const self = new URL(request.url).origin
  const ok = !origin || origin === self || allowed.includes(origin)
  return {ok, headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin',
    ...(origin && ok && origin !== self ? {'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600'} : {})}}
}
const reply = (data, status, headers) => new Response(JSON.stringify(data), {status, headers})

export function OPTIONS(request) {
  const {ok, headers} = cors(request)
  return new Response(null, {status: ok ? 204 : 403, headers})
}

export function GET(request) {
  const {ok, headers} = cors(request)
  if (!ok) return reply({error: 'Origin not allowed.'}, 403, headers)
  return reply({ok: true, configured: !!process.env.GEMINI_API_KEY}, 200, headers)
}

export async function POST(request, {fetcher = fetch, key = process.env.GEMINI_API_KEY} = {}) {
  const {ok, headers} = cors(request)
  if (!ok) return reply({error: 'Origin not allowed.'}, 403, headers)
  if (!key) return reply({error: 'Hosted AI is not configured. Use your own Gemini key or your AI chat.'}, 503, headers)
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown'
  if (limited(ip)) return reply({error: 'Too many analyses in a short time. Wait a minute, or use your own Gemini key.'}, 429, headers)
  const text = await request.text()
  if (text.length > 64_000) return reply({error: 'Request too large.'}, 413, headers)
  let input
  try { input = readBody(JSON.parse(text)) } catch (e) { return reply({error: e.status ? e.message : 'Send valid JSON.'}, 400, headers) }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 55_000)
  try {
    const out = await generate({...input, engine: 'gemini', key, model: process.env.GEMINI_MODEL, signal: controller.signal, fetcher})
    return reply(out, 200, headers)
  } catch (e) {
    console.error(failureLog(input, e, controller.signal.aborted))
    const {message, status} = publicError(e, controller.signal.aborted)
    return reply({error: message}, status, headers)
  } finally { clearTimeout(timer) }
}
