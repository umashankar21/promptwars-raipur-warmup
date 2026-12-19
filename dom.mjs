export const $ = id => document.getElementById(id)
export function node(parent, tag, text = '', cls = '') {
  const el = document.createElement(tag)
  if (text) el.textContent = text
  if (cls) el.className = cls
  parent.append(el)
  return el
}
export function button(parent, text, action, cls = '') {
  const b = node(parent, 'button', text, cls)
  b.type = 'button'
  b.onclick = action
  return b
}
export function selectField(parent, options, value, ariaLabel, onChange) {
  const s = document.createElement('select')
  s.setAttribute('aria-label', ariaLabel)
  for (const [val, label] of options) {
    const o = document.createElement('option')
    o.value = val; o.textContent = label
    if (val === value) o.selected = true
    s.append(o)
  }
  s.onchange = () => onChange(s.value)
  parent.append(s)
  return s
}

export function status(message) {
  $('status').textContent = message
  if ($('library')?.open) $('drawerMessage').textContent = message
}
