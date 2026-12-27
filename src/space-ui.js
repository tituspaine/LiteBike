import {covers,guns,equipped} from './ground.js'
import {sites,playlists,battleModes} from './space-kit.js'
import {visible} from './space-controls.js'
import {dx,dz,bearing} from './heading.js'
const $=id=>document.getElementById(id)
const put=(id,n)=>{if($(id).textContent!==String(n))$(id).textContent=n}
const ally=(a,b)=>a.team&&a.team===b.team
const hit=(x,y,r,c)=>{c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill()}
function radar(c,f,w,h,k,big){
  const m=f.me
  c.save()
  c.translate(w/2-(big?m.x*k:0),h/2-(big?m.z*k:0))
  c.fillStyle='#1d2732';c.fillRect(-32*k,-32*k,64*k,64*k)
  c.lineWidth=1;c.strokeStyle='#ffffff17'
  for(let n=-32;n<=32;n+=4){
    c.beginPath();c.moveTo(n*k,-32*k);c.lineTo(n*k,32*k);c.moveTo(-32*k,n*k);c.lineTo(32*k,n*k);c.stroke()
  }
  const plan=covers(f.map)
  plan.forEach(([x,z,width,depth,,material],i)=>{
    if(f.broken.includes(i))return
    c.fillStyle=material==='glass'?'#83deff':material==='panel'?'#ff9c4e':'#586777'
    c.fillRect((x-width*.5)*k,(z-depth*.5)*k,Math.max(width*k,big?2:4),Math.max(depth*k,big?2:4))
  })
  if(f.zone){
    const z=f.zone
    c.fillStyle=z.team===m.team?'#48e8ff60':z.team?'#f0455a77':'#ffae4566'
    hit(z.x*k,z.z*k,z.r*k,c);c.strokeStyle='#fff';c.lineWidth=big?1:3;c.stroke()
  }
  for(const p of f.players){
    if(p.dead)continue
    const friend=ally(p,m),you=p===m
    if(!you&&!friend&&!visible(f,p))continue
    const color=you?'#92f6ff':friend?'#ffffff':'#ff344b'
    c.fillStyle=color
    const r=big?10:you?18:12
    c.save();c.translate(p.x*k,p.z*k);c.rotate(p.dir*Math.PI/2)
    if(you){
      c.fillStyle='#59f2ff36'
      c.beginPath();c.moveTo(0,0);c.arc(0,0,14*k,-2.32,-.82);c.fill()
    }
    c.fillStyle=color
    c.beginPath();c.moveTo(0,-r);c.lineTo(.75*r,.7*r);c.lineTo(0,.45*r);c.lineTo(-.75*r,.7*r);c.closePath()
    c.strokeStyle='#0009';c.lineWidth=2;c.stroke();c.fill()
    c.restore()
  }
  if(big){
    c.lineWidth=2
    for(const e of f.events)if(e.type==='shot'){
      c.strokeStyle=e.id===m.id?'#ffdb78':'#ff5656'
      c.beginPath();c.moveTo(e.x*k,e.z*k);c.lineTo(e.x2*k,e.z2*k);c.stroke()
    }
  }
  c.restore()
}
export function flatSpace(display,f){
  const {c,w,h,scale}=display
  c.setTransform(scale,0,0,scale,0,0)
  c.fillStyle='#0d141e';c.fillRect(0,0,w,h)
  if(f)radar(c,f,w,h,Math.min(w,h)/(f.zoom?32:69),true)
  else{
    const x=w*(w>h?.705:.5),y=h*(w>h?.51:.32),r=Math.min(w,h)*.33
    const glow=c.createRadialGradient(x-r*.45,y-r*.55,0,x,y,r*1.13)
    glow.addColorStop(0,'#ffd7ad');glow.addColorStop(.5,'#cf663d');glow.addColorStop(.77,'#49162b');glow.addColorStop(.87,'#14101c');glow.addColorStop(1,'#0d141e')
    c.fillStyle='#ffffff8f';for(let i=0;i<330;i++)c.fillRect((i*317.145)%w,(i*234.68)%h,1.4,1.4)
    c.fillStyle=glow;hit(x,y,r*1.13,c)
    c.beginPath();c.ellipse(x,y,r*1.57,r*.27,-.3,0,Math.PI*2);c.strokeStyle='#ffc19377';c.lineWidth=3;c.stroke()
  }
  display.docked=false
}
export function spaceHUD({motor,profile,award,save,exit}){
  const hud=document.createElement('div')
  hud.id='battleHUD'
  hud.className='inactive joining'
  hud.innerHTML=`
  <div id="damageShade"></div><div id="incoming"></div><div id="scopeLens"></div>
  <div id="cross"><i></i></div><div id="hitMark"></div><div id="hitNumber"></div>
  <div id="scoreLine"><b id="teamA"></b><strong id="spaceTime"></strong><b id="teamB"></b></div>
  <div id="mission"></div><div id="navArrow" hidden><i></i></div><div id="sectorHint"></div>
  <div id="opNotice"></div><div id="aimHint"></div>
  <div id="vitals"><b id="lifeLabel"></b><div><i></i></div><span id="spaceKOs"></span></div>
  <div id="spaceBase"><i></i></div><div id="spaceStick" hidden><i></i></div>
  <div id="arm"><b id="ammo"></b><span id="armName"></span></div>
  <button id="scopeKey" aria-label="Toggle scope (C)" aria-pressed="false"><svg><use href="#target"/></svg></button>
  <button id="shootKey" aria-label="Fire"><svg viewBox="0 0 32 32"><path d="M9 22 21 6q3-3 7-3l-1 8-12 16zM18 10l6 5M6 24l7 6M10 8l-7 9m7-4-4 5"/></svg></button>
  <button id="reloadKey" aria-label="Reload (R)"><svg viewBox="0 0 24 24"><path d="M20 9a8 8 0 1 0 0 6M20 4v6h-6"/></svg></button>
  <button id="swapKey" aria-label="Swap weapon (X)"><svg viewBox="0 0 24 24"><path d="M2 8h19l-5-5M22 16H3l5 5"/></svg></button>
  <button id="lockKey">L · Mouse look</button>
  <div id="opPhase"><small id="opCaption">JOINING SECTOR</small><strong id="opTitle"></strong><span id="opText"></span><div id="opRanks"></div><button id="opExit" hidden>Exit to lobby</button></div>`
  $('hud').append(hud)
  $('opExit').onclick=exit
  $('lockKey').hidden=!$('scene').requestPointerLock||navigator.maxTouchPoints>0
  const effects=['pulse','pulse','scatter','lance','pulse']
  let predicted=-10,weapon=-1,threat,beat=-1
  function preview(id,t){
    motor.fx(effects[id],0,.94)
    predicted=t;weapon=id
  }
  let recent=0,hurt=0,mark=0,phase='',notice=0,started=false,settled=false,best=0
  let lastRadar=-1
  const map=$('map').getContext('2d')
  const msg=(s,t)=>{put('opNotice',s);notice=t+1.2}
  function play(f,t,cam){
    const m=f.me,team=m.team,live=f.phase==='live',zone=f.zone,only=f.mode==='snipers'
    if(f.phase==='ready'){started=false;settled=false;best=0}
    if(live)started=true
    if(f.phase==='end'&&started&&!settled){
      settled=true
      if(f.winner===(team||m.id))award(0,1)
      motor.fx('podium')
    }
    for(const e of f.events){
      if(e.type==='ko'&&e.id===m.id){
        profile.mastery||=[0,0,0,0,0]
        const n=profile.mastery[e.weapon]=(profile.mastery[e.weapon]||0)+1
        if([10,30,75,150].includes(n))profile.credits+=50
        award(1,0)
        msg(([10,30,75,150].includes(n)?guns[e.weapon].name.toUpperCase()+' MASTERY  +50 CR':e.head?'HEADSHOT':'ELIMINATION')+'   +10 XP',t)
        motor.fx('ko')
      }else if(e.type==='shot'){
        const mine=e.id===m.id
        const dist=Math.hypot(m.x-e.x,m.z-e.z)
        const pan=((e.x-m.x)*dx(m.dir+1)+(e.z-m.z)*dz(m.dir+1))/Math.max(1,dist)
        if(mine&&weapon===e.weapon&&t-predicted<.45){
          predicted=-10
          e.previewed=true
        }else if(mine||dist<32)motor.fx(effects[e.weapon],mine?0:pan,mine?.94:Math.max(.09,.5-dist*.014))
        if(mine&&e.impacts.some(a=>a.broke)){motor.fx('block');msg('BREACH',t)}
        if(mine&&e.hit){
          mark=t+.18;put('hitNumber',(e.head?'◆ ':'')+e.damage)
        }
        if(e.hit===m.id){hurt=t+.55;threat=bearing(e.x-m.x,e.z-m.z)}
      }
    }
    if(m.held>best&&live){
      const milestones=Math.floor(m.held/10)-Math.floor(best/10)
      best=m.held
      if(milestones>0){profile.xp+=milestones*10;profile.level=1+Math.floor(profile.xp/100);save();msg('HOLD   +10 XP',t)}
    }
    const next=f.phase+(m.dead&&live?'Down':'')
    if(phase!==next){
      hud.classList.remove('joining')
      if(live&&phase==='ready')motor.fx('start')
      phase=next
      const ending=f.phase==='end'
      hud.classList.toggle('inactive',!live||m.dead)
      $('opPhase').hidden=live&&!m.dead
      $('opExit').hidden=$('opRanks').hidden=!ending
      $('swapKey').hidden=only
      $('aimHint').hidden=profile.noTips||!live||m.dead
      if(live&&!m.dead){
        $('aimHint').textContent=navigator.maxTouchPoints?'MOVE LEFT   /   SWIPE TO LOOK   /   TAP TO FIRE':'WASD TO MOVE   /   L FOR MOUSE LOOK   /   C TO AIM'
        recent=t+3.2
      }
      if(ending){
        if(document.pointerLockElement)document.exitPointerLock()
        put('opCaption',sites[f.map].toUpperCase())
        put('opTitle',!f.winner?'DRAW':f.winner===(team||m.id)?'VICTORY':'DEFEAT')
        const bestPlayers=[...f.players].sort((a,b)=>(zone?b.held-a.held:0)||b.kos-a.kos||a.deaths-b.deaths).slice(0,3)
        $('opRanks').replaceChildren(...bestPlayers.map((p,i)=>{
          const row=document.createElement('div')
          row.textContent=(i?'#'+(i+1):'MVP')+'   '+(m===p?'YOU':p.name)+'    /    '+p.kos+' KO'+(zone?'  ·  '+Math.round(p.held)+'s held':'')
          return row
        }))
      }
    }
    if(!live||m.dead){
      if(f.phase==='end')put('opText','Rematch in '+Math.ceil(f.remaining))
      else{
        put('opCaption',m.dead?'SUIT OFFLINE':sites[f.map].toUpperCase())
        const count=Math.ceil(m.dead?m.respawn:f.remaining)
        if(beat!==count){motor.fx('tick');beat=count}
        put('opTitle',count)
        put('opText',m.dead?'Returning to the fight':playlists[battleModes.indexOf(f.mode)]+'   /   '+(f.online?f.humans+' online':'Practice'))
      }
    }
    if(t>recent)$('aimHint').hidden=true
    if(t>notice)put('opNotice','')
    hud.classList.toggle('hit',mark>t)
    hud.classList.toggle('scoped',!!cam&&f.zoom&&m.weapon===3&&live&&!m.dead)
    $('damageShade').style.opacity=Math.max(0,Math.min(.92,(hurt-t)*2.4))
    $('incoming').hidden=t>=hurt||!live||m.dead
    if(t<hurt)$('incoming').style.transform='translate(-50%,-50%) rotate('+((threat-m.dir)*90)+'deg)'
    $('navArrow').hidden=!zone||!cam||!live||m.dead||Math.hypot(zone.x-m.x,zone.z-m.z)<zone.r
    if(!$('navArrow').hidden)$('navArrow').style.transform='translate(-50%,-50%) rotate('+((bearing(zone.x-m.x,zone.z-m.z)-m.dir)*90)+'deg)'
    put('ammo',m.reload>0?m.reload.toFixed(1)+'s':m.ammo+' / '+equipped(m.weapon,m.mod).mag)
    put('armName',m.reload>0?'RELOAD':guns[m.weapon].name.toUpperCase())
    const sec=f.phase==='ready'?180:f.phase==='end'?0:Math.ceil(f.remaining)
    put('spaceTime',Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0'))
    put('teamA',team?f.scores[team-1]:m.kos)
    put('teamB',team?f.scores[2-team]:Math.max(0,...f.players.filter(p=>p!==m).map(p=>p.kos)))
    put('mission',zone?((zone.contested?'CONTESTED':zone.team===team?'HOLD':zone.team?'RETAKE':'CAPTURE')+'  ·  '+Math.ceil(zone.left)+'s  /  '+Math.round(Math.hypot(m.x-zone.x,m.z-zone.z))+' m'):playlists[battleModes.indexOf(f.mode)].toUpperCase()+'   /   '+f.target+' KO')
    put('lifeLabel',m.shield>0?'SHIELD':m.hp+' HP')
    $('vitals').firstElementChild.nextElementSibling.firstElementChild.style.transform='scaleX('+m.hp*.01+')'
    put('spaceKOs',m.kos+' KO   /   '+m.deaths+' D')
    put('sectorHint',f.online?f.humans+' ONLINE  ·  '+f.ping+' MS':f.status.toUpperCase())
    if(t-lastRadar>=.05){
      lastRadar=t
      map.resetTransform();map.clearRect(0,0,360,360);radar(map,f,360,360,5.5,false)
    }
  }
  return {play,preview,close(){hud.remove()}}
}
