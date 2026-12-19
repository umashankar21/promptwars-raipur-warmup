// Yearleaf hosted analysis (Vercel Node.js function, Web Request/Response handlers).
// Holds GEMINI_API_KEY server-side. Accepts structured records only, never a free-form prompt, so it cannot act as an open Gemini proxy.
import {generate} from '../ai.mjs?v=33'
import {annotate} from '../data.mjs?v=33'
import {LIMITS} from '../core.mjs?v=33'

const TASKS = new Set(['review', 'ask', 'plan', 'story'])
const DEFAULT_ORIGINS = ['https://umashankar21.github.io']
const WINDOW = 60_000, PER_MINUTE = 6, PER_HOUR = 40
const hits = new Map()

const str = (v, max) => typeof v === 'string' && v.length <= max
function fail(message, status = 400) { throw Object.assign(Error(message), {status}) }

// Validates and rebuilds the request. Dates, categories and facts are recomputed here, not trusted from the client.
export function readBody(body) {
  if (!body || typeof body !== 'object') fail('Send a JSON object.')
  const {task, question = '', previous = [], history = [], records} = body
  if (!TASKS.has(task)) fail('Unknown task.')
  if (!Array.isArray(records) || !records.length || records.length > LIMITS.entries) fail('Send 1–150 records.')
  const ids = new Set()
  for (const r of records) {
    if (!Number.isInteger(r?.id) || r.id < 1 || ids.has(r.id) || !str(r.text, 1200) || !r.text.trim()) fail('Each record needs a unique positive id and text up to 1,200 characters.')
    ids.add(r.id)
  }
  if (records.reduce((n, r) => n + r.text.length, 0) > LIMITS.chars) fail('Records exceed 32,000 characters.')
  if (!str(question, 800) || (task === 'ask' && !question.trim())) fail('Questions must be 1–800 characters.')
  if (!Array.isArray(previous) || previous.length > 10 || !previous.every(p => str(p?.title, 300) && str(p?.body, 1000))) fail('Invalid previous findings.')
  if (!Array.isArray(history) || history.length > 3 || !history.every(h => str(h?.question, 800) && str(h?.answer, 3000))) fail('Invalid conversation history.')
  const {fresh} = annotate(records.map(r => r.text), [], {dedupe: false})
  return {task, question, history: task === 'story' ? [] : history, previous: task === 'story' ? [] : previous,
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
    const message = controller.signal.aborted ? 'Analysis timed out. Try fewer entries.' : String(e.message || 'Analysis failed.').replace(/AIza[\w-]+/g, '[key]')
    return reply({error: message}, /quota/.test(message) ? 429 : 502, headers)
  } finally { clearTimeout(timer) }
}
