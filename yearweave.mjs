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
    toggle.textContent = paused ? 'Play Yearweave' : 'Pause Yearweave'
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
}
