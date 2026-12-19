import {promptParts, check, eligible, SCHEMA} from './core.mjs?v=51'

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
  // The provider's error body is never read: it can echo the request, including user text.
  throw Object.assign(Error(reason || `Gemini is busy (${response.status}). Try again shortly.`), {status: response.status})
}

const version = name => name.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] || '0'
const byVersion = list => [...list].sort((a, b) => version(b.name).localeCompare(version(a.name), undefined, {numeric: true}))

// Candidate order: pinned model, stable Flash (newest first), the rolling alias, previews, then lite. A later candidate is used when an earlier one is retired or overloaded.
export function rankModels(list, preferred) {
  const usable = list.filter(m => m.supportedGenerationMethods?.includes('generateContent'))
  const pick = re => byVersion(usable.filter(m => re.test(m.name))).map(m => m.name)
  const stable = pick(/^models\/gemini-\d+(\.\d+)?-flash$/), preview = pick(/^models\/gemini-\d+(\.\d+)?-flash-preview/)
  const alias = usable.filter(m => m.name === 'models/gemini-flash-latest').map(m => m.name), lite = pick(/^models\/gemini-\d+(\.\d+)?-flash-lite$/)
  // Families are interleaved so that, when one capacity pool is overloaded, the hedged second and fifth attempts reach another.
  const names = [
    ...(preferred && usable.some(m => m.name === 'models/' + preferred) ? ['models/' + preferred] : []),
    ...stable.slice(0, 1), ...preview.slice(0, 1), ...stable.slice(1, 2), ...alias, ...lite.slice(0, 1),
    ...stable, ...preview, ...lite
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
const HEDGE_MS = 12_000, TOTAL_MS = 52_000, PARALLEL = 3
// Gemini 3 models take a thinking level; 2.x models take a token budget. Either is dropped if a model rejects it.
const thinking = name => +version(name) >= 3 ? {thinkingLevel: 'low'} : {thinkingBudget: 512}

async function attempt(name, key, {system, user}, signal, fetcher) {
  const body = {
    systemInstruction: {parts: [{text: system}]},
    contents: [{role: 'user', parts: [{text: user}]}],
    generationConfig: {responseMimeType: 'application/json', responseSchema: gemSchema(SCHEMA), temperature: 0.3, thinkingConfig: thinking(name)}
  }
  let result
  try { result = await call(name + ':generateContent', key, signal, body, fetcher) }
  catch (e) {
    if (e.status !== 400) throw e
    delete body.generationConfig.thinkingConfig
    result = await call(name + ':generateContent', key, signal, body, fetcher)
  }
  const final = message => Object.assign(Error(message), {final: true})
  if (result.promptFeedback?.blockReason) throw final('Gemini blocked this request (' + result.promptFeedback.blockReason + '). Remove sensitive entries and retry.')
  const candidate = result.candidates?.[0]
  if (STOPS[candidate?.finishReason]) throw final(STOPS[candidate.finishReason])
  const raw = candidate?.content?.parts?.filter(p => !p.thought).map(p => p.text).join('') || ''
  if (!raw) throw final('Gemini returned an empty answer' + (candidate?.finishReason ? ' (' + candidate.finishReason + ')' : '') + '. Try again.')
  return raw
}

// Hedged fallback within one time budget: the next candidate starts as soon as a model fails, or after
// `attemptMs` without an answer while earlier attempts keep running (at most three at once). The first
// answer wins and the rest are cancelled, so a slow model can still finish and an overloaded one never
// uses up the whole budget. A retired model (404) is dropped for this key; the winner is tried first next time.
export async function gemini(key, prompt, signal, fetcher = fetch, preferred, {attemptMs = HEDGE_MS, totalMs = TOTAL_MS, parallel = PARALLEL} = {}) {
  const list = [...await candidates(key, signal, fetcher, preferred)]
  const deadline = Date.now() + totalMs, reserve = Math.min(4000, totalMs / 10)
  const trail = [], running = new Map()
  let last, next = 0, done = false, hedge
  const stopAll = () => { for (const c of running.values()) c.abort() }
  signal?.addEventListener('abort', stopAll, {once: true})
  try {
    return await new Promise((resolve, reject) => {
      const finish = (settle, value) => {
        if (done) return
        done = true
        clearTimeout(hedge); clearTimeout(overall)
        stopAll()
        settle(value)
      }
      const fail = error => finish(reject, Object.assign(error, {trail}))
      const overall = setTimeout(() => {
        for (const name of running.keys()) trail.push({model: name.replace('models/', ''), status: 'timeout'})
        fail(Error('Gemini took too long to answer. Try again or use fewer entries.'))
      }, totalMs)
      const launch = () => {
        clearTimeout(hedge)
        if (done) return
        if (next >= list.length || deadline - Date.now() < reserve) {
          if (!running.size) fail(last || Error('No Gemini model answered in time. Try again shortly.'))
          return
        }
        if (running.size >= parallel) {
          // Rolling window: the oldest attempt has had `parallel` × attemptMs; cancel it to make room.
          const [oldest, control] = running.entries().next().value
          running.delete(oldest)
          control.abort()
          trail.push({model: oldest.replace('models/', ''), status: 'timeout'})
        }
        const name = list[next++], control = new AbortController()
        running.set(name, control)
        attempt(name, key, prompt, control.signal, fetcher).then(raw => {
          running.delete(name)
          if (!preferred && models.has(key)) models.set(key, [name, ...models.get(key).filter(m => m !== name)])
          finish(resolve, Object.assign(new String(raw), {model: name.replace('models/', '')}))
        }, e => {
          running.delete(name)
          if (done) return
          if (signal?.aborted) return finish(reject, e)
          if (control.signal.aborted) return
          // 400 after the no-thinking retry is usually one model rejecting the config; a bad key still fails everywhere.
          if (e.final || (!FALLBACK.has(e.status) && e.status !== 400)) return fail(e)
          if (e.status === 404) models.set(key, models.get(key).filter(m => m !== name))
          trail.push({model: name.replace('models/', ''), status: e.status})
          last = e
          launch()
        })
        hedge = setTimeout(launch, Math.max(0, Math.min(attemptMs, deadline - Date.now() - reserve)))
      }
      launch()
    })
  } finally { signal?.removeEventListener('abort', stopAll) }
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
  return {...check(JSON.stringify(data), rows), repaired: !!data.repaired, ...(typeof data.model === 'string' ? {model: data.model.slice(0, 60)} : {})}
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
  const model = raw?.model
  try { return {...check(String(raw), rows), repaired: false, ...(model ? {model} : {})} } catch (first) {
    const retry = await ask({...parts, user: parts.user + '\nYour previous reply was rejected: ' + first.message + ' Return corrected JSON using only the supplied ids.'})
    try { return {...check(String(retry), rows), repaired: true, ...(retry?.model ? {model: retry.model} : {})} }
    catch (second) { throw Error('The AI reply could not be verified (' + second.message + '). Try again or use fewer entries.') }
  }
}
