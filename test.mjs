import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parse,eligible,prompt,validate} from './core.mjs'
const rows=[{id:1,text:'March launch'},{id:2,text:'secret',private:true}]
test('share context excludes private entries and follow-ups',()=>{
 const subset=eligible(rows,'story')
 assert.equal(subset.length,1)
 assert.doesNotMatch(prompt(subset,'story','secret','secret'),/secret/)
 assert.throws(()=>prompt([],'story'))
})
test('rejects fabricated citations and downgrades weak support',()=>{
 const check=ids=>validate(JSON.stringify({items:[{title:'a',body:'b',ids,support:'strong'}]}),rows)
 assert.throws(()=>check([3]))
 assert.equal(check([1,1])[0].support,'limited')
 assert.equal(check([1,2])[0].support,'strong')
})
test('calendar, CSV, notes and input bounds',()=>{
 assert.deepEqual(parse('BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20260903\nSUMMARY:Launch\nEND:VEVENT'),['2026-09-03 Launch'])
 assert.match(parse('date,value\nJan,15')[0],/Jan,15/)
 assert.deepEqual(parse('a\n\nb'),['a','b'])
 assert.throws(()=>parse(' '))
 assert.throws(()=>parse('a'.repeat(32001)))
})

test('a story request independently filters raw inputs',()=>{
 assert.doesNotMatch(prompt(rows,'story','secret','secret'),/secret/)
 assert.match(prompt(rows,'plan','','revised interpretation'),/revised interpretation/)
 assert.throws(()=>validate('{"items":[]}',rows))
})

import {example,notes,privateIds} from './example.mjs'
test('sample covers all months and only cites public evidence in the story',()=>{
 const records=notes.map((text,i)=>({text,id:i+1,private:privateIds.includes(i+1)}))
 assert.equal(new Set(notes.map(s=>s.slice(3,6))).size,12)
 assert.equal(eligible(records,'story').length,24)
 for(const [task,items] of Object.entries(example)){
   validate(JSON.stringify({items}),eligible(records,task))
 }
 const share=prompt(records,'story')
 assert.doesNotMatch(share,/dental|Pune/)
})

import {createBook,openBook,seal} from './vault.mjs'
test('notebook round trip, fresh IV, wrong password and tampering',async()=>{
 const password='fictional test passphrase'
 const {key,salt}=await createBook(password)
 const book={draft:'private sentence'}
 const saved=await seal(key,salt,book)
 assert.doesNotMatch(saved,/private sentence/)
 assert.notEqual(saved,await seal(key,salt,book))
 assert.deepEqual((await openBook(password,saved)).book,book)
 await assert.rejects(openBook('wrong password',saved))
 const altered=JSON.parse(saved)
 altered.data[0]^=1
 await assert.rejects(openBook(password,JSON.stringify(altered)))
})
