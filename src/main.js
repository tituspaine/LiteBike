import {Game} from './net.js'
import {cleanName,tune} from './sim.js'
import {Display,COLORS} from './render.js'
import {Fallback} from './fallback.js'
import {Motor} from './sound.js'
import {profile,vault} from './profile.js'
import {Social,openClan} from './social.js'

const $=id=>document.getElementById(id), doc=document, css=doc.documentElement.style
const colorNames=['Volt','Plasma','Cobalt','Ultraviolet','Pulse','Solar']
const modes=['easy','multiplayer','fast','hyper','ranked','hardpoint','ctf','frontline','war'], names=['Easy','Multiplayer','Fast','Hyper Mode','Ranked','Hardpoint','Capture the Flag','Frontline','Clan War']
const descriptions=['72 km/h · Gentle turns and calmer bots','108 km/h · Free-for-all','155 km/h · Quick reflexes','205 km/h · Wide chase view and 410 km/h boost','Automatic 30s rival duels. Equal bikes. Every KO earns 2 points, your rival earns you 3.','Hold the beacon to earn points for your team.','Steal their flag and take it to your base.','Capture two of three posts to push the line.','Team knockout battle. Coordinate sides with your clan.']
const stages=['Nova City','Polar Rift','Ember Core'], daylight=['Sunset over a glass skyline','A frozen sky beneath the aurora','A solar eclipse and copper haze']
const bikes=['R-07','Kestrel','Bastion','Specter','Apex'], kits=['Stock','Pulse rims','Ion fins','Twin jets']
const teamNames=['Neutral','Dawn','Dusk'], teams=['#fff','#23e3ff','#ff577b']
const input=$('pilot'),modal=$('info'),motor=new Motor(false),map=$('map').getContext('2d')
let display,game,social,f,notifier,bannerTimer,prevTime=0,lastStatus=0,rankKey='',mode,stage,lastM,explicitOffline=false,monitor=0,version=0
function notify(s){$('notice').hidden=false;$('notice').textContent=s;clearTimeout(notifier);notifier=setTimeout(()=>$('notice').hidden=true,3800)}
const account=vault(notify)
const rand=()=>['Vector','Delta','Zeno','Nightwave','Ion','Jet','Strix','Flux','Comet','Axis'][Math.floor(Math.random()*10)]+'-'+Math.floor(100+Math.random()*900)
function setName(){profile.name=cleanName(input.value||rand());input.value=profile.name;account.save()}
function tint(i){
  profile.color=i;css.setProperty('--accent',COLORS[i]);$('colorName').textContent=colorNames[i].toUpperCase()
  for(const [n,b] of [...$('colors').children].entries())b.setAttribute('aria-pressed',n===i)
  display?.tint(i)
}
function updateSound(){
  motor.muted=profile.muted;motor.level();doc.body.classList.toggle('silent',profile.muted)
  $('sound').setAttribute('aria-label',profile.muted?'Enable sound':'Mute sound')
  $('toggleSound').textContent='Sound effects · '+(profile.muted?'Off':'On')
}
function sound(){profile.muted=!profile.muted;updateSound();account.save()}
async function online(){
  if(game||doc.hidden)return
  const id=++version
  try{
    const r=await fetch('/status?mode='+mode,{cache:'no-store',signal:AbortSignal.timeout(6500)})
    const s=await r.json();if(id!==version||s.mode!==mode)return
    $('presence').textContent=s.humans?s.humans+' ONLINE':'GRID ONLINE';$('online').style.setProperty('--dot','#c2ff36')
  }catch{if(id===version){$('presence').textContent='OFFLINE';$('online').style.setProperty('--dot','#ffad77')}}
}
function change(){
  $('mode').querySelector('b').textContent=mode==='ctf'?'Capture flag':names[modes.indexOf(mode)]
  doc.querySelector('.intro p').textContent=modes.indexOf(mode)>3?descriptions[modes.indexOf(mode)]:'Trap rivals with your trail. Score the most KOs in 3 minutes.'
  $('stage').querySelector('b').textContent=stages[stage]
  $('locationTitle').textContent=stages[stage].toUpperCase()
  $('sector').textContent='SECTOR 0'+(stage+1)
  display.world?.setStage(stage)
}
function choose(speed){
  const wrap=$('choices')
  wrap.replaceChildren()
  ;(speed?names:stages).forEach((title,i)=>{
    const b=doc.createElement('button'),span=doc.createElement('span')
    b.textContent=title;span.textContent=(speed?descriptions:daylight)[i];b.append(span)
    b.setAttribute('aria-pressed',speed?mode===modes[i]:stage===i)
    b.onclick=()=>{
      if(speed){
        if(i>=5){
          wrap.replaceChildren()
          const expl=doc.createElement('p');expl.textContent=descriptions[i]+' Pick a preferred side. The arena balances teams automatically.';wrap.append(expl)
          for(const side of [1,2]){
            const btn=doc.createElement('button')
            btn.textContent=teamNames[side]+(profile.warSide===side?'  ·  Preferred':'')
            btn.style.color=teams[side];btn.onclick=()=>{profile.warSide=side;mode=profile.mode=modes[i];change();account.save();online();modal.close()}
            wrap.append(btn)
          }
          $('heading').textContent=names[i];modal.scrollTop=0;return
        }
        mode=profile.mode=modes[i];online()
      }else stage=profile.stage=i
      change();account.save();modal.close()
    };wrap.append(b)
  })
  const tip=doc.createElement('p');tip.textContent=speed?'Each speed has its own shared arena. Choose Practice to race bots at that speed.':'Choose the look of the arena on your screen. All stages support every speed and share the same riders.'
  wrap.append(tip);panel('choices',speed?'Choose mode':'Choose stage')
}
function panel(section,title){
  for(const k of ['choices','guide','liveOptions'])$(k).hidden=k!==section
  $('heading').textContent=title;$('leave').hidden=!game
  $('resume').textContent=game?'RESUME':section==='choices'?'BACK':'GOT IT'
  $('graphics').textContent='Graphics · '+profile.quality
  modal.showModal()
}
function garageInfo(){
  $('garageName').textContent=bikes[profile.model]+'  /  '+profile.credits+' CR'
  display?.bike?.userData.configure?.(profile.model,profile.kit)
  display.world?.reflect(display.bike)
}
function garage(){
  doc.body.classList.add('tuning')
  let pick=profile.model,kit=profile.kit
  const dialog=$('garagePanel')
  const bind=()=>{
    const cost=pick===4||profile.kits.includes(kit)?0:[0,50,125,250][kit]
    const specs=tune(mode,pick)
    $('specs').textContent=(mode==='ranked'?'Ranked · Equal stats':bikes[pick])+'   /   '+specs.boost.toFixed(2)+'s boost · '+specs.recharge.toFixed(2)+'s recharge · '+specs.shield.toFixed(2)+'s shield'
    $('special').textContent=pick===4?'Apex · All kits included. Free preview, then $19.99 one time. No charge now.':'Free presets. Earn 10 CR per KO, 5 in practice. Wins earn 100 CR and unlock Pulse rims.'
    $('funds').textContent=profile.credits+' CR'
    $('record').textContent='LV '+profile.level+'   /   '+profile.xp+' XP   /   '+profile.wins+' WINS  /  '+profile.kos+' KOs'
    for(const [id,i,list,items] of [['models',pick,bikes,profile.bikes],['kits',kit,kits,profile.kits]]){
      $(id).replaceChildren()
      list.forEach((name,index)=>{
        const b=doc.createElement('button')
        b.setAttribute('aria-pressed',index===i)
        b.textContent=name
        const s=doc.createElement('small')
        s.textContent=id==='models'?(index===4?'MAX · FREE':items.includes(index)?'OWNED':'FREE'):items.includes(index)?'OWNED':pick===4?'INCLUDED':[0,50,125,250][index]+' CR'
        b.append(s);b.onclick=()=>{if(id==='models')pick=index;else kit=index;bind()};$(id).append(b)
      })
    }
    display.bike?.userData.configure?.(pick,kit)
    display.world?.reflect(display.bike)
    const equip=$('equip')
    equip.textContent=cost>profile.credits?'NEED '+(cost-profile.credits)+' MORE CR':cost?'UNLOCK  ·  '+cost+' CR':profile.bikes.includes(pick)?'EQUIP':'CLAIM FREE & EQUIP'
    equip.disabled=cost>profile.credits
    equip.onclick=()=>{
      if(cost>profile.credits)return
      profile.credits-=cost
      if(!profile.bikes.includes(pick))profile.bikes.push(pick)
      if(pick!==4&&!profile.kits.includes(kit))profile.kits.push(kit)
      profile.model=pick;profile.kit=kit;account.save();dialog.close()
    }
  }
  bind();dialog.showModal()
}
function award(kos,wins){
  profile.kos+=kos;profile.wins+=wins
  profile.xp+=10*kos+50*wins;profile.level=1+Math.floor(profile.xp/100)
  profile.credits+=kos*(explicitOffline||!f.online?5:10)+wins*100
  if(wins&&!profile.kits.includes(1))profile.kits.push(1)
  account.save()
}
function announce(s,ms=1200){
  $('banner').textContent=s;clearTimeout(bannerTimer)
  bannerTimer=setTimeout(()=>$('banner').textContent='',ms)
}
function go(offline){
  if(game||!display)return
  explicitOffline=offline;setName();motor.start();lastStatus=0;lastM=null;rankKey='';monitor=0
  $('notice').hidden=true;doc.activeElement?.blur()
  game=new Game({side:profile.warSide||0,name:profile.name,color:profile.color,model:profile.model,kit:profile.kit,mode,offline})
  social=new Social({profile,save:account.save,notify});social.attach(game)
  doc.body.classList.add('playing');$('hud').hidden=false
  $('match').textContent='';$('connection').textContent=offline?'PRACTICE':'CONNECTING';$('leaders').hidden=true
  $('kos').textContent='0';$('rank').textContent='—';$('clock').textContent='3:00'
  $('alert').textContent='';map.clearRect(0,0,360,360)
  announce(offline?'PRACTICE':'JOINING GRID',5000)
}
function leave(){
  modal.close();social?.destroy();social=null
  game?.close();f=null;game=null;motor.stop()
  doc.body.classList.remove('playing');$('hud').hidden=true;garageInfo();online()
}
function drawMap(){
  const m=f.me,k=164/f.size
  map.setTransform(1,0,0,1,0,0);map.clearRect(0,0,360,360)
  map.translate(180,180)
  map.strokeStyle='#ebe4ff55';map.lineWidth=2;map.strokeRect(-164,-164,328,328)
  map.lineWidth=f.size>450?1.3:2.8
  for(const l of f.trails){
    map.strokeStyle=COLORS[l.color];map.globalAlpha=l.id===m.id?.99:.6
    map.beginPath();map.moveTo(l.x*k,l.z*k);map.lineTo(l.x2*k,l.z2*k);map.stroke()
  }
  map.globalAlpha=1
  if(f.objective){
    for(const z of f.objective.zones){
      map.fillStyle=teams[z.team]+'55';map.strokeStyle=teams[z.team];map.lineWidth=3
      map.beginPath();map.arc(z.x*k,z.z*k,Math.max(z.radius*k,8),0,Math.PI*2);map.fill();map.stroke()
    }
    for(const flag of f.objective.flags){
      map.fillStyle=teams[flag.team];map.fillRect(flag.x*k-7,flag.z*k-7,14,14)
      map.strokeStyle='#fff';map.strokeRect(flag.x*k-7,flag.z*k-7,14,14)
    }
  }
  for(const p of f.players){if(p===m)continue;map.fillStyle=p===f.rival?'#fff':p.team?teams[p.team]:COLORS[p.color];map.fillRect(p.x*k-3,p.z*k-3,6,6)}
  map.translate(m.x*k,m.z*k);map.rotate(m.dir*Math.PI/2);map.fillStyle='white';map.strokeStyle='#07081b';map.lineWidth=4
  map.beginPath();map.moveTo(0,-16);map.lineTo(12,12);map.lineTo(0,8);map.lineTo(-12,12);map.closePath();map.stroke();map.fill()
}
function update(dt,t){
  const m=f.me
  if(f.status!==lastM){
    lastM=f.status
    if(f.online)announce(names[modes.indexOf(mode)].toUpperCase()+'  /  '+m.alias,1700)
    else if(f.status==='full')announce('GRID FULL · PRACTICE',2500)
    else if(f.status==='reconnecting')announce('RECONNECTING')
    else announce(explicitOffline?'PRACTICE':'OFFLINE · PRACTICE',1900)
  }
  for(const e of f.events){
    if(e.type==='duel'){
      if(e.result==='win'){profile.credits+=25;profile.xp+=20;profile.level=1+Math.floor(profile.xp/100);account.save()}
      announce('DUEL '+e.result.toUpperCase()+'  '+e.score+'–'+e.otherScore+'  '+(e.change>0?'+':'')+e.change,2200)
    }else if(e.type==='winner'){
      if(e.team===0)announce('DRAW',2200)
      else if(e.id===m.id||(e.team&&e.team===m.team)){award(0,1);announce('VICTORY  +100 CR',2900)}
      else announce((e.team?teamNames[e.team]:e.name)+' WINS  ·  '+e.kos+(e.team?' PTS':' KO'),2600)
    }else if(e.id===m.id){
      motor.fx('crash');announce(e.killer?'TAGGED BY '+e.killerName:'CRASH  /  REJOINED',950)
    }else if(e.killer===m.id){
      award(1,0);motor.fx('ko');announce('KO  ·  '+e.name+'   +'+(f.online?10:5)+' CR')
    }
  }
  if(t-lastStatus<.083)return
  lastStatus=t;motor.update(m,t);drawMap()
  if(t-monitor>.2){social.update(f);monitor=t}
  $('speed').textContent=Math.round(m.speed*3.6)
  $('kos').textContent=m.kos;$('rank').textContent='#'+m.rank
  $('connection').textContent=f.online?m.alias+'  ·  '+f.humans+' ONLINE  ·  '+(f.ping||'—')+' MS':(f.status==='full'?'FULL · PRACTICE':f.status.toUpperCase())+'  /  '+names[modes.indexOf(mode)].toUpperCase()
  const line=$('match')
  if(f.objective){
    const o=f.objective, own=m.team
    line.style.color=teams[own]||'white'
    line.textContent=teamNames[own].toUpperCase()+' '+o.scores[own-1]+' – '+o.scores[2-own]+' '+teamNames[3-own].toUpperCase()+'   ·   '+(mode==='ctf'&&o.flags.some(a=>a.carrier===m.id)?'RETURN HOME':names[modes.indexOf(mode)].toUpperCase())
  }else if(mode==='ranked'){
    line.style.color='white'
    line.textContent=m.tier+' '+m.rating+'  /  '+(f.rival?(f.rival.bot?'AI ':'')+f.rival.name+'   '+m.duel+'–'+f.rival.duel+'   ·   '+Math.ceil(f.duelRemaining)+'s':'Matching…')
  }else line.textContent=''
  const s=Math.ceil(f.remaining)
  $('clock').textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
  $('clock').style.color=s<=10?'#ff8173':''
  $('alert').textContent=m.shield>0?'SHIELD · '+m.shield.toFixed(1)+'s':m.streak>=2?m.streak+' KO STREAK':''
  $('boost').classList.toggle('ready',m.charge>=1)
  $('charge').style.transform='scaleX('+m.charge+')'
  $('boostLabel').textContent=m.boost>0?'SURGE':m.charge<1?Math.ceil(tune(mode,m.model).recharge*(1-m.charge))+'s':'BOOST'
  const key=f.leaderboard.map(p=>p.id+'-'+p.kos+'-'+p.rating).join()
  if(key!==rankKey){
    rankKey=key;$('leaders').replaceChildren();$('leaders').hidden=false
    for(const p of f.leaderboard){
      const row=doc.createElement('div'),c=doc.createElement('i'),k=doc.createElement('b')
      c.style.background=COLORS[p.color];row.append(c,p===m?'YOU':p.name)
      if(p.bot){const s=doc.createElement('span');s.className='bot';s.textContent='AI';row.append(s)}
      k.textContent=p.rating??p.kos;row.append(k);$('leaders').append(row)
    }
  }
}
function act(a){
  if(!game||doc.querySelector('dialog[open]')||!f?.me)return
  if(a==='boost'&&f.me.charge<1)return
  if(!game.input(a))return
  motor.fx(a)
  if(a!=='boost'){
    $(a).classList.add('held');setTimeout(()=>$(a).classList.remove('held'),100)
  }
}
function view(){display.tactical=!display.tactical;announce(display.tactical?'TACTICAL VIEW':display.bike?'CHASE VIEW':'CLOSE VIEW',650)}
function pause(){panel('liveOptions','Arena menu')}
async function daily(){
  const b=$('daily');b.disabled=true
  try{
    const nonce=crypto.randomUUID()
    const response=await fetch('/day?nonce='+nonce,{cache:'no-store'})
    if(!response.ok)throw Error()
    const {day,challenge}=await response.json()
    if(!Number.isSafeInteger(day)||challenge!==nonce)throw Error()
    if(day<=profile.lastDay){notify('Already collected. New credits at 00:00 UTC.');return}
    profile.lastDay=day;profile.credits+=25
    const ok=await account.save()
    if(!ok){profile.credits-=25;profile.lastDay=day-1;notify('Could not save. Reload to sync this rider.');return}
    garageInfo();notify('Daily reward  +25 CR')
  }catch{notify('Connect to the arena to verify today’s reward.')}
  finally{b.disabled=false}
}
function controls(){
  $('daily').onclick=daily
  $('clan').onclick=()=>openClan({profile,save:account.save,notify})

  $('launch').onsubmit=e=>{e.preventDefault();go(false)}
  $('practice').onclick=()=>go(true);$('random').onclick=()=>{input.value=rand();setName()}
  input.onchange=setName
  $('profile').onclick=account.open
  $('garage').onclick=garage
  $('garagePanel').onclose=()=>{garageInfo();doc.body.classList.remove('tuning')}
  $('garageExit').onclick=()=>$('garagePanel').close()
  $('help').onclick=()=>panel('guide','How to play')
  $('mode').onclick=()=>choose(true);$('stage').onclick=()=>choose(false)
  $('sound').onclick=$('toggleSound').onclick=sound
  $('screen').hidden=!doc.fullscreenEnabled
  $('screen').onclick=async()=>{try{await (doc.fullscreenElement?doc.exitFullscreen():doc.documentElement.requestFullscreen())}catch{notify('Fullscreen is unavailable in this browser.')}}
  $('graphics').onclick=()=>{
    profile.quality={High:'Low',Auto:'High',Low:'Auto'}[profile.quality]||'Auto'
    display.setQuality(profile.quality);$('graphics').textContent='Graphics · '+profile.quality;account.save()
  }
  $('dismiss').onclick=$('resume').onclick=()=>modal.close()
  $('leave').onclick=leave;$('pause').onclick=pause;$('camera').onclick=view;$('friends').onclick=()=>social?.open()
  for(const a of ['left','right','boost']){
    $(a).onpointerdown=e=>{e.preventDefault();act(a)}
    $(a).onclick=e=>{if(!e.detail)act(a)}
  }
  let start
  const sc=$('scene')
  sc.onpointerdown=e=>{
    if(!game||e.button>0)return
    if(e.pointerType==='mouse'){act(e.clientX<innerWidth/2?'left':'right');return}
    start={id:e.pointerId,x:e.clientX,y:e.clientY};sc.setPointerCapture(e.pointerId)
  }
  sc.onpointermove=e=>{
    if(e.pointerId!==start?.id)return
    const d=e.clientX-start.x
    if(Math.abs(d)>27){act(d<0?'left':'right');start=null}
  }
  sc.onpointerup=e=>{if(e.pointerId===start?.id){if(Math.abs(e.clientY-start.y)<45)act(start.x<innerWidth/2?'left':'right');start=null}}
  sc.onpointercancel=()=>start=null
  doc.addEventListener('keydown',e=>{
    if(e.repeat||e.altKey||e.metaKey||e.ctrlKey||doc.querySelector('dialog[open]')||!game)return
    const a={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',Space:'boost',ShiftLeft:'boost'}[e.code]
    if(a){e.preventDefault();act(a)}
    else if(e.code==='Escape'){e.preventDefault();pause()}
    else if(e.code==='KeyC')view()
    else if(e.code==='KeyF')social.open()
    else if(e.code==='KeyM')sound()
  })
  window.addEventListener('resize',()=>display.resize())
  doc.addEventListener('visibilitychange',()=>motor.level())
  window.addEventListener('pagehide',()=>{if(game)leave()})
}
let bad=0,lastPaint=0
function loop(ms){
  requestAnimationFrame(loop)
  if(doc.hidden||!game&&ms-lastPaint<48)return
  const dt=Math.min((ms-prevTime)*.001,.1),t=ms*.001
  prevTime=lastPaint=ms;f=game?.frame()
  if(f?.me)update(dt,t)
  if(display.quality==='Auto'&&display.renderer&&game&&dt>.037){
    if(++bad>25&&display.limit>.86){bad=0;display.limit=Math.max(.82,display.limit*.81);display.resize()}
  }else bad=Math.max(0,bad-.45)
  display.draw(f,dt,t)
}
async function init(){
  await account.ready
  Object.assign(profile,{credits:profile.credits||0,wins:profile.wins||0,kos:profile.kos||0,model:profile.model||0,kit:profile.kit||0,bikes:profile.bikes||[0],kits:profile.kits||[0]})
  profile.xp=profile.xp||0;profile.level=1+Math.floor(profile.xp/100);profile.lastDay=profile.lastDay||0
  mode=modes.includes(profile.mode)?profile.mode:'multiplayer';stage=stages[profile.stage]?profile.stage:0
  input.value=profile.name||rand();profile.name=input.value;updateSound()
  COLORS.forEach((c,i)=>{
    const b=doc.createElement('button');b.type='button';b.style.setProperty('--c',c);b.setAttribute('aria-label',colorNames[i]);b.title=colorNames[i];b.onclick=()=>{tint(i);account.save()};$('colors').append(b)
  })
  online();setInterval(online,30000)
  const root=$('scene')
  function flat(){
    root.replaceChildren()
    display=new Fallback(root,profile.color)
    notify('3D unavailable. Using the 2D arena.')
  }
  try{
    display=new Display(root,profile.color)
    display.renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();flat()},{once:true})
  }catch(e){console.warn('3D unavailable',e);flat()}
  display.setQuality(profile.quality)
  tint(profile.color);change();garageInfo();controls()
  $('play').disabled=$('practice').disabled=false
  requestAnimationFrame(loop)
}
init().catch(()=>notify('Could not start the arena. Please reload.'))
