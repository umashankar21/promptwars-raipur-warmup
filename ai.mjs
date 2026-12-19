import {promptParts, check, eligible, SCHEMA} from './core.mjs?v=34'

const API = 'https://generativelanguage.googleapis.com/v1beta/'
const models = new Map()

// Gemini's responseSchema uses an OpenAPI subset with upper-case type names.
const gemSchema = s => Object.fromEntries(Object.entries(s).map(([k, v]) =>
  [k, k === 'type' ? v.toUpperCase() : k === 'properties' ? Object.fromEntries(Object.entries(v).map(([p, d]) => [p, gemSchema(d)])) : k === 'items' ? gemSchema(v) : v]))

async function call(path, key, signal, body, fetcher) {
  const response = await fetcher(API + path, {method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), signal, redirect: 'error',
    headers: {'x-goog-api-key': key, 'Content-Type': 'application/json'}})
  if (response.ok) return response.json()
  const reason = {400: 'Gemini rejected the request (400). Check the key is a Gemini API key.', 401: 'Gemini rejected the key (401).', 403: 'This key cannot use Gemini (403). Check API restrictions.',
    404: 'The selected Gemini model is unavailable (404).', 429: 'Gemini quota reached (429). Wait a minute, try fewer entries, or use your AI chat.'}[response.status]
  throw Error(reason || `Gemini returned ${response.status}. Try again shortly.`)
}

const version = name => name.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] || '0'
const newest = list => [...list].sort((a, b) => version(b.name).localeCompare(version(a.name), undefined, {numeric: true}))[0]

// Prefers the newest stable Flash, then the rolling alias, then preview and lite variants. Cached per key.
export function pickModel(list, preferred) {
  const usable = list.filter(m => m.supportedGenerationMethods?.includes('generateContent'))
  if (preferred && usable.some(m => m.name === 'models/' + preferred)) return 'models/' + preferred
  const choice = newest(usable.filter(m => /^models\/gemini-\d+(\.\d+)?-flash$/.test(m.name)))
    || usable.find(m => m.name === 'models/gemini-flash-latest')
    || newest(usable.filter(m => /^models\/gemini-\d+(\.\d+)?-flash-preview/.test(m.name)))
    || newest(usable.filter(m => /^models\/gemini-\d+(\.\d+)?-flash-lite$/.test(m.name)))
  if (!choice) throw Error('No Gemini Flash model is available for this key.')
  return choice.name ?? choice
}

async function model(key, signal, fetcher, preferred) {
  if (models.has(key)) return models.get(key)
  const {models: list = []} = await call('models?pageSize=200', key, signal, null, fetcher)
  const name = pickModel(list, preferred)
  models.set(key, name)
  return name
}

const STOPS = {SAFETY: 'Gemini stopped for safety reasons. Remove sensitive entries and retry.', RECITATION: 'Gemini stopped to avoid quoting a source. Try again.',
  MAX_TOKENS: 'The answer was cut off before it finished. Try fewer entries or a narrower question.', PROHIBITED_CONTENT: 'Gemini declined this content. Remove sensitive entries and retry.'}

export async function gemini(key, {system, user}, signal, fetcher = fetch, preferred) {
  const name = await model(key, signal, fetcher, preferred)
  const result = await call(name + ':generateContent', key, signal, {
    systemInstruction: {parts: [{text: system}]},
    contents: [{role: 'user', parts: [{text: user}]}],
    generationConfig: {responseMimeType: 'application/json', responseSchema: gemSchema(SCHEMA), temperature: 0.3}
  }, fetcher)
  if (result.promptFeedback?.blockReason) throw Error('Gemini blocked this request (' + result.promptFeedback.blockReason + '). Remove sensitive entries and retry.')
  const candidate = result.candidates?.[0]
  if (STOPS[candidate?.finishReason]) throw Error(STOPS[candidate.finishReason])
  const raw = candidate?.content?.parts?.filter(p => !p.thought).map(p => p.text).join('') || ''
  if (!raw) throw Error('Gemini returned an empty answer' + (candidate?.finishReason ? ' (' + candidate.finishReason + ')' : '') + '. Try again.')
  return raw
}

async function onDevice({system, user}, signal) {
  const api = globalThis.LanguageModel
  if (!api || await api.availability() !== 'available') throw Error('On-device AI is unavailable in this browser. Choose another engine, or use your AI chat.')
  const session = await api.create({signal, initialPrompts: [{role: 'system', content: system}]})
  try { return await session.prompt(user, {signal, responseConstraint: SCHEMA}) } finally { session.destroy() }
}

// Hosted engine: the server holds the key, rebuilds the prompt itself and validates; the browser validates again.
async function hosted(endpoint, rows, task, question, previous, history, extra, signal, fetcher) {
  const response = await fetcher(endpoint, {method: 'POST', signal, headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({task, question, history, previous: (previous || []).map(({kind, title, body}) => ({kind, title, body})),
      ...(task === 'story' ? {} : {
        approved: (extra.approved || []).slice(0, 8).map(({kind, title, body}) => ({kind, title, body})),
        goals: (extra.goals || []).slice(0, 8).map(({title, progress, status, weeklyAction}) => ({title, progress, status, weeklyAction})),
        activities: (extra.activities || []).slice(0, 12).map(({date, note}) => ({date, note}))
      }),
      records: rows.map(({id, text}) => ({id, text}))})})
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw Error(data.error || `Yearleaf AI returned ${response.status}. Try again or use another engine.`)
  return {...check(JSON.stringify(data), rows), repaired: !!data.repaired}
}

// Live analysis only: never substitutes prewritten text. A reply that fails validation gets exactly one repair attempt.
export async function generate({rows, task, question = '', previous, history = [], extra = {}, engine, key, endpoint, model: preferred, includePrivate = true, signal, fetcher = fetch}) {
  rows = eligible(rows, task, {includePrivate})
  if (engine === 'hosted') return hosted(endpoint, rows, task, question, previous, history, extra, signal, fetcher)
  const parts = promptParts(rows, task, question, previous, history, extra)
  const ask = p => engine === 'gemini' ? gemini(key, p, signal, fetcher, preferred) : onDevice(p, signal)
  const raw = await ask(parts)
  try { return {...check(raw, rows), repaired: false} } catch (first) {
    const retry = await ask({...parts, user: parts.user + '\nYour previous reply was rejected: ' + first.message + ' Return corrected JSON using only the supplied ids.'})
    try { return {...check(retry, rows), repaired: true} }
    catch (second) { throw Error('The AI reply could not be verified (' + second.message + '). Try again or use fewer entries.') }
  }
}
