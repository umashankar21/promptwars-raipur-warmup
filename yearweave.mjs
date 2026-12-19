// Counter-rotating strands use SVG geometry. The year stays stationary.
export function attachYearweave(root) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const toggle = root.querySelector('button')
  let paused = false
  function sync() {
    toggle.hidden = motion.matches
    root.classList.toggle('still',paused || motion.matches || document.hidden)
    toggle.textContent = paused ? 'Play Yearweave' : 'Pause Yearweave'
  }
  toggle.onclick = () => { paused = !paused; sync() }
  motion.addEventListener('change',sync)
  document.addEventListener('visibilitychange',sync)
  sync()
}
