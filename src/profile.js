// Optional device-local credential. No account API or recovery endpoint.
// Only an authenticated decryption can unlock an existing protected profile.
const KEY='lightbike.profile.1', enc=new TextEncoder(), dec=new TextDecoder()
const bin=a=>Uint8Array.from(atob(a),c=>c.charCodeAt(0))
function b64(a){
  let data=''
  for(let i=0;i<a.length;i+=16384)data+=String.fromCharCode(...a.subarray(i,i+16384))
  return btoa(data)
}
async function derive(pass,salt){
  const key=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
const read=()=>localStorage.getItem(KEY)
let record, saved, key, salt, revision=0, write=Promise.resolve(), broken=false
export const profile={name:'',color:0,muted:false,quality:'Auto'}
export const secure=()=>!!key
export function vault(notify){
  const modal=document.createElement('dialog')
  modal.id='account'
  modal.innerHTML=`<form method="dialog" style="width:auto">
  <div class="kicker"><em></em> THIS DEVICE</div><h2>Rider profile</h2>
  <p class="desc"></p>
  <div class="password"><input aria-label="Device passphrase" type="password" placeholder="Passphrase" minlength="8" maxlength="256" class="field" style="margin-top:18px;color:white" autocomplete="new-password"></div>
  <p class="error" role="alert" style="color:#ff9da8"></p>
  <button class="go confirm" type="submit"></button>
  <button type="button" class="cancel">Back</button><button type="button" class="clear">Erase profile</button>
  </form>`
  document.body.appendChild(modal)
  const el=q=>modal.querySelector(q), input=el('input'), confirm=el('.confirm'), cancel=el('.cancel')
  let mode, locked=false
  function render(next) {
    mode=next;el('.error').textContent='';input.value=''
    input.disabled=mode==='info'||mode==='clear'
    input.autocomplete=mode==='unlock'?'current-password':'new-password'
    input.required=!input.disabled;input.hidden=input.disabled
    el('h2').textContent={unlock:'Unlock rider',protect:'Rider profile',info:'Rider profile',clear:'Erase profile?'}[mode]
    el('.desc').textContent={
      unlock:'Enter your local passphrase to ride. No reset email or cloud backup is available.',
      protect:'Your callsign, friends and recent messages stay in this browser. Add an optional passphrase of at least 8 characters to encrypt them and require sign-in on reload. Lost passphrases cannot be recovered.',
      info:'Your local profile is unlocked. Lock it before handing this device to someone else. Clearing browser storage erases this profile.',
      clear:'This permanently erases the local rider, saved friends and messages from this browser. There is no recovery.'
    }[mode]
    confirm.textContent={unlock:'UNLOCK',protect:'SET PASSPHRASE',info:'LOCK NOW',clear:'ERASE LOCAL DATA'}[mode]
    cancel.hidden=mode==='unlock';el('.clear').hidden=mode==='clear'
    if(!modal.open)modal.showModal()
    if(!input.disabled)input.focus()
  }
  function save(){
    if(locked||broken)return Promise.resolve(false)
    const seq=++revision,data=JSON.stringify(profile), k=key, s=salt
    write=write.then(async()=>{
      if(revision!==seq)return false
      let payload
      if(k){
        const iv=crypto.getRandomValues(new Uint8Array(12))
        const bytes=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},k,enc.encode(data)))
        payload={salt:b64(s),iv:b64(iv),bytes:b64(bytes)}
      }else payload={local:JSON.parse(data)}
      if(seq!==revision)return false
      if(read()!==saved){notify('Profile changed in another tab. Reload to update.');return false}
      const next=JSON.stringify(payload)
      localStorage.setItem(KEY,next);saved=next;record=payload;return true
    }).catch(()=>{notify('Storage unavailable. Changes are temporary.');return false})
    return write
  }
  let done
  const ready=new Promise(resolve=>done=resolve)
  try {
    saved=read()
    record=JSON.parse(saved||'{}')
    if(record.bytes){locked=true;render('unlock')}
    else {if(record.local)Object.assign(profile,record.local);done()}
  } catch {broken=true;notify('Local storage unavailable. Using a temporary rider.');done()}
  modal.oncancel=e=>{if(locked)e.preventDefault()}
  cancel.onclick=()=>{if(locked)render('unlock');else modal.close()}
  el('.clear').onclick=()=>render('clear')
  el('form').onsubmit=async e=>{
    e.preventDefault();if(confirm.disabled)return
    confirm.disabled=cancel.disabled=el('.clear').disabled=true
    try{
      if(mode==='clear'){
        ++revision;await write
        if(read()!==saved)throw Error()
        localStorage.removeItem(KEY);location.reload();return
      }
      if(mode==='info'){await save();location.reload();return}
      if(mode==='unlock'){
        const s=bin(record.salt), k=await derive(input.value,s)
        const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bin(record.iv)},k,bin(record.bytes))
        Object.assign(profile,JSON.parse(dec.decode(data)));key=k;salt=s;locked=false;done()
      }else{
        salt=crypto.getRandomValues(new Uint8Array(16));key=await derive(input.value,salt)
        if(!await save()){key=null;throw Error()}
        notify('Passphrase set. Sign in on your next visit.')
      }
      input.value='';modal.close()
    }catch{el('.error').textContent=locked?'Could not unlock. Check your passphrase.':'Unable to save. Reload or check browser storage.'}
    finally{confirm.disabled=cancel.disabled=el('.clear').disabled=false}
  }
  modal.onclose=()=>{input.value=''}
  return {ready,save,open(){if(!locked)render(key?'info':'protect')}}
}
