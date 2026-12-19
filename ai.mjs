import {prompt, check, eligible, SCHEMA} from './core.mjs?v=32'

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
    429: 'Gemini quota reached (429). Wait a minute, try fewer entries, or use your AI chat.'}[response.status]
  throw Error(reason || `Gemini returned ${response.status}. Try again shortly.`)
}

async function model(key, signal, fetcher) {
  if (models.has(key)) return models.get(key)
  const {models: list = []} = await call('models?pageSize=200', key, signal, null, fetcher)
  const usable = list.filter(m => m.supportedGenerationMethods?.includes('generateContent'))
  const stable = usable.filter(m => /^models\/gemini-\d+(\.\d+)?-flash$/.test(m.name)).sort((a, b) => b.name.localeCompare(a.name, undefined, {numeric: true}))[0]
    || usable.find(m => m.name === 'models/gemini-flash-latest')
  if (!stable) throw Error('No Gemini Flash model is available for this key.')
  models.set(key, stable.name)
  return stable.name
}

export async function gemini(key, input, signal, fetcher = fetch) {
  const name = await model(key, signal, fetcher)
  const result = await call(name + ':generateContent', key, signal, {
    contents: [{role: 'user', parts: [{text: input}]}],
    generationConfig: {responseMimeType: 'application/json', responseSchema: gemSchema(SCHEMA), temperature: 0.4}
  }, fetcher)
  if (result.promptFeedback?.blockReason) throw Error('Gemini blocked this request (' + result.promptFeedback.blockReason + '). Remove sensitive entries and retry.')
  const candidate = result.candidates?.[0]
  if (candidate?.finishReason === 'SAFETY') throw Error('Gemini stopped for safety reasons. Remove sensitive entries and retry.')
  const raw = candidate?.content?.parts?.filter(p => !p.thought).map(p => p.text).join('') || ''
  if (!raw) throw Error('Gemini returned an empty answer' + (candidate?.finishReason ? ' (' + candidate.finishReason + ')' : '') + '. Try again.')
  return raw
}

async function onDevice(input, signal) {
  const api = globalThis.LanguageModel
  if (!api || await api.availability() !== 'available') throw Error('On-device AI is unavailable in this browser. Choose Gemini with your own key, or use your AI chat.')
  const session = await api.create({signal})
  try { return await session.prompt(input, {signal, responseConstraint: SCHEMA}) } finally { session.destroy() }
}

// Live analysis only. A reply that fails validation gets exactly one repair attempt with the precise reason.
export async function generate(rows, task, question, previous, key, signal, history = [], fetcher = fetch) {
  rows = eligible(rows, task)
  const input = prompt(rows, task, question, previous, history)
  const ask = text => key ? gemini(key, text, signal, fetcher) : onDevice(text, signal)
  const raw = await ask(input)
  try { return {...check(raw, rows), repaired: false} } catch (first) {
    const retry = await ask(input + '\nYour previous reply was rejected: ' + first.message + ' Return corrected JSON using only the supplied ids.')
    try { return {...check(retry, rows), repaired: true} }
    catch (second) { throw Error('The AI reply could not be verified (' + second.message + '). Try again or use fewer entries.') }
  }
}
