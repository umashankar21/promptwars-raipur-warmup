import {$, node, button, selectField, status} from './dom.mjs?v=49'

// Status and progress stay consistent: 100% means Completed, and reopening a completed goal lowers progress below 100.
export function setGoalProgress(goal, value) {
  goal.progress = Math.max(0, Math.min(100, Math.round(Number(value) || 0)))
  if (goal.progress === 100) goal.status = 'Completed'
  else if (goal.status === 'Completed') goal.status = 'Active'
  return goal
}
export function setGoalStatus(goal, value) {
  goal.status = value
  if (value === 'Completed') goal.progress = 100
  else if (goal.progress >= 100) goal.progress = 90
  return goal
}
export const duplicateTitle = (goals, goal, title) => goals.some(g => g !== goal && g.title.trim().toLowerCase() === title.trim().toLowerCase())

export function renderTracker({out, uid, render, convertToGoal, label, state}) {
  const bar = node(out, 'div', '', 'studio-bar')
  node(bar, 'p', `${state.goals.length} active commitments · ${state.activities.length} logged activities.`)
  button(bar, '+ Add goal', () => { convertToGoal('New personal commitment'); render() }, 'primary')

  const list = node(out, 'div', '', 'tracker-grid')
  if (!state.goals.length) {
    const empty = node(list, 'div', '', 'empty')
    node(empty, 'h3', 'No commitments tracked yet')
    node(empty, 'p', 'Convert a Vision Board tile, add an experiment from Planner, or click "+ Add goal" above.')
  }
  for (const g of state.goals) {
    const card = node(list, 'section', '', 'goal-card animate-in')
    const head = node(card, 'div', '', 'line')
    node(head, 'h3', g.title)
    const edit = node(card,'details')
    node(edit,'summary','Edit commitment and review schedule')
    for (const [field,caption] of Object.entries({title:'Goal',quarter:'Quarterly milestone',monthly:'Monthly goal',weekly:'Weekly action',cadence:'Review schedule',checkIn:'Check-in date',metric:'Measure',trigger:'When to adjust'})) {
      const label = node(edit,'label',caption)
      const control = node(label,'input')
      control.name=field
      control.maxLength=300
      if (field==='checkIn') control.type='date'
      control.value=g[field] || ''
    }
    button(edit,'Save commitment',()=>{
      const fields = Object.fromEntries([...edit.querySelectorAll('input')].map(el=>[el.name,el.value.trim()]))
      if (!fields.title) return status('Enter a goal title.')
      if (duplicateTitle(state.goals, g, fields.title)) return status('Another goal already has that title.')
      Object.assign(g,fields)
      render()
    })
    selectField(head, ['Active', 'On track', 'Adjusted', 'Completed'].map(s => [s, s]), g.status, 'Status for ' + g.title, v => { setGoalStatus(g, v); render() })
    const track = node(card, 'div', '', 'progress-track')
    const fill = node(track, 'div', '', 'progress-fill')
    fill.style.width = (g.progress || 0) + '%'
    const sliderLabel = node(card, 'label', `Progress: ${g.progress}%`)
    const range = document.createElement('input')
    range.type = 'range'; range.min = '0'; range.max = '100'; range.value = String(g.progress || 0)
    range.setAttribute('aria-label', 'Progress percentage for ' + g.title)
    range.onchange = () => { setGoalProgress(g, range.value); render() }
    sliderLabel.append(range)
    const grid = node(card, 'div', '', 'plan-grid')
    for (const [k, v] of [['Quarterly milestone', g.quarter], ['Monthly goal', g.monthly], ['Weekly action', g.weekly]]) {
      const cell = node(grid, 'div', '', 'plan-cell')
      node(cell, 'small', k.toUpperCase())
      node(cell, 'span', v)
    }
    node(card, 'p', `Review: ${g.cadence}${g.checkIn ? ' · Next check-in ' + g.checkIn : ''} · Adjust if: ${g.trigger}`, 'hint')
    button(card, 'Delete goal', () => { state.goals = state.goals.filter(x => x.id !== g.id); for(const log of state.activities) if(log.goalId===g.id) log.goalId=''; render() }, 'ghost')
  }

  const logBox = node(out, 'section', '', 'card')
  node(logBox, 'h3', 'Log an activity')
  const goalSel = state.goals.length ? selectField(logBox, state.goals.map(g => [g.id, g.title]), state.goals[0].id, 'Choose goal', () => {}) : null
  const dateIn = node(logBox, 'input'); dateIn.type = 'date'; dateIn.value = new Date().toLocaleDateString('sv-SE'); dateIn.setAttribute('aria-label', 'Activity date')
  const noteIn = node(logBox, 'input'); noteIn.placeholder = 'What did you complete or observe?'; noteIn.setAttribute('aria-label', 'Activity note')
  const effortIn = node(logBox, 'input'); effortIn.placeholder = 'Duration or count (e.g. 45m, 1 call)'; effortIn.setAttribute('aria-label', 'Effort or duration')
  button(logBox, 'Log activity', () => {
    if (!dateIn.value) return status('Choose an activity date.')
    if (!noteIn.value.trim()) return status('Enter an activity note.')
    state.activities = [{id: uid('act'), goalId: goalSel?.value || '', date: dateIn.value, note: noteIn.value.trim(), effort: effortIn.value.trim()}, ...state.activities]
    status('Activity logged.')
    render()
  }, 'primary')

  if (state.activities.length) {
    const feed = node(out, 'div', '', 'log-list')
    for (const a of state.activities) {
      const row = node(feed, 'div', '', 'log-item')
      const gName = state.goals.find(g => g.id === a.goalId)?.title
      node(row, 'span', `${a.date || 'Today'}${gName ? ' · ' + gName : ''} — ${a.note}${a.effort ? ' (' + a.effort + ')' : ''}`)
      button(row, 'Remove', () => { state.activities = state.activities.filter(x => x.id !== a.id); render() }, 'ghost')
    }
  }
}
