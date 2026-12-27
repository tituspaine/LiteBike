import {isGround} from './ground.js'
import {sites} from './space-kit.js'
import {MAPS} from './prematch.js'
// World text is public. Clan traffic is encrypted on the device before it
// leaves for the ephemeral relay. Personal conversations use Social/WebRTC.
const utf=new TextEncoder(), fromUtf=new TextDecoder()
const unpack=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0))
const pack=a=>btoa(String.fromCharCode(...a))
const el=(tag,name='',css='')=>{const n=document.createElement(tag);n.textContent=name;n.className=css;return n}
const ranks=['Any','Bronze','Silver','Gold','Platinum','Apex']
async function secretFor(s){
  const bytes=unpack(s)
  const key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt'])
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  const channel=[...digest].map(n=>n.toString(16).padStart(2,'0')).join('')
  return {channel, key}
}
async function encode(text,key){
  if(!key)return text
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,utf.encode(text))
  return pack([...iv,...new Uint8Array(cipher)])
}
async function decode(text,key){
  if(!key)return text
  const raw=unpack(text)
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12)},key,raw.slice(12))
  return fromUtf.decode(bytes)
}
export function comms({profile,modes,names,privateChat,join,manage,canJoin}){
  const box=el('dialog','','sheet');box.id='comms'
  box.innerHTML=`<button class="icon x" aria-label="Close chat"><svg><use href="#close"/></svg></button>
    <div class="talkTabs"><button data-ch="world">World</button><button data-ch="clan">Clan</button><button data-ch="direct">Private + voice</button></div>
    <div class="chatInfo"><span></span><button class="smallBtn silence">Mute</button></div>
    <div class="publicLog" aria-live="polite"></div>
    <form autocomplete="off"><input maxlength="180" enterkeyhint="send" aria-label="Message"><button>Send</button></form>
    <div class="channelStatus"></div>`
  document.body.append(box)
  const $=q=>box.querySelector(q),form=$('form'),status=$('.channelStatus'),entry=$('input'),log=$('.publicLog'),send=$('form button'),info=$('.chatInfo span'),mute=$('.silence')
  let ws,scope,draft,serial=0,self,muted=false,lastKey
  const blocked=new Set()
  const end=()=>{++serial;ws?.close();ws=null;self=null}
  function render(id,text){
    if(muted||blocked.has(id))return
    const row=el('div','','messageLine'),own=id===self
    const label=el('button',own?'You':'#'+id.slice(0,6),own?'mine':'')
    label.disabled=own
    label.title=own?'You':'Mute this rider'
    label.onclick=()=>{
      blocked.add(id)
      for(const n of log.children)if(n.dataset.from===id)n.hidden=true
      status.textContent='Rider muted for this chat session.'
    }
    row.dataset.from=id
    row.append(label)
    let invitation
    if(text.startsWith('LB1 ')) {
      try{
        const val=JSON.parse(text.slice(4))
        if(typeof val.code==='string'&&/^[a-f0-9]{32}$/.test(val.code)&&modes.includes(val.mode)&&ranks.includes(val.rank))invitation=val
      }catch{}
    }
    if(invitation){
      const i=invitation
      const seats=[2,4,6].includes(i.capacity)?i.capacity:6
      const cap=modes.indexOf(i.mode)>=5&&i.mode!=='solo'?seats/2+'v'+seats/2:seats+(isGround(i.mode)?' players':' riders')
      const stage=isGround(i.mode)?sites[i.map]||'Random sector':Number.isInteger(i.map)&&MAPS[i.map]?MAPS[i.map].name:'Vote'
      const title=names[modes.indexOf(i.mode)]
      const msg=el('span',[isGround(i.mode)?'Space War · '+title.replace(' 3v3',''):title,cap,stage,i.rank==='Any'?'All ranks':i.rank].join(' · '))
      const b=el('button',own?'Your room':'Join room','smallBtn join')
      b.disabled=own
      b.onclick=()=>{
        if(!canJoin()){status.textContent='Leave your current match or room first.';return}
        box.close();join(i.code)
      }
      row.append(msg,b)
    }else row.append(el('span',text))
    log.append(row)
    while(log.childElementCount>60)log.firstElementChild.remove()
    log.scrollTop=log.scrollHeight
  }
  function label(){
    info.textContent=(scope==='world'?'World · public':(profile.clan?.name||'Clan')+' · encrypted')+(self?'   /   #'+self.slice(0,6):'')
    mute.textContent=muted?'Unmute':'Mute'
    mute.setAttribute('aria-pressed',muted)
    log.hidden=muted
    if(muted)status.textContent='Incoming messages muted.'
  }
  async function open(ch='world',invite){
    end()
    const n=serial
    scope=ch;draft=invite;muted=false
    if(!box.open)box.showModal()
    for(const b of box.querySelectorAll('[data-ch]'))b.setAttribute('aria-pressed',b.dataset.ch===scope)
    entry.value='';form.hidden=false;entry.disabled=!!draft;send.disabled=true
    entry.placeholder=draft?names[modes.indexOf(draft.mode)]+' · '+draft.rank+' rank':'Message '+(ch==='world'?'the world':'clan')
    send.textContent=draft?'Post invite':'Send'
    mute.hidden=false;log.replaceChildren();label()
    status.textContent='Connecting…'
    if(ch==='clan'&&!profile.clan?.chatKey){
      form.hidden=mute.hidden=true
      status.textContent=''
      log.append(el('p',profile.clan?'Reconnect with your clan founder in Private to sync the chat key.':'Create a clan at level 3 or accept a friend’s invite to join.'))
      const b=el('button','Bike clans','smallBtn')
      b.onclick=()=>{box.close();manage()};log.append(b);return
    }
    let key,channel='world'
    try{
      if(ch==='clan'){
        lastKey=profile.clan.chatKey
        const secret=await secretFor(lastKey)
        key=secret.key;channel=secret.channel
      }
      if(serial!==n)return
      const url=new URL('/chat',location.href);url.protocol=url.protocol==='https:'?'wss:':'ws:'
      url.searchParams.set('channel',channel)
      const s=ws=new WebSocket(url)
      s.onmessage=async e=>{
        if(serial!==n)return
        if(e.data==='!'){status.textContent='Slow down a little. Try again in a moment.';return}
        try{
          const [id,body]=JSON.parse(e.data)
          if(!body){
            self=id;label();send.disabled=false
            status.textContent=draft?(scope==='world'?'Everyone in World can join this room.':'Send this room link to your clan.'):'Live only · Tap a rider ID to mute.'
            return
          }
          const text=await decode(body,key)
          if(n===serial)render(id,text)
        }catch{}
      }
      s.onclose=()=>{
        if(serial!==n)return
        status.textContent='Disconnected. Tap the channel to reconnect.';send.disabled=true
      }
      form.onsubmit=async e=>{
        e.preventDefault()
        const text=draft?'LB1 '+JSON.stringify(draft):entry.value.trim()
        if(!text||send.disabled||s.readyState!==1)return
        send.disabled=true
        try{
          const payload=await encode(text,key)
          if(serial!==n)return
          s.send(payload)
          status.textContent=draft?'Invitation sent.':'Live only · Tap a rider ID to mute.'
          entry.value='';entry.disabled=false;entry.placeholder='Message';draft=null;send.textContent='Send'
        }catch{status.textContent='Could not send. Reopen the channel.'}
        setTimeout(()=>{if(serial===n&&s.readyState===1)send.disabled=false},960)
      }
    }catch{if(serial===n)status.textContent='Chat unavailable. Check your connection.'}
  }
  mute.onclick=()=>{muted=!muted;status.textContent='Live only · Tap a rider ID to mute.';label()}
  box.querySelectorAll('[data-ch]').forEach(b=>b.onclick=()=>{
    if(b.dataset.ch==='direct'){box.close();privateChat()}
    else open(b.dataset.ch)
  })
  $('.x').onclick=()=>box.close()
  box.onclose=()=>{if(!box.open){end();log.replaceChildren();entry.value='';blocked.clear();draft=null}}
  window.addEventListener('clanchange',()=>{if(box.open&&scope==='clan'&&profile.clan?.chatKey!==lastKey)open('clan')})
  return {open,close:()=>{end();box.close()}}
}
