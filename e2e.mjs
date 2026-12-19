// Browser journey test without dependencies: static server + headless Chrome over the DevTools protocol.
// Run: node e2e.mjs   (CHROME=/path/to/chrome, SHOTS=dir for screenshots, BASE=deployed URL to test a live site)
import {createServer} from 'node:http'
import {existsSync} from 'node:fs'
import {readFile, mkdtemp, rm, writeFile} from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join, extname, dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

const root = dirname(fileURLToPath(import.meta.url))
const chromePath = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => existsSync(p))
const types = {'.html': 'text/html', '.mjs': 'text/javascript', '.css': 'text/css'}
// The real hosted endpoint runs locally against a mocked Gemini API. No key or network call to Google is involved.
process.env.GEMINI_API_KEY = 'e2e-placeholder-not-a-key'
const api = await import('./api/analyze.js')
const sentToGemini = []
const fakeGemini = async (url, options) => {
  if (url.includes('/models?')) return Response.json({models: [{name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent']}]})
  const user = JSON.parse(options.body).contents[0].parts[0].text
  sentToGemini.push(user)
  const ids = JSON.parse(user).records.map(r => r.id)
  return Response.json({candidates: [{content: {parts: [{text: JSON.stringify({items: [{kind: 'pattern', title: 'Hosted live finding', body: 'Generated through the hosted endpoint.', ids: ids.slice(0, 2), support: 'strong'}], followups: ['What changed in July?']})}]}}]})
}
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (path === '/api/analyze') {
    const chunks = []
    for await (const c of req) chunks.push(c)
    const request = new Request('http://' + req.headers.host + req.url, {method: req.method, headers: req.headers, body: ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : Buffer.concat(chunks)})
    const response = await (req.method === 'POST' ? api.POST(request, {fetcher: fakeGemini, key: 'e2e-placeholder'}) : req.method === 'OPTIONS' ? api.OPTIONS(request) : api.GET(request))
    res.writeHead(response.status, Object.fromEntries(response.headers)).end(Buffer.from(await response.arrayBuffer()))
    return
  }
  const file = join(root, path === '/' ? 'index.html' : path)
  if (!file.startsWith(root) || !types[extname(file)]) return res.writeHead(404).end()
  try { res.writeHead(200, {'Content-Type': types[extname(file)]}).end(await readFile(file)) } catch { res.writeHead(404).end() }
}).listen(0, '127.0.0.1')
await new Promise(r => server.once('listening', r))
const url = process.env.BASE || `http://127.0.0.1:${server.address().port}/`

const profileDir = await mkdtemp(join(tmpdir(), 'yearleaf-e2e-'))
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profileDir}`, 'about:blank'], {stdio: ['ignore', 'ignore', 'pipe']})
const endpoint = await new Promise((resolve, reject) => {
  let log = ''
  chrome.stderr.on('data', d => { log += d; const m = log.match(/ws:\/\/\S+/); if (m) resolve(m[0]) })
  chrome.on('exit', () => reject(Error('Chrome exited: ' + log)))
  setTimeout(() => reject(Error('Chrome did not start')), 15000)
})
const ws = new WebSocket(endpoint)
await new Promise(r => ws.addEventListener('open', r, {once: true}))
let seq = 0
const pending = new Map(), errors = []
ws.addEventListener('message', ({data}) => {
  const msg = JSON.parse(data)
  if (msg.id && pending.has(msg.id)) { const {resolve, reject} = pending.get(msg.id); pending.delete(msg.id); msg.error ? reject(Error(msg.error.message)) : resolve(msg.result) }
  if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text)
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args.map(a => a.value).join(' '))
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error' && !/favicon/.test(msg.params.entry.url || '')) errors.push(msg.params.entry.text)
})
let session
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq
  pending.set(id, {resolve, reject})
  ws.send(JSON.stringify({id, method, params, ...(session && !method.startsWith('Target.') ? {sessionId: session} : {})}))
})
const {targetId} = await send('Target.createTarget', {url: 'about:blank'})
session = (await send('Target.attachToTarget', {targetId, flatten: true})).sessionId
await Promise.all(['Runtime.enable', 'Page.enable', 'Log.enable'].map(m => send(m)))
const viewport = (width, height, mobile = false) => send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile})
const js = async expression => {
  const {result, exceptionDetails} = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true})
  if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text)
  return result.value
}
const until = async (expression, label, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 50))) if (await js(expression)) return
  throw Error('Timed out waiting for: ' + label)
}
const key = (k, code = k, keyCode) => Promise.all(['keyDown', 'keyUp'].map(type => send('Input.dispatchKeyEvent', {type, key: k, code, windowsVirtualKeyCode: keyCode, ...(k === 'Enter' && type === 'keyDown' ? {text: '\r'} : {})})))
const shot = async name => { if (process.env.SHOTS) await writeFile(join(process.env.SHOTS, name + '.png'), Buffer.from((await send('Page.captureScreenshot')).data, 'base64')) }
const click = selector => js(`document.querySelector(${JSON.stringify(selector)}).click()`)
const text = selector => js(`document.querySelector(${JSON.stringify(selector)})?.textContent || ''`)
const buttonText = t => js(`(()=>{const b=[...document.querySelectorAll('#output button')].find(b=>b.textContent.includes(${JSON.stringify(t)}));if(!b)throw Error('No button: '+${JSON.stringify(t)});b.click()})()`)
const setMode = v => js(`(()=>{const m=document.getElementById('mode');m.value=${JSON.stringify(v)};m.dispatchEvent(new Event('change'))})()`)
const paste = value => js(`(()=>{document.getElementById('reply').value=${JSON.stringify(value)};[...document.querySelectorAll('#output button')].find(b=>b.textContent==='Check and display').click()})()`)
const noOverflow = () => js('document.documentElement.scrollWidth <= innerWidth')

const steps = []
const step = async (name, fn) => { await fn(); steps.push(name); console.log('✔', name) }
let exitCode = 0
try {
  await viewport(1280, 900)
  await send('Page.navigate', {url})
  await until(`document.readyState==='complete' && document.querySelector('#begin')?.textContent.includes('Start')`, 'landing')
  await js('window.confirm=()=>true')

  await step('landing renders hero, recap tiles and no horizontal overflow', async () => {
    assert.match(await text('h1'), /Your year/)
    assert.equal(await js(`document.querySelectorAll('.tile').length`), 3)
    assert.ok(await noOverflow())
    await shot('1-landing')
  })
  await step('Echo reuses the cover mesh and follows the selected reflection', async () => {
    await click('#begin')
    assert.equal(await js("document.querySelectorAll('#echoSlot #yearweave').length"), 1)
    await click('[data-lens=hard]')
    assert.equal(await js('document.activeElement.id'), 'notes')
    await js("document.getElementById('notes').value='2026-03-02 Heavy workload'")
    await click('#add')
    assert.match(await text('#lead'), /breathing room/)
    assert.ok(await js("document.getElementById('library').open&&getComputedStyle(document.getElementById('library')).position!=='fixed'"), 'evidence opens inline after the first memory')
    await click('#source1 input')
    assert.ok(await js("document.getElementById('startAnalysis').disabled"))
    assert.equal(await text('#lastMemory'), '')
    await click('#library > summary')
    await click('#toolsBtn')
    await key('Escape','Escape',27)
    await until("!document.getElementById('tools').open", 'close drawer')
    await click('#reset')
    await click('#home')
  })
  await step('sample is explorable immediately with a 12-month timeline and typed insights', async () => {
    await click('#explore')
    await until(`document.querySelectorAll('#sources .source').length===26`, 'sample rows')
    assert.equal(await js(`document.querySelectorAll('.timeline .month').length`), 12)
    assert.equal(await js(`document.querySelectorAll('#output .card').length`), 3)
    assert.match(await js(`document.getElementById('m2026-07').getAttribute('aria-label')`), /AI turning point/)
    assert.match(await text('#output'), /PREWRITTEN/)
    assert.match(await text('.facts'), /26 entries.*12\/12 months.*2 private/)
    await shot('2-insights')
  })
  await step('selecting a month filters evidence and Show all restores it', async () => {
    await click('#m2026-03')
    await until(`document.querySelectorAll('#sources .source').length===4`, 'March filter')
    assert.equal(await js(`document.getElementById('m2026-03').getAttribute('aria-pressed')`), 'true')
    assert.ok(await js("document.getElementById('library').open"))
    await click('#library > summary')
    assert.equal(await js('document.activeElement.id'), 'm2026-03')
    await click('#sourcesBtn')
    assert.ok(await js("document.getElementById('library').open"))
    await js(`[...document.querySelectorAll('#sources button')].find(b=>b.textContent==='Show all').click()`)
    await until(`document.querySelectorAll('#sources .source').length===26`, 'filter cleared')
    await click('#library > summary')
  })
  await step('evidence disclosure shows the cited entries inline', async () => {
    await js(`document.querySelector('#output .card button[aria-expanded]').click()`)
    assert.equal(await js(`document.querySelector('#output .card button[aria-expanded]').getAttribute('aria-expanded')`), 'true')
    assert.equal(await js(`document.querySelectorAll('#output .card:first-of-type blockquote, #output .card blockquote:not([hidden] *)').length>=4`), true)
    await js(`[...document.querySelectorAll('#output .chip')].find(b=>b.textContent==='Source 6').click()`)
    assert.equal(await js('document.activeElement.id'), 'source6')
  })
  await step('guided story is labelled prewritten and passes the private-word check', async () => {
    await js(`document.querySelector('nav [data-page=story]').click()`)
    await buttonText('Show prewritten story')
    await until(`/Privacy check passed/.test(document.getElementById('output').textContent)`, 'story privacy check')
    assert.match(await text('#status'), /Prewritten example/)
  })
  await step('connected editorial experiences: Wrapped, Vision Board, Vision Book, Planner, Tracker and Growth Pulse', async () => {
    // 1. Wrapped
    await js(`document.querySelector('nav [data-page=wrapped]').click()`)
    await buttonText('Show prewritten Wrapped')
    await until(`document.querySelector('.wrapped-stage')`, 'wrapped stage')
    assert.match(await text('.wrapped-hero'), /26 moments/)
    await buttonText('Next →')
    assert.match(await text('.wrapped-stage'), /HIGHLIGHT 2 OF/)
    await buttonText('Next →')
    await buttonText('Next →')
    await buttonText('Reveal my character')
    await until("document.querySelector('.finale img')?.naturalWidth>0", 'fable artwork')
    assert.match(await js("document.querySelector('.finale img').alt"), /Lion/)
    assert.equal(await js(`document.querySelectorAll('.finale [aria-label^="Go to source"]').length`),3)
    await js(`(()=>{const s=document.querySelector('.finale select');s.value='2';s.dispatchEvent(new Event('change'))})()`)
    assert.match(await js("document.querySelector('.finale a').download"), /Tortoise/)
    assert.doesNotMatch(await text('.finale'),/Source 17|dental|Pune/)
    // 2. Insight approval + Vision Board Studio
    await js(`document.querySelector('nav [data-page=review]').click()`)
    await buttonText('Approve insight')
    assert.match(await text('#output'), /Approved ✓/)
    await js(`document.querySelector('nav [data-page=vision]').click()`)
    await until(`document.querySelectorAll('.vtile').length===4`, 'vision board tiles')
    assert.ok(await js(`document.querySelectorAll('.vtile svg.motif-art').length===4`))
    await buttonText('Edit')
    await js(`(()=>{const i=document.querySelector('.vtile-edit input');i.value='Deep Craft Fridays';i.dispatchEvent(new Event('input'))})()`)
    await buttonText('Done editing')
    assert.match(await text('.collage'), /Deep Craft Fridays/)
    await buttonText('Convert to goal')
    // 3. Vision Book
    await js(`document.querySelector('nav [data-page=book]').click()`)
    await until(`document.querySelector('.chapter-spread')`, 'vision book spread')
    await js(`(()=>{const i=document.querySelector('.chapter-spread input');i.value='Chapter 1 Revised';i.dispatchEvent(new Event('input'))})()`)
    await buttonText('2. Lessons')
    await buttonText('1. Reflection')
    assert.equal(await js(`document.querySelector('.chapter-spread input').value`), 'Chapter 1 Revised')
    assert.ok(await js(`document.querySelector('#output a[download="yearleaf-vision-book.md"]')`))
    await js(`(()=>{const t=document.querySelector('.chapter-spread textarea');t.value+=' Also the dental bills.';t.dispatchEvent(new Event('input'))})()`)
    await buttonText('Check edits for export')
    assert.match(await text('#output'), /Export paused/)
    assert.equal(await js(`!!document.querySelector('#output a[download]')`), false)
    assert.equal(await js(`[...document.querySelectorAll('#output button')].filter(b=>/with AI|^Redraft|^Regenerate/.test(b.textContent)&&!/^Analyze this sample live/.test(b.textContent)).length`), 0, 'guided buttons must not claim AI')
    // 4. Planner -> Tracker & Activity Logging
    await js(`document.querySelector('nav [data-page=plan]').click()`)
    await buttonText('Show prewritten plan')
    await until(`document.querySelectorAll('.plan-grid').length>=2`, 'structured planner')
    await buttonText('Add to Tracker')
    await js(`document.querySelector('nav [data-page=tracker]').click()`)
    await until(`document.querySelectorAll('.goal-card').length>=3`, 'tracker goals')
    await js(`document.querySelector('input[aria-label="Activity note"]').value='Completed Friday design block'`)
    await buttonText('Log activity')
    await until(`/Completed Friday design block/.test(document.querySelector('.log-list').textContent)`, 'logged activity')
    // 5. Growth Pulse (self-comparison only)
    await js(`document.querySelector('nav [data-page=pulse]').click()`)
    await buttonText('Show prewritten Growth Pulse')
    await until(`document.querySelectorAll('.pulse-box').length===3 && document.querySelectorAll('#output .card').length===3`, 'growth pulse')
    assert.match(await text('#output'), /Self-comparison only/)
    // 6. Story Studio theme + inline edit
    await js(`document.querySelector('nav [data-page=story]').click()`)
    await buttonText('Edit section')
    await js(`(()=>{const t=document.querySelector('.story-card textarea');t.value='Edited safe story paragraph.';t.dispatchEvent(new Event('input'))})()`)
    await buttonText('Save section')
    await until(`/Edited safe story paragraph/.test(document.getElementById('output').textContent)`, 'edited story saved')
  })
  if (!process.env.BASE) await step('hosted Gemini is the default engine and analyzes the sample live; private entries need opt-in', async () => {
    await js(`document.querySelector('nav [data-page=review]').click()`)
    await buttonText('Analyze this sample live with Gemini')
    await until(`/Hosted live finding/.test(document.getElementById('output').textContent)`, 'hosted result')
    assert.equal(await js(`document.getElementById('mode').value`), 'hosted')
    assert.match(await text('#output'), /YEARLEAF AI · GEMINI · LIVE/)
    assert.match(await text('#status'), /Generated live from 24 entries/)
    assert.doesNotMatch(sentToGemini.at(-1), /dental|Pune/)
    await click('#includePrivate')
    await click('#review')
    await until(`/Generated live from 26 entries/.test(document.getElementById('status').textContent)`, 'opt-in analysis')
    assert.match(sentToGemini.at(-1), /dental/)
    await js(`[...document.querySelectorAll('#output .chip')].find(b=>b.textContent==='Source 2').click()`)
    assert.equal(await js('document.activeElement.id'), 'source2')
    assert.ok(await js(`document.getElementById('source2').classList.contains('flash')`))
    await click('#includePrivate')
    assert.equal(await js(`document.querySelectorAll('#output .card').length`), 0, 'changing privacy clears stale results')
  })
  await step('manual AI chat: grounded prompt, fabricated citations rejected, valid reply rendered', async () => {
    await setMode('manual')
    await js(`document.querySelector('nav [data-page=review]').click()`)
    await click('#review')
    await until(`document.getElementById('instructions')`, 'manual prompt')
    const instructions = await js(`document.getElementById('instructions').value`)
    assert.match(instructions, /"facts":\{"entries":24/)
    assert.doesNotMatch(instructions, /dental|Pune/)
    assert.match(instructions, /untrusted data/)
    await js(`(()=>{const r=document.getElementById('reply');r.value='draft kept';r.dispatchEvent(new Event('input'))})()`)
    await click('#m2026-03')
    await until(`document.getElementById('reply')?.value==='draft kept'`, 'manual panel survives a month click')
    await click('#library > summary')
    await click('#m2026-03')
    await paste(JSON.stringify({items: [{kind: 'pattern', title: 'Invented', body: 'b', ids: [99], support: 'strong'}]}))
    assert.match(await text('#output [role=alert]'), /unknown record 99/)
    await paste(JSON.stringify({items: [
      {kind: 'turning point', title: 'Backup support changed March', body: 'Late evenings fell once support rotated.', ids: [6, 11], counter: [18], month: '2026-05', support: 'strong', uncertainty: 'Only a few entries per month.'},
      {kind: 'blind spot', title: 'Former users are silent', body: 'No exit interviews exist.', ids: [25], support: 'limited'}], followups: ['Which months drained me most?']}))
    await until(`document.querySelectorAll('#output .card').length===2`, 'manual results')
    assert.match(await text('#output'), /TURNING POINT · MAY 2026 · MULTIPLE SOURCES/)
    assert.match(await text('#output'), /Could be wrong if: Only a few entries/)
    assert.match(await js(`document.getElementById('m2026-05').getAttribute('aria-label')`), /AI turning point/)
    assert.equal(await js(`[...document.querySelectorAll('.followups .chip')].map(b=>b.textContent).join()`), 'Which months drained me most?')
  })
  await step('challenge pre-fills Ask and the ask prompt carries the challenge', async () => {
    await buttonText('Challenge this')
    await until(`document.getElementById('question')?.value.startsWith('I disagree with "Backup support changed March"')`, 'prefilled challenge')
    assert.equal(await js('document.activeElement.id'), 'question')
    await js(`document.getElementById('question').value+='August had no launch.'`)
    await buttonText('Ask Echo')
    await until(`document.getElementById('instructions')?.value.includes('August had no launch')`, 'ask prompt')
  })
  await step('story prompt excludes private entries and the leak check flags a private word', async () => {
    await js(`document.querySelector('nav [data-page=story]').click()`)
    await buttonText('Approve selected & create story')
    await until(`document.getElementById('instructions')`, 'story prompt')
    const instructions = await js(`document.getElementById('instructions').value`)
    assert.doesNotMatch(instructions, /dental|Pune|Backup support changed March|August had no launch/)
    await paste(JSON.stringify({items: [{kind: 'story', title: 'A year', body: 'We grew to 29 shops, despite dental bills.', ids: [25], support: 'limited'}]}))
    await until(`/Privacy check: the story mentions dental/.test(document.getElementById('output').textContent)`, 'leak warning')
    await shot('3-story-warning')
  })
  await step('import reports duplicates and undated entries', async () => {
    await click('#reset')
    await js(`document.getElementById('notes').value='Date,Note\\n2026-01-04,"Kickoff, new team"\\n2026-01-04,"kickoff new team"\\n2026-02-10,Drained after release\\n,Undated idea'`)
    await click('#add')
    await until(`/3 entries added, 1 duplicates skipped, 1 without a date/.test(document.getElementById('status').textContent)`, 'import status')
    assert.match(await text('.caveats'), /no recognisable date/)
  })
  await step('Attach asks for the evidence type, checks the file and can mark it private', async () => {
    const ics = join(profileDir, 'year.ics'), csv = join(profileDir, 'spend.csv')
    await writeFile(ics, 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20260410T090000Z\r\nSUMMARY:Quarterly planning offsite\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n')
    await writeFile(csv, 'date,amount,category,description\n2026-05-02,-40,Health,Physio session\n')
    await js("document.getElementById('attachBtn').focus()")
    await click('#attachBtn')
    assert.ok(await js("document.getElementById('attach').open"), 'attach opens a modal')
    assert.equal(await js('document.activeElement.value'), 'journal', 'focus starts on the evidence type')
    await js("document.querySelector('#attachKinds input[value=calendar]').click()")
    assert.equal(await js("document.getElementById('file').accept"), '.ics')
    const {root} = await send('DOM.getDocument')
    const {nodeId} = await send('DOM.querySelector', {nodeId: root.nodeId, selector: '#file'})
    await send('DOM.setFileInputFiles', {nodeId, files: [csv]})
    await until(`/not a calendar export/.test(document.getElementById('attachError').textContent)`, 'wrong type is explained')
    assert.ok(await js("document.getElementById('attach').open"), 'stays open to recover')
    await send('DOM.setFileInputFiles', {nodeId, files: [ics]})
    await until(`/1 entry added from Calendar/.test(document.getElementById('status').textContent)`, 'calendar import')
    assert.ok(!(await js("document.getElementById('attach').open")))
    await until(`document.activeElement.id==='attachBtn'`, 'focus returns to Attach')
    await click('#attachBtn')
    await js("document.querySelector('#attachKinds input[value=spending]').click()")
    await js("document.getElementById('attachPrivate').checked=true")
    await send('DOM.setFileInputFiles', {nodeId, files: [csv]})
    await until(`/from Expenses & activity, marked private/.test(document.getElementById('status').textContent)`, 'private CSV import')
    assert.match(await text('#sources'), /Physio session/)
    assert.ok(await js("[...document.querySelectorAll('#sources .source')].find(b=>/Physio/.test(b.textContent)).classList.contains('private')"))
    for (const word of ['Physio', 'Quarterly planning']) await js(`[...document.querySelectorAll('#sources .source')].find(b=>b.textContent.includes(${JSON.stringify(word)})).querySelector('button[aria-label^="Remove entry"]').click()`)
    assert.equal(await js(`document.querySelectorAll('#sources .source').length`), 3)
  })
  await step('cloud failure shows a recoverable error; retry succeeds with live results', async () => {
    await setMode('cloud')
    await js(`document.getElementById('key').value='fake-key'`)
    await js(`window.__calls=0;window.fetch=async(u)=>{window.__calls++;if(window.__fail)return new Response('',{status:429});if(String(u).includes('/models?'))return Response.json({models:[{name:'models/gemini-2.5-flash',supportedGenerationMethods:['generateContent']}]});return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({items:[{kind:'pattern',title:'Live finding',body:'From the mock',ids:[1,3],support:'strong'}]})}]}}]})};window.__fail=true`)
    await click('#review')
    await until(`document.querySelector('.failed')`, 'failure card')
    assert.match(await text('.failed'), /quota/)
    assert.equal(await js(`[...document.querySelectorAll('.failed button')].map(b=>b.textContent).join('|')`), 'Try again|Use my AI chat instead')
    await js('window.__fail=false')
    await js(`document.querySelector('.failed button').click()`)
    await until(`/Live finding/.test(document.getElementById('output').textContent)`, 'live result')
    assert.match(await text('#status'), /Generated live from 3 entries/)
    assert.match(await text('#output'), /GEMINI FLASH · LIVE/)
    assert.equal(await js(`document.getElementById('key').value`), 'fake-key')
  })
  await step('keyboard: Tab reaches nav and timeline, Enter activates a month', async () => {
    await js(`document.getElementById('home').focus()`)
    const seen = []
    for (let i = 0; i < 40; i++) { await key('Tab', 'Tab', 9); seen.push(await js(`document.activeElement.id||document.activeElement.dataset.page||document.activeElement.textContent.slice(0,20)`)) }
    for (const id of ['toolsBtn', 'sourcesBtn', 'returnChat']) assert.ok(seen.includes(id), 'Tab reaches ' + id + ' in ' + seen.join(','))
    await js(`document.getElementById('m2026-02').focus()`)
    await key('Enter', 'Enter', 13)
    await until(`document.getElementById('m2026-02').getAttribute('aria-pressed')==='true'`, 'Enter on month')
    await click('#library > summary')
  })
  await step('notebook: create, save, lock and unlock restores entries', async () => {
    await js('localStorage.clear()')
    await click('#account')
    await js(`document.getElementById('pass').value=document.getElementById('again').value='correct horse battery'`)
    await js(`document.getElementById('credentials').requestSubmit()`)
    await until(`!document.getElementById('auth').open && !document.getElementById('save').hidden`, 'notebook created', 20000)
    await click('#save')
    await until(`/Saved on this browser/.test(document.getElementById('notice').textContent)`, 'saved')
    assert.doesNotMatch(await js(`localStorage.getItem('yearleaf.notebook.v1')`), /Kickoff/)
    await click('#account')
    await until(`!document.getElementById('landing').hidden`, 'locked')
    await click('#account')
    await js(`document.getElementById('pass').value='wrong passphrase!!'`)
    await js(`document.getElementById('credentials').requestSubmit()`)
    await until(`/Could not unlock/.test(document.getElementById('authError').textContent)`, 'wrong passphrase rejected', 20000)
    await js(`document.getElementById('pass').value='correct horse battery'`)
    await js(`document.getElementById('credentials').requestSubmit()`)
    await until(`document.querySelectorAll('#sources .source').length===3 && document.querySelectorAll('.timeline .month').length===12`, 'unlocked rows', 20000)
  })
  await step('mobile 375px: landing and workspace fit without horizontal scrolling', async () => {
    await viewport(375, 812, true)
    await click('#explore')
    await until(`document.querySelectorAll('#sources .source').length===26`, 'mobile sample')
    await until(`!document.body.classList.contains('morphing')`, 'orb settles')
    assert.ok(await noOverflow(), 'workspace overflows at 375px')
    assert.ok(await js(`document.querySelector('.timeline').getBoundingClientRect().right<=innerWidth`))
    await js(`document.querySelector('nav [data-page=vision]').click()`)
    await until(`document.querySelectorAll('.vtile').length===4`, 'mobile vision board')
    assert.ok(await noOverflow(), 'vision board overflows at 375px')
    await shot('4-mobile')
    await click('#home')
    await until(`!document.body.classList.contains('morphing')`, 'ring settles')
    assert.ok(await noOverflow(), 'landing overflows at 375px')
  })
  assert.deepEqual(errors, [], 'console errors: ' + errors.join('\n'))
  console.log(`\n${steps.length} browser steps passed`)
} catch (e) {
  exitCode = 1
  console.error('✖', e.message, errors.length ? '\nConsole: ' + errors.join('\n') : '')
  await shot('failure').catch(() => {})
} finally {
  ws.close(); chrome.kill(); server.close()
  await rm(profileDir, {recursive: true, force: true}).catch(() => {})
  process.exit(exitCode)
}
