// A metaphor for cited moments, never a psychological assessment.
// All copy and drawing commands in the export are fixed editorial material.
import {node,button} from './dom.mjs?v=51'

export const tales = [
  {
    name:'The Lion & the Mouse', book:'The Lion and the Mouse', theme:'Mutual support',
    clue:/\b(backup|support partner|rotating support|helped|mentored|delegated|teammate|together|shared the load|on support)\b/i,
    why:'The moments below mention help or shared responsibility. In the fable, a mouse frees a lion by chewing through a net.',
    line:['A small kindness can open','a way through a big knot.'],
    next:'Who could you ask for help next time, and what could you offer in return?',
    paper:'#f9e3c4', ink:'#763c2b',
    art:'<path fill="currentColor" d="M65 25Q80 4 95 24Q123 15 123 41Q147 52 131 70Q141 94 112 99Q99 120 80 105Q54 119 45 96Q21 89 32 66Q13 40 46 37Q47 16 65 25Z"/><path fill="#ffcc76" d="M55 48Q41 27 65 38Q79 31 95 38Q117 26 107 49L102 73Q80 106 57 76Z"/><path d="M64 56q4 4 8 0m16 0q4 4 8 0M74 65h12l-6 6zM80 71q-4 9-11 3m11-3q4 9 11 3" fill="none"/><path d="M122 99Q155 76 160 101Q180 107 175 94" fill="#f7f0dc"/><circle cx="142" cy="89" r="7" fill="#f7f0dc"/><circle cx="133" cy="96" r="1"/>'
  },
  {
    name:'The Crow',book:'The Crow and the Pitcher',theme:'Resourcefulness',
    clue:/\b(tried|experiment|experimented|prototype|tested|solved|workaround|fixed|adapted|solution|redesigned|simplified)\b/i,
    why:'These entries describe trying a different approach. The crow drops pebbles into a pitcher until the water rises within reach.',
    line:['Try one small change.','See what rises.'],next:'What is the smallest experiment you could run next week?',
    paper:'#dce7eb',ink:'#183e49',
    art:'<path d="M113 63h40l-6 11q18 30-1 36h-26q-18-6 0-36z" fill="#da855e"/><path d="M14 90L55 55Q70 8 92 26L117 35L91 39Q89 82 53 81Z" fill="currentColor"/><path d="M40 72L75 48Q74 70 40 72" fill="#80a69d"/><path d="M60 81l-5 24h9M76 75l-3 30h9" fill="none"/><circle cx="84" cy="31" r="3" fill="white"/><circle cx="124" cy="44" r="4"/><path d="M117 81h34" stroke="#fff0cf"/>'
  },
  {
    name:'The Tortoise',book:'The Tortoise and the Hare',theme:'Steady progress',
    clue:/\b(kept|weekly|regularly|habit|consistent|consistency|practiced|practised|routine|every day|each week|little by little)\b/i,
    why:'These moments point to repeated effort. The tortoise reaches the finish by keeping a steady pace.',
    line:['A pace you can return to','will carry you far.'],next:'Which small routine would you keep on a difficult week?',
    paper:'#e2edce',ink:'#174d3e',
    art:'<path fill="#a6bf67" d="M40 77L30 98h18l10-20M96 78l5 20h16l-6-22M106 68q21 0 26-16q16-21 30-4q10 23-17 23l-17 13H37L17 71Z"/><path d="M25 77Q32 21 76 23Q116 25 123 77Z" fill="currentColor"/><path d="M32 68L53 49L61 27M53 49L72 66L95 49L88 28M95 49L117 65M72 66V76" stroke="#d3de94" fill="none"/><circle cx="150" cy="49" r="2"/>'
  },
  {
    name:'The Reed',book:'The Oak and the Reed',theme:'Flexibility',
    clue:/\b(adjusted|rescheduled|pivot|switched|changed|shifted|replanned|cancelled|paused|rested|boundaries|recovered)\b/i,
    why:'These entries describe changes in pace or plans. The reed bends in the storm and survives.',
    line:['You can change direction','and still keep your roots.'],next:'What could you make more flexible before the next busy month?',
    paper:'#e3e7d5',ink:'#285646',
    art:'<path d="M40 106Q55 36 138 29M57 108Q92 54 145 61M35 106Q33 44 84 18M22 109h120M93 12h58m-37 31h54" fill="none"/><path d="M46 82Q45 46 33 39Q22 58 46 82M53 85Q72 47 114 56Q96 70 53 85M64 100Q103 76 132 93Q105 103 64 100" fill="currentColor"/><path d="M118 32l31-6M132 61l21 1M73 25l16-11" stroke="#bd7348" stroke-width="8"/>'
  },
  {
    name:'The Ant',book:'The Ant and the Grasshopper',theme:'Preparation',
    clue:/\b(planned|prepared|saved|budget|budgeted|scheduled|set aside|trained|built a reserve|checklist)\b/i,
    why:'These records mention preparing ahead. The ant gathers food before the season changes.',
    line:['A little set aside today','can give tomorrow room.'],next:'What could you prepare now to give yourself an easier start?',
    paper:'#fae1d6',ink:'#603928',
    art:'<g fill="currentColor"><ellipse cx="51" cy="66" rx="24" ry="19"/><circle cx="88" cy="68" r="13"/><circle cx="117" cy="56" r="19"/></g><path d="M106 42L95 22H85M118 39L127 19H137M70 73l-14 31H43M89 73l-2 31h11M97 72l18 30h14M131 67l27-39" fill="none"/><path d="M140 54Q123 21 167 13Q172 46 140 54" fill="#819763"/><circle cx="124" cy="53" r="3" fill="white"/>'
  }
]

