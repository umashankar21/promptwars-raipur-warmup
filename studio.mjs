// Editorial visual motifs, SVG artwork compositions and local image resizing (no external network requests).

const NS = 'http://www.w3.org/2000/svg'
const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v))
  return el
}

// Photographic-inspired layered editorial SVG compositions with warm organic shapes and fine linework.
export function motifArt(motif = 'compass', palette = 'sage') {
  const tones = {
    sage: ['#dce8df', '#2d6352', '#8db39e', '#f5f0e3'],
    terracotta: ['#f3dfd3', '#9d4a25', '#d48d68', '#fbf5ec'],
    linen: ['#efeadd', '#2c3d38', '#b7a98c', '#faf7f0'],
    forest: ['#183730', '#cce1d5', '#49826e', '#e7c68c'],
    ochre: ['#f4ead1', '#6e4c17', '#cfa14b', '#fdf9ef']
  }[palette] || ['#dce8df', '#2d6352', '#8db39e', '#f5f0e3']

  const [bg, fg, mid, hi] = tones
  const svg = svgEl('svg', {viewBox: '0 0 240 140', class: 'motif-art', 'aria-hidden': 'true'})
  svg.append(svgEl('rect', {width: 240, height: 140, fill: bg, rx: 14}))
  svg.append(svgEl('circle', {cx: 196, cy: 28, r: 44, fill: hi, opacity: 0.55}))

  if (motif === 'compass') {
    svg.append(svgEl('circle', {cx: 120, cy: 74, r: 44, fill: 'none', stroke: fg, 'stroke-width': 1.2, opacity: 0.55}))
    svg.append(svgEl('circle', {cx: 120, cy: 74, r: 28, fill: 'none', stroke: mid, 'stroke-width': 1, 'stroke-dasharray': '3 4'}))
    svg.append(svgEl('polygon', {points: '120,24 130,74 120,124 110,74', fill: fg, opacity: 0.85}))
    svg.append(svgEl('polygon', {points: '76,74 120,66 164,74 120,82', fill: mid, opacity: 0.7}))
  } else if (motif === 'sprout') {
    svg.append(svgEl('path', {d: 'M40 124 Q120 96 210 124', fill: 'none', stroke: mid, 'stroke-width': 2}))
    svg.append(svgEl('path', {d: 'M120 116 C120 82 120 58 120 34', fill: 'none', stroke: fg, 'stroke-width': 2.5, 'stroke-linecap': 'round'}))
    svg.append(svgEl('path', {d: 'M120 76 C92 72 80 48 96 38 C112 36 120 58 120 76 Z', fill: mid, opacity: 0.85}))
    svg.append(svgEl('path', {d: 'M120 62 C146 56 160 34 142 26 C126 24 120 46 120 62 Z', fill: fg, opacity: 0.88}))
  } else if (motif === 'sun') {
    svg.append(svgEl('path', {d: 'M0 108 Q64 82 128 102 T240 94 L240 140 L0 140 Z', fill: mid, opacity: 0.45}))
    svg.append(svgEl('circle', {cx: 120, cy: 66, r: 28, fill: fg, opacity: 0.88}))
    for (let a = 0; a < 360; a += 30) {
      const r = a * Math.PI / 180
      svg.append(svgEl('line', {
        x1: (120 + Math.cos(r) * 35).toFixed(1), y1: (66 + Math.sin(r) * 35).toFixed(1),
        x2: (120 + Math.cos(r) * 44).toFixed(1), y2: (66 + Math.sin(r) * 44).toFixed(1),
        stroke: fg, 'stroke-width': 1.6, 'stroke-linecap': 'round', opacity: 0.65
      }))
    }
  } else if (motif === 'grid') {
    for (let x = 24; x <= 216; x += 32) svg.append(svgEl('line', {x1: x, y1: 18, x2: x, y2: 122, stroke: mid, 'stroke-width': 0.9, opacity: 0.5}))
    for (let y = 26; y <= 122; y += 24) svg.append(svgEl('line', {x1: 24, y1: y, x2: 216, y2: y, stroke: mid, 'stroke-width': 0.9, opacity: 0.5}))
    svg.append(svgEl('rect', {x: 56, y: 40, width: 64, height: 48, rx: 8, fill: fg, opacity: 0.82}))
    svg.append(svgEl('rect', {x: 132, y: 56, width: 52, height: 42, rx: 8, fill: hi, opacity: 0.9}))
  } else if (motif === 'wave') {
    svg.append(svgEl('path', {d: 'M0 84 C55 46, 105 114, 165 68 C195 45, 220 55, 240 66 L240 140 L0 140 Z', fill: mid, opacity: 0.55}))
    svg.append(svgEl('path', {d: 'M0 104 C62 72, 118 124, 182 88 C208 74, 225 80, 240 88 L240 140 L0 140 Z', fill: fg, opacity: 0.82}))
  } else {
    svg.append(svgEl('path', {d: 'M120 22 L132 58 L168 70 L132 82 L120 118 L108 82 L72 70 L108 58 Z', fill: fg, opacity: 0.85}))
    svg.append(svgEl('circle', {cx: 62, cy: 42, r: 6, fill: mid}))
    svg.append(svgEl('circle', {cx: 184, cy: 98, r: 8, fill: mid}))
  }
  return svg
}

export const MOTIF_LABELS = {
  compass: 'Direction & Craft',
  sprout: 'Steady Growth',
  sun: 'Energy & Clarity',
  grid: 'Structure & Cadence',
  wave: 'Flow & Margin',
  spark: 'Breakthroughs'
}

export const PALETTE_LABELS = {
  sage: 'Sage Paper',
  terracotta: 'Warm Terracotta',
  linen: 'Editorial Linen',
  forest: 'Deep Forest',
  ochre: 'Golden Ochre'
}

// Resizes a user-chosen local image to <= 640px wide JPEG data URL so it stays private and fits encrypted local storage.
export async function readPhotoFile(file) {
  if (!file || !file.type.startsWith('image/')) throw Error('Choose an image file (PNG, JPEG or WebP).')
  if (file.size > 4_000_000) throw Error('Choose an image under 4 MB.')
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(Error('Could not load image.'))
      i.src = url
    })
    const maxW = 640
    const scale = Math.min(1, maxW / (img.naturalWidth || maxW))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.78)
  } finally {
    URL.revokeObjectURL(url)
  }
}
