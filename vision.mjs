import {$, node, button, selectField, status} from './dom.mjs?v=51'
import {motifArt, MOTIF_LABELS, PALETTE_LABELS, readPhotoFile} from './studio.mjs?v=51'
import {LAYOUTS, PALETTES, MOTIFS} from './core.mjs?v=51'

export function renderVision({out, rows, guided, approvedInsights, uid, render, show, run, convertToGoal, sources, label, state}) {
  const bar = node(out, 'div', '', 'studio-bar')
  node(bar, 'p', `${approvedInsights.length} approved insights · ${state.goals.length} tracked goals feeding your board.`)
  const actions = node(bar, 'div', '', 'line')
  button(actions, guided ? 'Restore example tiles' : state.boardTiles.length ? 'Regenerate with AI' : 'Generate Vision Board', () => run('vision'), 'primary')
  button(actions, '+ Add tile', () => {
    const t = {id: uid('tile'), title: 'New aspiration', body: 'Describe the rhythm or outcome you want to build.', layout: 'compact', palette: 'linen', motif: 'spark', photoDataUrl: '', ids: [], linkedGoalId: ''}
    state.boardTiles = [t, ...state.boardTiles]; state.editingTileId = t.id; render()
  })

  for(const insight of approvedInsights){
    if(state.boardTiles.some(t=>t.title===insight.title)) continue
    button(actions,'Pin · '+insight.title,()=>{
      state.boardTiles.unshift({id:uid('tile'),title:insight.title,body:insight.body,ids:[...insight.ids],layout:'wide',palette:'sage',motif:'compass',photoDataUrl:'',linkedGoalId:''})
      render()
    },'chip')
  }
  if (!state.boardTiles.length) {
    const empty = node(out, 'div', '', 'empty')
    node(empty, 'h3', 'Curate your Vision Board Studio')
    node(empty, 'p', 'Approve insights in the Insights tab (or add tiles directly) to compose an editable editorial collage with custom illustrations, local photos and goal conversion.')
    return
  }

  const grid = node(out, 'div', '', 'collage')
  for (const tile of state.boardTiles) {
    const card = node(grid, 'section', '', `vtile ${tile.layout} ${tile.palette} animate-in`)
    if (tile.photoDataUrl) {
      const img = document.createElement('img')
      img.src = tile.photoDataUrl; img.alt = tile.title; img.className = 'tile-photo'
      card.append(img)
    } else {
      card.append(motifArt(tile.motif, tile.palette))
    }
    node(card, 'small', MOTIF_LABELS[tile.motif] || 'VISION TILE')
    node(card, 'h3', tile.title)
    node(card, 'p', tile.body)
    if (tile.ids?.length) {
      const cites = node(card, 'div', '', 'line')
      for (const id of tile.ids) button(cites, 'Source ' + id, () => { state.focusMonth = null; sources(); $('source' + id)?.scrollIntoView({block: 'nearest'}); $('source' + id)?.focus() }, 'chip')
    }

    if (state.editingTileId === tile.id) {
      const form = node(card, 'div', '', 'vtile-edit')
      const tInput = node(form, 'input'); tInput.value = tile.title; tInput.setAttribute('aria-label', 'Tile title')
      tInput.oninput = () => { tile.title = tInput.value }
      const bInput = node(form, 'textarea'); bInput.rows = 2; bInput.value = tile.body; bInput.setAttribute('aria-label', 'Tile caption')
      bInput.oninput = () => { tile.body = bInput.value }
      selectField(form, LAYOUTS.map(l => [l, 'Size: ' + l]), tile.layout, 'Tile size', v => { tile.layout = v; render() })
      selectField(form, PALETTES.map(p => [p, PALETTE_LABELS[p]]), tile.palette, 'Tile palette', v => { tile.palette = v; render() })
      selectField(form, MOTIFS.map(m => [m, 'Art: ' + MOTIF_LABELS[m]]), tile.motif, 'Illustration motif', v => { tile.motif = v; tile.photoDataUrl = ''; render() })
      const uploadLabel = node(form, 'label', 'Replace with photo', 'upload')
      const photoIn = document.createElement('input')
      photoIn.type = 'file'; photoIn.accept = 'image/*'; photoIn.setAttribute('aria-label', 'Upload photo for ' + tile.title)
      photoIn.onchange = async e => {
        try { tile.photoDataUrl = await readPhotoFile(e.target.files[0]); status('Photo updated locally.'); render() }
        catch (err) { status(err.message) }
      }
      uploadLabel.append(photoIn)
      if (tile.photoDataUrl) button(form, 'Use illustration instead', () => { tile.photoDataUrl = ''; render() }, 'ghost')
      button(form, 'Done editing', () => { state.editingTileId = null; render() }, 'primary')
    } else {
      const row = node(card, 'div', '', 'line')
      button(row, 'Edit', () => { state.editingTileId = tile.id; render() }, 'chip')
      if (tile.linkedGoalId && state.goals.some(g => g.id === tile.linkedGoalId)) {
        button(row, 'Goal linked ✓', () => show('tracker'), 'chip pill-on')
      } else {
        button(row, 'Convert to goal', () => { tile.linkedGoalId = convertToGoal(tile.title, tile.ids, tile.id); render() }, 'chip')
      }
      button(row, 'Delete', () => { state.boardTiles = state.boardTiles.filter(t => t.id !== tile.id); render() }, 'ghost')
    }
  }
}
