import test from 'node:test'
import assert from 'node:assert/strict'
import {profile} from './data.mjs'
import {renderWrapped} from './wrapped.mjs'

// Exercise the real recap handlers in Node. Chrome covers layout and native focus.
class Element {
  constructor(tag) { this.tag = tag }
  children = []
  className = ''
  attributes = {}
  append(child) { this.children.push(child); child.parentElement = this }
  replaceChildren() { this.children = [] }
  remove() { this.parentElement.children = this.parentElement.children.filter(el => el !== this) }
  setAttribute(key, value) { this.attributes[key] = value }
  focus() { document.activeElement = this }
  scrollIntoView() {}
  tree() { return [this, ...this.children.flatMap(child => child.tree())] }
}

function mount(t, rows, results, guided = false) {
  const prev = globalThis.document
  globalThis.document = {createElement: tag => new Element(tag), createElementNS: (_, tag) => new Element(tag)}
  t.after(() => { if (prev) globalThis.document = prev; else delete globalThis.document })
  t.mock.method(globalThis, 'fetch', () => assert.fail('Rendering must not fetch'))
  const out = new Element('div')
  const state = {wrappedSlide: 0}
  const run = t.mock.fn()
  const evidence = t.mock.fn()
  renderWrapped({out, rows, results, guided, state, run, evidence, overview: () => profile(rows), timeline() {}})
  const find = cls => out.tree().find(el => el.className.split(' ').includes(cls))
  const button = name => out.tree().find(el => el.tag === 'button' && el.textContent === name)
  return {find, button, state, run, evidence}
}

const rows = [{id:1, text:'Launch', month:'2026-03'}, {id:2, text:'Recovery', month:'2026-09'}]
const review = rows.map(r => ({title:r.text, body:'Finding', ids:[r.id], support:'limited'}))

test('undated notes show no month strip and wait for explicit generation', t => {
  const {find, run, button} = mount(t, [{id:1, text:'Undated'}], {})
  assert.equal(find('recap-months'), undefined)
  assert.equal(find('wrapped-stage'), undefined)
  assert.equal(run.mock.callCount(), 0)
  button('Generate Year Wrapped').onclick()
  assert.deepEqual(run.mock.calls[0].arguments, ['wrapped'])
})

test('a live review immediately reuses the finding and lights only its cited month', t => {
  const {find, evidence, run} = mount(t, rows, {review})
  assert.equal(run.mock.callCount(), 0)
  assert.equal(evidence.mock.calls[0].arguments[1], review[0])
  assert.match(find('recap-months').attributes['aria-label'], /Mar/)
  assert.doesNotMatch(find('recap-months').attributes['aria-label'], /Sep/)
})

test('recap arrows respect boundaries, move focus, and replay without another AI call', t => {
  const {find, button, state, run} = mount(t, rows, {wrapped:review})
  const key = (key, altKey = false) => find('wrapped-stage').onkeydown({key, altKey, preventDefault() {}})
  key('ArrowLeft')
  key('ArrowRight', true)
  assert.equal(state.wrappedSlide, 0)
  key('ArrowRight')
  assert.equal(document.activeElement.textContent, 'Recovery')
  assert.equal(button('2').attributes['aria-current'], 'step')
  key('ArrowRight')
  assert.equal(state.wrappedSlide, 1)
  button('Replay').onclick()
  assert.equal(state.wrappedSlide, 0)
  assert.equal(find('finale'), undefined)
  assert.equal(run.mock.callCount(), 0)
})

test('guided mode offers the prewritten recap separately from live analysis', t => {
  const {button, run} = mount(t, rows, {review}, true)
  assert.equal(run.mock.callCount(), 0)
  assert.equal(button('Generate Year Wrapped'), undefined)
  button('Show prewritten Wrapped').onclick()
  assert.deepEqual(run.mock.calls[0].arguments, ['wrapped'])
})

test('only deliberate horizontal swipes outside interactive content turn pages', t => {
  const {find, state} = mount(t, rows, {wrapped:review})
  function swipe(dx, dy, interactive = false) {
    const stage = find('wrapped-stage')
    stage.ontouchstart({touches:[{clientX:130, clientY:160}], target:{closest: () => interactive}})
    stage.ontouchend({touches:[], changedTouches:[{clientX:130+dx, clientY:160+dy}]})
  }
  swipe(-80, 120)
  swipe(-90, 0, true)
  swipe(-12, 0)
  assert.equal(state.wrappedSlide, 0)
  swipe(-85, 8)
  assert.equal(state.wrappedSlide, 1)
  swipe(90, 3)
  assert.equal(state.wrappedSlide, 0)
})
