import {prompt, validate} from './core.mjs'

async function gemini(key, input, signal) {
  const url='https://generativelanguage.googleapis.com/v1beta/'
  const headers={'x-goog-api-key':key,'Content-Type':'application/json'}
  const get = async (path, options={})=>{
    const response=await fetch(url+path,{...options,headers,signal,redirect:'error'})
    if (!response.ok) throw Error('Gemini returned '+response.status+'. Check your key, model access and quota.')
    return response.json()
  }
  const {models}=await get('models?pageSize=100')
  const model=models.filter(m=>/^models\/gemini-\d+(\.\d+)?-flash$/.test(m.name) &&
    m.supportedGenerationMethods.includes('generateContent')).sort((a,b)=>b.name.localeCompare(a.name,undefined,{numeric:true}))[0]
  if (!model) throw Error('No stable Gemini Flash model available for this key.')
  const result=await get(model.name+':generateContent',{method:'POST',body:JSON.stringify({
    contents:[{parts:[{text:input}]}],generationConfig:{responseMimeType:'application/json'}
  })})
  return result.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text).join('') || ''
}

export async function generate(rows, task, question, previous, key, signal) {
  const input=prompt(rows,task,question,previous)
  let raw
  if (key) raw=await gemini(key,input,signal)
  else {
    const api=globalThis.LanguageModel
    if (!api || await api.availability()!=='available') throw Error('On-device AI unavailable. Choose Gemini with your own key, or try the guided example.')
    const session=await api.create({signal})
    try { raw=await session.prompt(input,{signal}) } finally {session.destroy()}
  }
  try {return validate(raw,rows)} catch {throw Error('Could not verify the response format or citations. Try again with fewer notes.')}
}
