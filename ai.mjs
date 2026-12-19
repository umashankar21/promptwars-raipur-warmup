import {promptParts, check, eligible, SCHEMA} from './core.mjs?v=41'

const API = 'https://generativelanguage.googleapis.com/v1beta/'
const models = new Map()
export function clearModelCache() { models.clear() }

// Gemini's responseSchema uses an OpenAPI subset with upper-case type names.
const gemSchema = s => Object.fromEntries(Object.entries(s).map(([k, v]) =>
  [k, k === 'type' ? v.toUpperCase() : k === 'properties' ? Object.fromEntries(Object.entries(v).map(([p, d]) => [p, gemSchema(d)])) : k === 'items' ? gemSchema(v) : v]))

async function call(path, key, signal, body, fetcher) {
  const response = await fetcher(API + path, {method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), signal, redirect: 'error',
    headers: {'x-goog-api-key': key, 'Content-Type': 'application/json'}})
  if (response.ok) return response.json()
  const reason = {400: 'Gemini rejected the request (400). Check the key is a Gemini API key.', 401: 'Gemini rejected the key (401).', 403: 'This key cannot use Gemini (403). Check API restrictions.',
    404: 'The selected Gemini model is unavailable (404).', 429: 'Gemini quota reached (429). Wait a minute, try fewer entries, or use your AI chat.'}[response.status]
  throw Object.assign(Error(reason || `Gemini is busy (${response.status}). Try again shortly.`), {status: response.status})
}

const version = name => name.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] || '0'
const byVersion = list => [...list].sort((a, b) => version(b.name).localeCompare(version(a.name), undefined, {numeric: true}))

// Candidate order: pinned model, stable Flash (newest first), the rolling alias, previews, then lite. A later candidate is used when an earlier one is retired or overloaded.
export function rankModels(list, preferred) {
  const usable = list.filter(m => m.supportedGenerationMethods?.includes('generateContent'))
  const names = [
    ...(preferred && usable.some(m => m.name === 'models/' + preferred) ? ['models/' + preferred] : []),
    ...byVersion(usable.filter(m => /^models\/gemini-\d+(\.\d+)?-flash$/.test(m.name))).map(m => m.name),
    ...usable.filter(m => m.name === 'models/gemini-flash-latest').map(m => m.name),
    ...byVersion(usable.filter(m => /^models\/gemini-\d+(\.\d+)?-flash-preview/.test(m.name))).map(m => m.name),
    ...byVersion(usable.filter(m => /^models\/gemini-\d+(\.\d+)?-flash-lite$/.test(m.name))).map(m => m.name)
  ]
  const ranked = [...new Set(names)]
  if (!ranked.length) throw Error('No Gemini Flash model is available for this key.')
  return ranked
}
export const pickModel = (list, preferred) => rankModels(list, preferred)[0]

async function candidates(key, signal, fetcher, preferred) {
  if (!models.has(key)) {
    const {models: list = []} = await call('models?pageSize=200', key, signal, null, fetcher)
    models.set(key, rankModels(list, preferred))
  }
  return models.get(key)
}

const STOPS = {SAFETY: 'Gemini stopped for safety reasons. Remove sensitive entries and retry.', RECITATION: 'Gemini stopped to avoid quoting a source. Try again.',
  MAX_TOKENS: 'The answer was cut off before it finished. Try fewer entries or a narrower question.', PROHIBITED_CONTENT: 'Gemini declined this content. Remove sensitive entries and retry.'}
const FALLBACK = new Set([404, 429, 500, 502, 503, 504])
const ATTEMPTS = 3

// Tries up to three candidate models. A model that is retired (404) is dropped for this key; an overloaded one is skipped for this call.
export async function gemini(key, {system, user}, signal, fetcher = fetch, preferred) {
  const list = await candidates(key, signal, fetcher, preferred)
  let last
  for (const name of list.slice(0, ATTEMPTS)) {
    const body = {
      systemInstruction: {parts: [{text: system}]},
      contents: [{role: 'user', parts: [{text: user}]}],
      generationConfig: {responseMimeType: 'application/json', responseSchema: gemSchema(SCHEMA), temperature: 0.3, thinkingConfig: {thinkingBudget: 512}}
    }
    let result
    try {
      try { result = await call(name + ':generateContent', key, signal, body, fetcher) }
      catch (e) {
        // Some models reject a thinking budget; retry the same model once without it.
        if (e.status !== 400) throw e
        delete body.generationConfig.thinkingConfig
        result = await call(name + ':generateContent', key, signal, body, fetcher)
      }
    } catch (e) {
      if (!FALLBACK.has(e.status) || signal?.aborted) throw e
      if (e.status === 404) models.set(key, models.get(key).filter(m => m !== name))
      last = e
      continue
    }
    if (result.promptFeedback?.blockReason) throw Error('Gemini blocked this request (' + result.promptFeedback.blockReason + '). Remove sensitive entries and retry.')
    const candidate = result.candidates?.[0]
    if (STOPS[candidate?.finishReason]) throw Error(STOPS[candidate.finishReason])
    const raw = candidate?.content?.parts?.filter(p => !p.thought).map(p => p.text).join('') || ''
    if (!raw) throw Error('Gemini returned an empty answer' + (candidate?.finishReason ? ' (' + candidate.finishReason + ')' : '') + '. Try again.')
    return raw
  }
  throw last || Error('No Gemini model is available for this key.')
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
  if (!rows.length) throw Error('No eligible entries.')
  if (task === 'story') { previous = []; history = []; extra = {}; question = '' }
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
