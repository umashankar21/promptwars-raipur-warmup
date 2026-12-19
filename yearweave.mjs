// Counter-rotating strands use SVG geometry. The year stays stationary.
export function attachYearweave(root) {
  const svg = root.querySelector('svg')
  function draw(parent, tag, attributes) {
    const el = document.createElementNS(svg.namespaceURI, tag)
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value)
    parent.append(el)
  }
  // Stagger the two sets of ellipses around a half-turn.
  const strands = svg.querySelectorAll('.strand')
  for (let i = 0; i < 48; i++) {
    draw(strands[i % 2], 'use', {href: '#thread', transform: 'rotate(' + i * 3.75 + ')'})
  }
  const months = svg.querySelector('.months')
  for (let i = 0; i < 12; i++) {
    draw(months, 'circle', {cx: 0, cy: -151, r: i % 3 ? 1 : 2.4, fill: 'currentColor', transform: 'rotate(' + i * 30 + ')'})
  }
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const toggle = root.querySelector('button')
  let visible = true
  let paused = false
  function sync() {
    toggle.hidden = motion.matches
    root.classList.toggle('still',paused || motion.matches || document.hidden || !visible)
    const name = root.classList.contains('orb') ? 'Echo animation' : 'Yearweave'
    toggle.textContent = (paused ? 'Play ' : 'Pause ') + name
    toggle.dataset.paused = String(paused)
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      sync()
    }).observe(root)
  }
  toggle.onclick = () => { paused = !paused; sync() }
  motion.addEventListener('change',sync)
  document.addEventListener('visibilitychange',sync)
  sync()
  // Project gently folded latitude curves onto the same SVG as the cover.
  const sculpture = svg.querySelector('#sculpture')
  const tau = 2 * Math.PI
  for (let band = 0; band < 38; band++) {
    const phase = tau * band / 38
    const points = []
    for (let step = 0; step < 96; step++) {
      const a = tau * step / 96
      const radius = 114 + 19 * Math.cos(3*a + phase) + 10 * Math.sin(2*a - phase)
      const x = radius * Math.cos(a)
      const y = radius * Math.sin(a) + 14 * Math.sin(phase)
      points.push(x.toFixed(1) + ',' + y.toFixed(1))
    }
    draw(sculpture, 'path', {
      d: 'M' + points.join('L') + 'Z', fill: band ? 'none' : 'url(#jade)',
      stroke: band % 2 ? '#005e49' : '#2bb687', 'stroke-opacity': .7, 'stroke-width': 1.5
    })
  }
  const dial = root.querySelector('.dial')
  let movement
  return function morph(enter) {
    movement?.cancel()
    if (root.classList.contains('orb') === enter) return
    const from = dial.getBoundingClientRect()
    document.getElementById('landing').hidden = enter
    document.getElementById('workspace').hidden = !enter
    document.getElementById(enter ? 'echoSlot' : 'coverSlot').append(root)
    root.classList.toggle('orb', enter)
    window.scrollTo(0,0)
    sync()
    const to = dial.getBoundingClientRect()
    if (motion.matches || paused || !from.width || !to.width || !dial.animate) return
    const x = from.left - to.left + (from.width - to.width) / 2
    const y = from.top - to.top + (from.height - to.height) / 2
    // Limit the travelling mesh to the viewport while it changes scale.
    document.body.classList.add('morphing')
    const travel = dial.animate([{transform:'translate('+x+'px,'+y+'px) scale('+from.width/to.width+')'}, {transform:'none'}],
      {duration:950,easing:'cubic-bezier(.2,.72,.16,1)'})
    movement = travel
    const settle = () => {
      if (movement === travel) document.body.classList.remove('morphing')
    }
    travel.finished.then(settle, settle)
    const thread = svg.querySelector('#thread')
    thread.animate([{ry:enter?'76px':'5px'}, {ry:enter?'5px':'76px'}], {duration:720,easing:'ease-in-out'})
  }
}
