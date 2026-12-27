import {redeploy} from './redeploy.js'
import {terrain,hasTerrain} from './terrain.js'
import {covers,guns,equipped} from './ground.js'
import {sites,playlists,battleModes} from './space-kit.js'
import {visible} from './space-controls.js'
import {dx,dz,bearing} from './heading.js'
const $=id=>document.getElementById(id)
const put=(id,n)=>{const el=$(id);if(el.textContent!==String(n))el.textContent=n}
// Reassigning reflected properties such as hidden or disabled can trigger
// style invalidation even if their boolean value has not changed.
const hide=(el,on)=>{if(el.hidden!==!!on)el.hidden=!!on}
const disable=(el,on)=>{if(el.disabled!==!!on)el.disabled=!!on}
const ally=(a,b)=>a.team&&a.team===b.team
const hit=(x,y,r,c)=>{c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill()}
function baseMap(c,f,k,big){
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
  if(hasTerrain(f.mode)){
    const site=terrain(f.map)
    for(const a of [...site.ramps,...site.decks]){
      c.fillStyle=a.dir?'#e6f3ff38':'#a1dfff28'
      c.fillRect((a.x-a.w/2)*k,(a.z-a.d/2)*k,a.w*k,a.d*k)
      if(!a.dir)continue
      c.save();c.translate(a.x*k,a.z*k)
      c.rotate(({'+x':0,'-x':2,'+z':1,'-z':-1})[a.dir]*Math.PI/2)
      c.strokeStyle='#c1feff';c.lineWidth=2;c.beginPath()
      c.moveTo(-4,-4);c.lineTo(3,0);c.lineTo(-4,4);c.stroke();c.restore()
    }
  }
}
function radar(c,f,w,h,k,big,base){
  const m=f.me
  c.save()
  c.translate(w/2-(big?m.x*k:0),h/2-(big?m.z*k:0))
  if(base)c.drawImage(base,-w/2,-h/2)
  else baseMap(c,f,k,big)
  for(const cloud of f.clouds||[]){
    c.fillStyle='#cedaf196';hit(cloud.x*k,cloud.z*k,cloud.r*k,c)
  }
  for(const item of f.devices||[]){
    const friend=item.owner===m.id||m.team&&item.team===m.team
    if(!friend&&(item.kind==='mine'||!big))continue
    c.fillStyle=friend?'#b9ffea':'#ff686f'
    hit(item.x*k,item.z*k,item.kind==='mine'?5:3,c)
  }
  if(f.relay){
    const {core,trails,docks,stations}=f.relay
    for(const a of [...docks,...stations]){
      c.strokeStyle=a.team===m.team?'#a8fdff':'#ff6d76'
      c.lineWidth=big?2:3;c.fillStyle=c.strokeStyle+'36'
      hit(a.x*k,a.z*k,a.r*k,c);c.stroke()
    }
    for(const a of trails){
      c.strokeStyle=a.fade?'#ffc570':['#bcfa42','#4ee5ff','#ff84b5','#ffa340','#ba96ff','#ff4b5d'][a.color]
      c.lineWidth=big?2:3
      const p=a.points
      c.beginPath()
      for(let i=0;i<p.length;i+=2)c.lineTo(p[i]*k,p[i+1]*k)
      c.stroke()
    }
    if(m.park){
      c.fillStyle='#67ffe6';c.fillRect(m.park.x*k-6,m.park.z*k-6,12,12)
    }
    c.strokeStyle='#ffbd54';c.fillStyle='#ffb331bb';c.lineWidth=3
    hit(core.x*k,core.z*k,big?12:15,c);c.stroke()
  }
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
export function spaceHUD({motor,profile,award,save,exit,choose}){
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
  <div id="throwables" hidden>
    <button id="mineKey" aria-label="Throw sticky trip mine (V)"><svg viewBox="0 0 24 24"><path d="M4 16h16l-4-6H8zM12 3v4m-8 0 2 2m14-2-2 2M2 19h20"/></svg><span>Mine</span></button>
    <button id="smokeKey" aria-label="Throw smoke (B)"><svg viewBox="0 0 24 24"><path d="M8 11h8v10H8zM5 7q-5-5 3-4 6-4 8 0 7 0 4 4h-4M12 7v4"/></svg><span>Smoke</span></button>
    <button id="fragKey" aria-label="Throw grenade (G)"><svg viewBox="0 0 24 24"><path d="M9 8h6l3 5v5l-3 3H9l-3-3v-5zM10 8V4h4v4M8 3h9l4 6M7 14h10"/></svg><span>Frag</span></button>
  </div>
  <button id="jumpKey" aria-label="Jump (Space)"><svg viewBox="0 0 24 24"><path d="m5 11 7-7 7 7M12 4v13m-7 3h14"/></svg></button>
  <button id="slideKey" aria-label="Slide (Ctrl)"><svg viewBox="0 0 24 24"><path d="m3 5 6 10h12m-5-5 5 5-5 5M3 19h7"/></svg></button>
  <span id="sprintState" hidden>SPRINT</span>
  <button id="dockKey" hidden></button><button id="rideBoost" aria-label="Boost (Shift)" hidden></button>
  <div id="relayState" hidden></div><div id="rangeStats" hidden></div>
  <button id="scopeKey" aria-label="Toggle scope (C)" aria-pressed="false"><svg><use href="#target"/></svg></button>
  <button id="shootKey" aria-label="Fire"><svg viewBox="0 0 32 32"><path d="M9 22 21 6q3-3 7-3l-1 8-12 16zM18 10l6 5M6 24l7 6M10 8l-7 9m7-4-4 5"/></svg></button>
  <button id="reloadKey" aria-label="Reload (R)"><svg viewBox="0 0 24 24"><path d="M20 9a8 8 0 1 0 0 6M20 4v6h-6"/></svg></button>
  <button id="swapKey" aria-label="Swap weapon (X)"><svg viewBox="0 0 24 24"><path d="M2 8h19l-5-5M22 16H3l5 5"/></svg></button>
  <button id="lockKey">L · Mouse look</button>
  <div id="opPhase"><small id="opCaption">JOINING SECTOR</small><strong id="opTitle"></strong><span id="opText"></span><div id="opRanks"></div><button id="opExit" hidden>Exit to lobby</button></div>`
  $('hud').append(hud)
  const recovery=redeploy(hud,choose)
  $('opExit').onclick=exit
  hide($('lockKey'),!$('scene').requestPointerLock||navigator.maxTouchPoints>0)
  const effects=['pulse','pulse','scatter','lance','pulse']
  let predicted=-10,weapon=-1,threat,beat=-1
  function preview(id,t){
    motor.fx(effects[id],0,.94)
    predicted=t;weapon=id
  }
  let recent=0,hurt=0,mark=0,phase='',notice=0,started=false,settled=false,best=0
  let lastRadar=-1,shots=0,hits=0,heads=0,cause='',lethal=null
  const lockAvailable=!$('lockKey').hidden
  const value=p=>p.deliveries+p.assists+p.intercepts
  const actionNames={delivery:'DELIVERY',assist:'BREACH ASSIST',intercept:'INTERCEPTION'}
  const map=$('map').getContext('2d')
  const atlas=document.createElement('canvas')
  atlas.width=atlas.height=360
  const background=atlas.getContext('2d')
  let site=-1,broken=[],lastHp=-1
  const health=$('vitals').firstElementChild.nextElementSibling.firstElementChild
  const msg=(s,t)=>{put('opNotice',s);notice=t+1.2}
  function play(f,t,cam){
    const m=f.me,team=m.team,live=f.phase==='live',zone=f.zone,only=f.mode==='snipers'
    const race=f.relay,training=f.mode==='range',goal=m.goal||zone
    const countHumans=f.online?f.humans:1
    const population=countHumans+' HUMAN'+(countHumans===1?'':'S')+'  ·  '+(f.players.length-countHumans)+' AI'
    if(f.phase==='ready'){started=false;settled=false;best=shots=hits=heads=0;cause='';lethal=null}
    if(live)started=true
    if(f.phase==='end'&&started&&!settled){
      settled=true
      if(!training&&f.winner===(team||m.id))award(0,1)
      motor.fx('podium')
    }
    for(const e of f.events){
      if(['explode','stick','throw','disarm'].includes(e.type)){
        const d=Math.hypot(m.x-e.x,m.z-e.z)
        const pan=((e.x-m.x)*dx(m.dir+1)+(e.z-m.z)*dz(m.dir+1))/Math.max(1,d)
        if(d<32){
          const kind=e.type==='explode'?e.kind==='smoke'?'hiss':'blast':e.type==='stick'?'panel':'tick'
          motor.fx(kind,pan,Math.max(.06,1-d/33))
        }
        if(e.id===m.id){
          if(e.type==='stick')msg('MINE SET',t)
          if(e.type==='disarm')msg('MINE LOST',t)
          if(e.damage){mark=t+.26;put('hitNumber',e.damage)}
        }
        if(e.type==='disarm'&&e.by===m.id)msg('MINE DISARMED',t)
        if(e.hits?.some(h=>h.id===m.id)){hurt=t+.55;threat=bearing(e.x-m.x,e.z-m.z)}
      }else if(e.type==='breach'){
        const dist=Math.hypot(m.x-e.x,m.z-e.z)
        if(dist<22)motor.fx(covers(f.map)[e.i][5],0,1.6-dist/15)
        if(e.id===m.id)msg('GLASS BREAK',t)
      }else if(e.type==='relay'){
        const label=actionNames[e.kind]
        if(label&&e.id===m.id){
          profile.xp+=20;profile.level=1+Math.floor(profile.xp/100);save()
          msg(label+'  +20 XP',t);motor.fx('ko')
        }else if(['delivery','charge','pickup'].includes(e.kind)){
          msg((e.team===team?'ALLY':'ENEMY')+'  /  '+({delivery:'SCORED',charge:'CORE CHARGED',pickup:'HAS CORE'})[e.kind],t)
        }
      }else if(e.type==='ko'&&e.victim===m.id){
        const shot=lethal?.id===e.id?lethal:f.events.find(q=>q.type==='shot'&&q.id===e.id&&q.hit===m.id)
        const dir=shot?['Front','Right','Behind','Left'][(Math.round(bearing(shot.x-m.x,shot.z-m.z)-m.dir)+8)%4]:''
        const through=shot?.impacts.map(i=>covers(f.map)[i.i][5]).join(' + ')
        cause=e.kind==='frag'?'Grenade':e.kind==='mine'?'Trip mine':e.trail?'Enemy light trail':[guns[e.weapon].name,dir,through?'Through '+through:''].filter(Boolean).join('  /  ')
        lethal=null
      }else if(e.type==='ko'&&e.id===m.id){
        if(training){msg(e.head?'HEADSHOT':'TARGET DOWN',t);motor.fx('ko');continue}
        if(e.kind){award(1,0);msg((e.kind==='mine'?'MINE':'GRENADE')+' KO   +10 XP',t);motor.fx('ko');continue}
        if(e.trail){award(1,0);msg('TRAIL KO   +10 XP',t);motor.fx('ko');continue}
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
        if(mine&&training){shots++;if(e.hit)hits++;if(e.head)heads++}
        if(e.hit===m.id)lethal=e
        const impact=e.impacts[0]
        if(impact){
          const d=Math.hypot(impact.x-m.x,impact.z-m.z)
          if(mine||d<13){
            const side=((impact.x-m.x)*dx(m.dir+1)+(impact.z-m.z)*dz(m.dir+1))/Math.max(1,d)
            motor.fx(covers(f.map)[impact.i][5],side,mine?.7:Math.max(.06,.38-d*.023))
          }
          if(mine&&e.impacts.some(a=>a.broke))msg('BREACH',t)
        }
        if(mine&&e.hit){
          mark=t+.18;put('hitNumber',(e.head?'◆ ':'')+e.damage)
        }
        if(e.hit===m.id){hurt=t+.55;threat=bearing(e.x-m.x,e.z-m.z)}
      }
    }
    if(!training&&m.held>best&&live){
      const milestones=Math.floor(m.held/10)-Math.floor(best/10)
      best=m.held
      if(milestones>0){profile.xp+=milestones*10;profile.level=1+Math.floor(profile.xp/100);save();msg('HOLD   +10 XP',t)}
    }
    const view=recovery.view(f,cause)
    hide($('throwables'),!live||m.dead||!!m.bike||!!m.transfer)
    if(!$('throwables').hidden){
      for(const key of ['mine','smoke','frag']){
        const b=$(key+'Key')
        hide(b,only&&key!=='smoke')
        disable(b,!m[key]||m.throwIn>0)
      }
    }
    const next=f.phase+(m.dead&&live?'Down':'')
    if(phase!==next){
      hud.classList.remove('joining')
      if(live&&phase==='ready')motor.fx('start')
      phase=next
      const ending=f.phase==='end'
      hud.classList.toggle('inactive',!live||m.dead)
      hide($('opPhase'),live&&(!m.dead||!training))
      $('opExit').hidden=$('opRanks').hidden=!ending
      hide($('swapKey'),only)
      hide($('aimHint'),profile.noTips||!live||m.dead)
      if(live&&!m.dead){
        const touchHint=m.bike?'STEER   /   HOLD TO BOOST   /   TAP TO FIRE':(profile.leftHand?'MOVE RIGHT':'MOVE LEFT')+'   /   DRAG TO AIM   /   TAP TO FIRE'
        $('aimHint').textContent=navigator.maxTouchPoints?touchHint:race?'A D TO STEER   /   SHIFT BOOST   /   E AT DOCK':'WASD TO MOVE   /   L FOR MOUSE LOOK   /   C TO AIM'
        recent=t+3.2
      }
      if(ending){
        if(document.pointerLockElement)document.exitPointerLock()
        put('opCaption',sites[f.map].toUpperCase())
        put('opTitle',training?'RANGE COMPLETE':!f.winner?'DRAW':f.winner===(team||m.id)?'VICTORY':'DEFEAT')
        const bestPlayers=[...f.players].sort((a,b)=>(race?value(b)-value(a):0)||(zone?b.held-a.held:0)||b.kos-a.kos||a.deaths-b.deaths).slice(0,3)
        $('opRanks').replaceChildren(...bestPlayers.map((p,i)=>{
          const row=document.createElement('div')
          row.textContent=(i?'#'+(i+1):'MVP')+'   '+(m===p?'YOU':p.name)+'    /    '+p.kos+' KO'+(race?'  ·  '+value(p)+' plays':'')+(zone?'  ·  '+Math.round(p.held)+'s held':'')
          return row
        }))
        if(training)$('opRanks').textContent=hits+' hits   /   '+shots+' shots   /   '+heads+' headshots'
      }
    }
    if(!live||m.dead){
      if(f.phase==='end')put('opText',(training?'Restart in ':'Rematch in ')+Math.ceil(f.remaining))
      else{
        put('opCaption',m.dead?'SUIT OFFLINE':sites[f.map].toUpperCase())
        const count=Math.ceil(m.dead?m.respawn:f.remaining)
        if(beat!==count){if(count<=3)motor.fx('tick');beat=count}
        put('opTitle',count)
        put('opText',m.dead?(m.respawn>8.5&&cause?cause:'Returning to the fight'):training?'Range   /   Break the panel and track the drone':(race?'Relay · First to 3':playlists[battleModes.indexOf(f.mode)])+'   /   '+population)
      }
    }
    if(t>recent)hide($('aimHint'),true)
    if(t>notice)put('opNotice','')
    hud.classList.toggle('hit',mark>t)
    hud.classList.toggle('scoped',!!cam&&f.zoom&&m.weapon===3&&live&&!m.dead)
    $('damageShade').style.opacity=Math.max(0,Math.min(.92,(hurt-t)*2.4))
    hide($('incoming'),t>=hurt||!live||m.dead)
    if(t<hurt)$('incoming').style.transform='translate(-50%,-50%) rotate('+((threat-m.dir)*90)+'deg)'
    hide($('navArrow'),!goal||!cam||!live||m.dead||Math.hypot(goal.x-m.x,goal.z-m.z)<(goal.r??1.5))
    if(!$('navArrow').hidden)$('navArrow').style.transform='translate(-50%,-50%) rotate('+((bearing(goal.x-m.x,goal.z-m.z)-m.dir)*90)+'deg)'
    put('ammo',m.reload>0?m.reload.toFixed(1)+'s':m.ammo+' / '+equipped(m.weapon,m.mod).mag)
    put('armName',m.reload>0?'RELOAD':guns[m.weapon].name.toUpperCase())
    const sec=f.phase==='ready'?180:f.phase==='end'?0:Math.ceil(f.remaining)
    put('spaceTime',Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0'))
    if(!training){
      put('teamA',team?f.scores[team-1]:m.kos)
      put('teamB',team?f.scores[2-team]:f.players.reduce((n,p)=>p===m?n:Math.max(n,p.kos),0))
    }
    hide($('rangeStats'),!training||!live)
    hide($('relayState'),!race||!live||m.dead)
    hide($('dockKey'),!race||!m.canSwap)
    hide($('lockKey'),!lockAvailable||!!m.canSwap||!!document.pointerLockElement)
    hide($('jumpKey'),m.bike);hide($('slideKey'),m.bike)
    disable($('slideKey'),!!m.slideIn)
    hide($('sprintState'),!live||m.dead||m.bike||!m.sprint&&!m.slide)
    put('sprintState',m.slide?'SLIDE':'SPRINT')
    hide($('scopeKey'),!!m.bike)
    hide($('rideBoost'),!m.bike)
    if(race){
      $('spaceStick').classList.toggle('surging',m.boost>0)
      const c=race.core
      put('mission',(race.ot?'OT   /   ':'')+goal.label.toUpperCase()+'   ·   '+Math.round(Math.hypot(m.x-goal.x,m.z-goal.z))+' M')
      const state=c.id===m.id?'YOUR CORE':!c.id?'LOOSE CORE':c.team===team?'ALLY CORE':'ENEMY CORE'
      put('relayState',m.transfer?'TRANSFERRING':state+(c.charged?'  ·  CHARGED':'')+(race.trails.some(a=>a.fade)?'  /  TRAIL FADING':''))
      put('dockKey',(navigator.maxTouchPoints?'':'E   /   ')+(m.bike?'DISMOUNT':'MOUNT'))
      put('rideBoost',m.boost?'»':m.boostIn?Math.ceil(m.boostIn)+'s':'BOOST')
      disable($('rideBoost'),m.boostIn>0)
    }else if(training){
      put('mission','TRAINING RANGE   /   '+(shots?Math.round(100*hits/shots):0)+'%')
      put('rangeStats',hits+' HITS   /   '+shots+' SHOTS   /   '+heads+' HEAD')
      put('teamA',m.kos);put('teamB','AI')
    }else put('mission',zone?((zone.contested?'CONTESTED':zone.team===team?'HOLD':zone.team?'RETAKE':'CAPTURE')+'  ·  '+Math.ceil(zone.left)+'s  /  '+Math.round(Math.hypot(m.x-zone.x,m.z-zone.z))+' m'):playlists[battleModes.indexOf(f.mode)].toUpperCase()+'   /   '+f.target+' KO')
    put('lifeLabel',m.shield>0?'SHIELD':m.hp+' HP')
    if(lastHp!==m.hp){lastHp=m.hp;health.style.transform='scaleX('+m.hp*.01+')'}
    put('spaceKOs',m.kos+' KO   /   '+m.deaths+' D')
    put('sectorHint',f.performanceLabel||(training?'LOCAL  /  DRILL':f.status==='reconnecting'?'RECONNECTING':population+(f.online?'  ·  '+f.ping+' MS':'  ·  LOCAL')))
    if(t-lastRadar>=(f.lowDetail?.09:.06)){
      if(site!==f.map||broken.length!==f.broken.length||broken.some((v,i)=>v!==f.broken[i])){
        site=f.map;broken=f.broken.slice()
        background.setTransform(1,0,0,1,180,180)
        background.clearRect(-180,-180,360,360)
        baseMap(background,f,5.5,false)
      }
      lastRadar=t
      map.resetTransform();map.clearRect(0,0,360,360);radar(map,view,360,360,5.5,false,atlas)
    }
    return view
  }
  return {play,preview,close(){recovery.close();hud.remove()}}
}
