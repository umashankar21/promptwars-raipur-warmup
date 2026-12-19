// One encrypted notebook per browser. No passphrase, key or AI credential is persisted.
const encoder=new TextEncoder()
const random=n=>crypto.getRandomValues(new Uint8Array(n))
export async function derive(password,salt){
  const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},
    material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export async function seal(key,salt,data){
  const iv=random(12)
  const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(JSON.stringify(data)))
  return JSON.stringify({salt:[...salt],iv:[...iv],data:[...new Uint8Array(bytes)]})
}
export async function openBook(password,stored){
  const {salt,iv,data}=JSON.parse(stored)
  const key=await derive(password,new Uint8Array(salt))
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(iv)},key,new Uint8Array(data))
  return {key,salt:new Uint8Array(salt),book:JSON.parse(new TextDecoder().decode(bytes))}
}
export async function createBook(password){
  const salt=random(16)
  return {key:await derive(password,salt),salt}
}