export function suggestFable(highlights, rows) {
  const cited = new Set(highlights.flatMap(item => item.ids || []))
  const eligible = rows.filter(r => cited.has(r.id) && !r.private && !r.storyExcluded)
  const matches = tales.map(tale => ({
    tale, ids: [...new Set(eligible.filter(r => tale.clue.test(r.text)).map(r => r.id))]
  })).sort((a,b) => b.ids.length - a.ids.length)
  if (matches[0].ids.length < 2 || matches[0].ids.length === matches[1].ids.length) return null
  return matches[0]
}

export function cardSVG(tale) {
  if (!tales.includes(tale)) throw Error('Unknown fable')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 490" width="800" height="980" color="${tale.ink}">
  <rect width="400" height="490" rx="22" fill="${tale.paper}"/>
  <rect x="14" y="14" width="372" height="462" rx="15" fill="none" stroke="currentColor" opacity=".35"/>
  <g text-anchor="middle" fill="currentColor" font-family="Georgia,serif">
  <text x="200" y="51" font-family="sans-serif" font-size="11" letter-spacing="3">MY YEAR IN FABLES</text>
  <circle cx="200" cy="163" r="87" fill="#fffdf4" opacity=".62"/>
  <g transform="translate(80 81) scale(1.33)" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${tale.art}</g>
  <text x="200" y="289" font-size="${tale.name.length>15?30:39}">${tale.name.replace('&','&amp;')}</text>
  <text x="200" y="318" font-family="sans-serif" font-size="11" letter-spacing="2">${tale.theme.toUpperCase()}</text>
  <text font-size="22" font-style="italic"><tspan x="200" y="369">${tale.line[0]}</tspan><tspan x="200" y="396">${tale.line[1]}</tspan></text>
  <text x="200" y="451" font-size="16">Yearleaf · Echo</text></g></svg>`
}

export function finale(out, slides, rows, evidence) {
  const panel = node(out,'section','','finale')
  node(panel,'small','EPILOGUE  /  A FABLE FOR YOUR YEAR')
  const title = node(panel,'h3','Who walked through this year with you?')
  title.tabIndex = -1
  const slot = node(panel,'div')
  const match = suggestFable(slides,rows)
  function reveal(tale) {
    slot.replaceChildren()
    const suggested = tale && match?.tale === tale
    title.textContent = suggested ? 'Echo’s pick for your year' : tale ? 'Your own interpretation' : 'Choose your fable'
    const layout = node(slot,'div','','fableLayout')
    if (tale) {
      const img = node(layout,'img','','animate-in')
      img.alt = tale.name + '. ' + tale.theme + '. ' + tale.line.join(' ')
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cardSVG(tale))
    }
    const detail = node(layout,'div')
    if (!match) node(detail,'p','I couldn’t find a clear pattern across two or more public sources. Choose the story that feels right to you.')
    if (tale) {
      node(detail,'small',suggested ? 'WHY THIS MIGHT FIT' : 'YOUR CHOICE')
      node(detail,'p','From “' + tale.book + '”. ' + (suggested ? tale.why : tale.why.split('. ').slice(1).join('. ')))
      if (suggested) evidence(detail,{ids:match.ids})
      node(detail,'p',tale.next,'nextYear')
      const link = node(detail,'a','Download illustrated card')
      link.href = layout.querySelector('img').src
      link.download = 'Yearleaf-' + tale.name.replaceAll(' ','-').replace('&','and') + '.svg'
      node(detail,'p','Only the illustration, character and original Yearleaf text are included.','hint')
    }
    const label = node(detail,'label','Choose another character')
    const pick = node(label,'select')
    if (!tale) node(pick,'option','Select a fable').value = ''
    tales.forEach((option,i) => {
      const el = node(pick,'option',option.name + (match?.tale===option ? ' · Echo’s pick' : ''))
      el.value = String(i)
      el.selected = option===tale
    })
    pick.onchange = () => reveal(tales[pick.value])
    title.focus({preventScroll:true})
    panel.scrollIntoView({block:'nearest'})
  }
  node(slot,'p','A story for this year, not a personality test. Echo looks for recurring words in cited public entries.')
  button(slot,'Reveal my character',()=>reveal(match?.tale),'primary')
}
