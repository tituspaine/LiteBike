import {guns,equipped} from './ground.js'
const $=id=>document.getElementById(id)
const set=(id,text)=>{if($(id).textContent!==text)$(id).textContent=text}
const mods=['Standard','Fast reload','Extended mag']

// The authoritative frame stays untouched. Only the camera and minimap
// receive a spectator view, so the dead pilot cannot control another seat.
export function watchedFrame(f,id){
  if(!f.me.dead||!f.me.team||f.phase!=='live')return f
  const mate=p=>p.team===f.me.team&&p.id!==f.me.id&&!p.dead
  const p=f.players.find(p=>p.id===id&&mate(p))||f.players.find(mate)
  if(!p)return f
  return {...f,me:p,pitch:p.pitch||0,zoom:false,moving:Math.min(1,p.speed/6.7),spectating:true}
}
export function redeploy(hud,choose){
  const d=document.createElement('section')
  d.id='respawnDeck'
  d.hidden=true
  d.innerHTML=`<div id="watchBar">
    <button id="watchPrev" aria-label="Previous teammate">‹</button>
    <div><div id="watchName"></div><div id="watchState"></div></div>
    <button id="watchNext" aria-label="Next teammate">›</button>
    </div><div id="kitTray">
    <div id="respawnLabel"></div><div id="kitGuns"></div><button id="kitMod"></button>
    <div id="kitDetail"></div></div>`
  hud.append(d)
  let frame,watch,selected=0,mod=0,pending,live=false
  function switchBy(n){
    if(!frame?.me.team)return
    const team=frame.players.filter(p=>p.team===frame.me.team&&!p.dead)
    watch=team[(team.findIndex(p=>p.id===watch)+n+team.length)%team.length]?.id
  }
  $('watchPrev').onclick=()=>switchBy(-1)
  $('watchNext').onclick=()=>switchBy(1)
  const input=e=>{
    if(!live||document.querySelector('dialog[open]')||e.repeat)return
    if(e.key==='ArrowLeft'||e.key==='ArrowRight')switchBy(e.key==='ArrowLeft'?-1:1)
    else if(frame.mode!=='snipers'&&/^[1-4]$/.test(e.key))select(Number(e.key)-1,mod)
  }
  document.addEventListener('keydown',input)
  function select(primary,m){
    if(!live||frame.mode==='snipers'||frame.me.respawn<=.15)return
    selected=primary;mod=m
    pending=performance.now()+900
    choose(10+selected*3+mod)
  }
  for(let i=0;i<4;i++){
    const key=document.createElement('button')
    key.textContent=guns[i].name
    key.onclick=()=>select(i,mod)
    $('kitGuns').append(key)
  }
  $('kitMod').onclick=()=>select(selected,(mod+1)%3)
  return {
    view(f,cause){
      const m=f.me,down=f.phase==='live'&&m.dead&&f.mode!=='range'
      if(!down){
        if(live){d.hidden=true;frame=null;live=false;hud.classList.remove('watching')}
        return f
      }
      if(!live){
        live=true;d.hidden=false;pending=0;watch=null
        if(document.pointerLockElement)document.exitPointerLock()
        hud.classList.add('watching')
        $('kitGuns').hidden=$('kitMod').hidden=f.mode==='snipers'
      }
      frame=f
      const view=watchedFrame(f,watch)
      const hasMate=view!==f
      watch=hasMate?view.me.id:null
      const swap=hasMate&&f.players.some(p=>!p.dead&&p.id!==watch&&p.team===m.team)
      $('watchPrev').hidden=$('watchNext').hidden=!swap
      set('watchName',hasMate?'WATCHING  /  '+view.me.name+(view.me.bot?' · AI':''):m.team?'WAITING FOR SQUAD':'SUIT OFFLINE')
      set('watchState',cause&&m.respawn>8.5?cause:hasMate?view.me.hp+' HP  ·  '+guns[view.me.weapon].name+'  ·  '+view.me.ammo+' RDS':cause||'Rebuilding suit')
      if(pending&&m.primary===selected&&m.mod===mod)pending=0
      if(!pending||performance.now()>pending){
        selected=m.primary;mod=m.mod;pending=0
      }
      set('respawnLabel','REDEPLOY  /  '+Math.ceil(m.respawn)+'s')
      for(const [i,b] of Array.from($('kitGuns').children).entries()){
        const active=String(i===selected)
        if(b.getAttribute('aria-pressed')!==active)b.setAttribute('aria-pressed',active)
      }
      set('kitMod',mods[mod]+'  ›')
      const kit=equipped(selected,mod)
      set('kitDetail',(pending?'Sending…':f.mode==='snipers'?'Atlas only':guns[selected].name)+'  /  '+kit.mag+' rounds  ·  '+kit.reload+'s reload')
      return view
    },
    close(){document.removeEventListener('keydown',input)}
  }
}
