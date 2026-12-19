import {$} from './dom.mjs?v=46'

const prompts = {
  win: ['What made you proud?', 'A small thing I finally did was…'],
  hard: ['When did things feel heavy?', 'In August, I felt stretched because…'],
  shift: ['When did your direction change?', 'Everything shifted the day…']
}

export function setupEcho({show, analyze, demo}) {
  const library = $('library'), tools = $('tools'), notes = $('notes')
  // Evidence is an inline panel in the conversation, so the review stays in view. Opening it never moves focus.
  const openEvidence = () => {
    library.hidden = false
    library.open = true
    library.scrollIntoView({block:'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'})
  }
  library.addEventListener('toggle', () => $('sourcesBtn').setAttribute('aria-expanded', String(library.open)))
  const close = () => {
    library.open = false
    if (tools.open) tools.close()
  }
  tools.querySelector('[data-close]').onclick = close
  tools.onclick = e => {
    if (e.target === tools && (e.clientX < tools.getBoundingClientRect().left || e.clientX > tools.getBoundingClientRect().right)) close()
  }
  $('sourcesBtn').onclick = () => { openEvidence(); library.querySelector('summary').focus({preventScroll:true}) }
  $('toolsBtn').onclick = () => tools.showModal()
  $('selectEngine').onclick = () => { openEvidence(); $('mode').focus() }
  $('startAnalysis').onclick = analyze
  $('tryDemo').onclick = demo
  $('returnChat').onclick = () => show('ask')
  $('returnReview').onclick = () => show('review')
  $('openWrapped').onclick = () => show('wrapped')
  notes.onkeydown = e => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('add').click()
  }

  let lens = '', shown = 0
  const starters = [...$('starters').querySelectorAll('button')]
  for (const b of starters) b.onclick = () => {
    lens = b.dataset.lens
    for (const item of starters) item.setAttribute('aria-pressed', String(item === b))
    const [question, hint] = prompts[lens]
    $('lead').textContent = question
    notes.placeholder = hint
    notes.focus()
  }

  function reset() {
    lens = ''
    $('lastMemory').replaceChildren()
    starters.forEach(b => b.removeAttribute('aria-pressed'))
    notes.placeholder = 'In March, something changed when…'
    $('lead').textContent = 'I’m Echo. Let’s start with one moment from your year.'
  }

  function update({rows, page, mode, setup, included, profile, busy}) {
    const count = rows.length
    library.hidden = !count
    // First entries of a new review: show the evidence and its Analyze button; analysis results collapse it again.
    if (count && !shown && setup) library.open = true
    shown = count
    $('review').hidden = setup
    $('demo').hidden = setup
    $('total').textContent = count || ''
    $('guide').hidden = !setup
    $('shortcuts').hidden = setup || !count
    $('conversation').classList.toggle('introChat', setup)
    $('conversation').classList.toggle('working', busy)
    $('workspaceTitle').textContent = busy ? 'Echo is reading…' : 'Echo'
    const slot = setup ? $('composerSlot') : $('drawerComposer')
    if ($('composer').parentNode !== slot) slot.append($('composer'))
    for (const [id, tab] of [['returnChat','ask'],['returnReview','review'],['openWrapped','wrapped']]) {
      $(id).setAttribute('aria-current', String(page === tab))
    }
    const last = rows.at(-1)
    const bubble = $('lastMemory')
    bubble.hidden = !setup || !last || last.private
    bubble.textContent = bubble.hidden ? '' : last.text.slice(0,145) + (last.text.length > 145 ? '…' : '')
    if (!setup) return
    $('starters').hidden = !!count
    $('tryDemo').hidden = !!count
    $('startAnalysis').hidden = !count
    $('selectEngine').hidden = !count
    $('startAnalysis').disabled = !included
    $('startAnalysis').textContent = mode === 'manual' ? 'Prepare AI prompt →' : 'Reflect with Echo →'
    $('consent').textContent = 'Only on this device until you choose to analyze. Add a date if you remember it.'
    if (!count) {
      $('welcome').replaceChildren('What stayed ',Object.assign(document.createElement('em'),{textContent:'with you?'}))
      $('lead').textContent = prompts[lens]?.[0] || 'I’m Echo. Let’s start with one moment from your year.'
      return
    }
    const period = profile.covered === 1 ? 'one month' : profile.covered + ' months'
    $('welcome').textContent = count === 1 ? 'One moment to start with.' : count + ' moments' + (profile.covered ? ' across ' + period : '') + '.'
    $('lead').textContent = count === 1
      ? ({win:'What helped you get there?',hard:'What gave you a little breathing room?',shift:'What was different afterwards?'})[lens] || 'What happened next?'
      : profile.covered < 2 ? 'Can you add a dated memory from another month? It will help me compare.' :
        'You logged the most in ' + profile.busiest.month + '. What do you remember about a quieter month?'
    notes.placeholder = 'Add another memory, or reflect on what you have…'
    const destination = mode === 'local' ? 'on this device' : mode === 'manual' ? 'in a prompt for you to copy' : 'sent to Google Gemini'
    $('consent').textContent = included ? included + ' of ' + count + (count === 1 ? ' entry ' : ' entries ') + destination + '. Check privacy in Evidence.' : 'All entries are excluded. Review privacy in Evidence.'
  }
  return {openEvidence, close, update, reset}
}
