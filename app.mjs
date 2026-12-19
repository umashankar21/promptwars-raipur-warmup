import {parse,eligible,prompt,validate} from './core.mjs'
import {generate} from './ai.mjs'
import {example,notes,privateIds} from './example.mjs?v=26'
const $=id=>document.getElementById(id)
const out=$('output'), mode=$('mode')
mode.value='manual'
let rows=[], page='review', results={}, active, sequence=0, guided=false
function node(parent,tag,text,cls=''){
 const el=document.createElement(tag)
 el.textContent=text
 el.className=cls
 parent.append(el)
 return el
}
function button(parent,text,action,cls){
 const b=node(parent,'button',text,cls)
 b.onclick=action
 return b
}
function status(message){ $('status').textContent=message }
function stop(){
 active?.abort()
 active=null
 $('cancel').hidden=true
}
function change(){
 stop()
 guided=false
 if(mode.value==='sample')mode.value='manual'
 results={}
 status('Evidence or engine changed. Generate a fresh review.')
 render()
}
function sources(){
 $('count').textContent=rows.length || ''
 $('sources').replaceChildren()
 for(const row of rows){
  const box=node($('sources'),'div','#'+row.id+' · '+row.text,'source')
  box.tabIndex=-1
  box.id='source'+row.id
  const line=node(box,'div','','line')
  const label=node(line,'label',' Private')
  const check=document.createElement('input')
  check.type='checkbox'
  check.checked=row.private
  check.setAttribute('aria-label','Private entry '+row.id)
  label.prepend(check)
  check.onchange=()=>{row.private=check.checked;change();$('source'+row.id).querySelector('input').focus()}
  button(line,'Remove',()=>{rows=rows.filter(r=>r!==row);change();$('notes').focus()}).setAttribute('aria-label','Remove entry '+row.id)
 }
}
function add(text){
 const values=parse(text)
 const current=guided?[]:rows
 if(current.length+values.length>150 || [...current.map(r=>r.text),...values].join('').length>32000) throw Error('Too much material. Use a smaller batch.')
 rows=current.concat(values.map(text=>({text,id:++sequence,private:false})))
 change()
 status('Entries added. Check privacy before analysis.')
}
$('add').onclick=()=>{try{add($('notes').value);$('notes').value=''}catch(e){status(e.message)}}
$('file').onchange=async e=>{
 const file=e.target.files[0]
 e.target.value=''
 if(!file)return
 try{
  if(file.size>32000)throw Error('Choose a file under 32 KB.')
  add(await file.text())
 }catch(e){status(e.message)}
}
$('demo').onclick=()=>{
 if(rows.length&&!guided&&!confirm('Replace your evidence with fictional examples?'))return
 stop()
 sequence=notes.length
 rows=notes.map((text,i)=>({text,id:i+1,private:privateIds.includes(i+1)}))
 guided=true
 mode.value='sample'
 $('key').value=''
 results={review:example.review}
 status('Guided example · prewritten, no AI request.')
 show('review')
}
$('reset').onclick=()=>{if(confirm('Clear all notes, results and key?')){stop();rows=[];results={};sequence=0;guided=false;mode.value='manual';$('key').value=$('notes').value='';status('Session cleared.');show('review');$('notes').focus()}}
mode.onchange=()=>{
 if(mode.value==='sample'){mode.value='manual';change();$('demo').click();return}
 if(mode.value!=='cloud')$('key').value=''
 change()
}
$('cancel').onclick=()=>{stop();status('Cancelled.')}
$('review').onclick=()=>run('review')
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>show(b.dataset.page))
function show(next){
 workspace()
 page=next
 render()
 if(matchMedia('(max-width:800px)').matches && rows.length)$('status').scrollIntoView({block:'center'})
}
async function run(task,question=''){
 if(!rows.length)return status('Add entries or load the example first.')
 const input=eligible(rows,task)
 if(!input.length)return status('All entries are private. No story can be created.')
 if(task==='ask'&&!question.trim())return status('Enter a question or correction.')
 if(mode.value==='manual'){
   stop()
   show(task)
   const instructions=prompt(input,task,question,results.ask||results.review)
   const panel=node(out,'section','','card')
   node(panel,'h3','Use your AI chat')
   node(panel,'p','Review this prompt before sharing. '+(task==='story'?'Start a new temporary chat without earlier context. Only public records are included.':'Includes private entries. Send only if you consent to sharing with your provider.'))
   node(panel,'label','1. Copy into a fresh AI conversation').htmlFor='instructions'
   const source=node(panel,'textarea','')
   source.id='instructions';source.readOnly=true;source.rows=6;source.value=instructions
   button(panel,'Copy prompt',async()=>{
     try{await navigator.clipboard.writeText(instructions);status('Prompt copied. Paste it in your AI chat.')}
     catch {source.select();status('Use your keyboard to copy the selected text.')}
   })
   node(panel,'label','2. Paste the complete JSON reply').htmlFor='reply'
   const reply=node(panel,'textarea','')
   reply.id='reply';reply.rows=5;reply.maxLength=24000
   const feedback=node(panel,'p','')
   feedback.setAttribute('role','alert')
   button(panel,'Check and display',()=>{
     try{
       const items=validate(reply.value,input)
       if(task==='review')results={}
       results[task]=items
       if(task==='ask'){results.question=question;results.plan=null}
       status('Imported from your chat. Check each cited source.')
       show(task)
     }catch{feedback.textContent='Invalid JSON or unknown source. Ask the chat to return the requested JSON with only the supplied IDs.'}
   },'primary')
   source.focus()
   return
 }
 const key=mode.value==='cloud'?$('key').value.trim():''
 if(mode.value==='cloud'&&!key)return status('Enter your Gemini API key.')
 stop()
 const request=active=new AbortController()
 const timer=setTimeout(()=>request.abort(),60000)
 $('cancel').hidden=false
 status('Reading '+input.length+' entries…')
 try{
  const items=guided?example[task]:await generate(input,task,question,results.ask||results.review,key,request.signal)
  if(active!==request)return
  if(task==='review')results={}
  results[task]=items
  if(task==='ask'){results.question=question;results.plan=null}
  status(guided?'Prewritten example · choose an AI engine for live analysis.':'Generated from '+input.length+' entries. Check the cited sources.')
  show(task)
 }catch(e){
  if(active===request)status(request.signal.aborted?'Timed out. Try fewer entries.':e.message)
 }finally{clearTimeout(timer);if(active===request)stop()}
}
function render(){
 sessionLabel()
 sources()
 $('cloud').hidden=mode.value!=='cloud'
 $('engine').textContent=guided?'Prewritten walkthrough. Editing a source exits example mode.':mode.value==='manual'?'Copy a prepared prompt into your AI chat, then paste the response back.':mode.value==='local'?'Requires a browser with an installed Prompt API model. No upload.':''
 document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-current',String(page===b.dataset.page)))
 out.replaceChildren()
 if(!rows.length){
  const box=node(out,'div','','empty')
  node(box,'small','01   /   BEGIN')
  node(box,'h2','Start with a few moments.')
  node(box,'p','Add dated notes or a calendar export. Open the evidence behind each pattern and question the interpretation.')
  node(box,'p','Meet a product designer in Raipur building a booking app for repair shops. Explore 26 fictional entries from January to December 2026, including two marked private.','hint')
  button(box,'Explore a sample year →',()=>$('demo').click(),'primary')
  return
 }
 node(out,'small',guided?'GUIDED EXAMPLE · PREWRITTEN':mode.value==='cloud'?'GEMINI FLASH':mode.value==='manual'?'YOUR AI CHAT':'ON-DEVICE AI')
 node(out,'h2',({review:'Your year in focus',ask:'Challenge a conclusion',plan:'Experiments for next year',story:'Your shareable story'})[page])
 if(guided){
  node(out,'p','Raipur · Product designer · 2026 · 26 fictional records · 2 private','hint')
  button(out,'Analyze this sample with my AI',()=>{mode.value='manual';change();run('review')})
 }
 if(page==='ask'){
  if(guided)button(out,'Was it launches or missing support cover?',()=>run('ask','Was it launches or missing support cover?'))
  else{
   const label=node(out,'label','Ask a question or correct an assumption')
   label.htmlFor='question'
   const q=node(out,'textarea','')
   q.id='question';q.maxLength=800;q.placeholder='Which months drained me most, and why?'
   button(out,'Ask analyst',()=>run('ask',q.value),'primary')
  }
  if(results.question)node(out,'p',results.question)
 }
 if(page==='story')node(out,'p',eligible(rows,page).length+' public entries. Private records and conversation history are excluded. Review the text before sharing.')
 if(page!=='ask'&&!results[page])button(out,({review:'Analyze entries',plan:'Build my plan',story:'Create story'})[page],()=>run(page),'primary')
 for(const item of results[page]||[]){
  const card=node(out,'section','','card')
  node(card,'small',item.support==='strong'?'MULTIPLE SOURCES':'LIMITED EVIDENCE')
  node(card,'h3',item.title)
  node(card,'p',item.body)
  const links=node(card,'div','','line')
  for(const id of item.ids)button(links,'Source '+id,()=>$('source'+id).focus(),'chip')
 }
 if(results[page]){
  const line=node(out,'div','','line')
  if(page==='story'){
   const story=results.story.map(i=>i.title+'\n'+i.body).join('\n\n')
   button(line,'Copy story',async()=>{try{await navigator.clipboard.writeText(story);status('Story copied.')}catch{status('Clipboard unavailable. Download the text instead.')}},'primary')
   const link=node(line,'a','Download text')
   link.download='my-year.txt'
   link.href='data:text/plain;charset=utf-8,'+encodeURIComponent(story)
  }else{
   if(page==='review')button(line,'Ask a follow-up',()=>show('ask'))
   button(line,page==='plan'?'Create story →':'Build my plan →',()=>run(page==='plan'?'story':'plan'),'primary')
  }
 }
}
import {createBook,openBook,seal} from './vault.mjs'
const storageName='yearleaf.notebook.v1'
let vault=null, snapshot='', stored=''
function sessionLabel(){
 $('session').textContent=guided?'Fictional sample':vault?'Unlocked · Save before leaving':'Guest · Session only'
 $('account').textContent=vault?'Lock': 'My notebook'
 $('save').hidden=!vault||guided
 $('reset').hidden=$('workspace').hidden
 $('begin').textContent=rows.length?'Resume review →':'Start my review ↗'
}
function workspace(){
 $('landing').hidden=true
 $('workspace').hidden=false
 sessionLabel()
}
$('home').onclick=()=>{
 $('workspace').hidden=true
 $('landing').hidden=false
 sessionLabel()
 window.scrollTo(0,0)
}
$('begin').onclick=()=>{
 workspace()
 $('workspaceTitle').focus()
}
$('explore').onclick=()=>$('demo').click()
document.querySelectorAll('.tile').forEach((tile,i)=>tile.onclick=()=>{
 if(rows.length&&!guided)return $('demo').click()
 $('demo').click()
 const entry=$('source'+[25,16,18][i])
 entry?.focus()
 entry?.scrollIntoView({block:'center'})
})
function current(){
 return JSON.stringify({rows,results,draft:$('notes').value})
}
function notice(message){
 $('notice').textContent=message
 $('notice').scrollIntoView({block:'nearest'})
}
$('save').onclick=async()=>{
 if(!vault||guided)return
 const owner=vault, data=current()
 try{
   const encrypted=await seal(owner.key,owner.salt,JSON.parse(data))
   if(owner!==vault)return
   if(localStorage.getItem(storageName)!==stored)throw Error()
   localStorage.setItem(storageName,encrypted)
   stored=encrypted
   snapshot=data
   notice('Saved on this browser. Lock when you finish.')
 }catch{notice('Save failed. Check storage space or changes in another tab.')}
}
$('account').onclick=()=>{
 if(vault){
   if(!guided&&current()!==snapshot&&!confirm('Lock and discard unsaved changes?'))return
   stop()
   vault=null
   snapshot=stored=''
   rows=[];results={};sequence=0;guided=false
   $('key').value=$('notes').value=''
   $('notice').textContent=''
   status('')
   mode.value='manual'
   page='review'
   render()
   $('home').click()
   return
 }
 try{stored=localStorage.getItem(storageName)}
 catch{return alert('Browser storage is disabled. Guest mode remains available.')}
 $('credentials').reset()
 $('authError').textContent=''
 $('repeat').hidden=!!stored
 $('again').required=!stored
 $('pass').autocomplete=stored?'current-password':'new-password'
 $('authTitle').textContent=stored?'Unlock your notebook':'Create your notebook'
 $('authHelp').textContent=stored?'Unlocking replaces this session with your last save. Only available in this browser.':'One encrypted notebook on this browser. No recovery if you forget your passphrase or clear browser data. Use Save to keep entries, drafts and results.'
 $('unlock').textContent=stored?'Unlock':'Create notebook'
 $('auth').showModal()
 $('pass').focus()
}
$('dismiss').onclick=()=>$('auth').close()
$('auth').onclose=()=>$('credentials').reset()
$('credentials').onsubmit=async event=>{
 event.preventDefault()
 const password=$('pass').value
 if(!stored&&password!==$('again').value){
   $('authError').textContent='Passphrases do not match.'
   return
 }
 $('unlock').disabled=true
 $('authError').textContent='Working…'
 try{
   const opened=stored?await openBook(password,stored):await createBook(password)
   if(!$('auth').open)return
   if(stored){
     stop()
     rows=opened.book.rows
     results=opened.book.results
     sequence=Math.max(0,...rows.map(r=>r.id))
     $('notes').value=opened.book.draft
     $('key').value=''
     mode.value='manual'
     guided=false
     status('')
   }else{
     const empty={rows:[],results:{},draft:''}
     const encrypted=await seal(opened.key,opened.salt,empty)
     if(!$('auth').open||localStorage.getItem(storageName))return
     localStorage.setItem(storageName,encrypted)
     stored=encrypted
   }
   vault={key:opened.key,salt:opened.salt}
   snapshot=JSON.stringify(opened.book||{rows:[],results:{},draft:''})
   $('auth').close()
   workspace()
   page='review'
   render()
   notice('Notebook unlocked. Use Save to keep your work on this browser.')
 }catch{$('authError').textContent=stored?'Could not unlock. Check your passphrase.':'Could not create notebook. Check browser storage and HTTPS.'}
 finally{$('unlock').disabled=false}
}
render()
