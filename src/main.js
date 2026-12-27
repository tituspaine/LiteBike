import {career} from './career.js'
import {seriesControls} from './series.js'
import {controlLayout} from './control-layout.js'
import {setupHome} from './home.js'
import {battleModes,playlists,rules,armory} from './space-kit.js'
import {isGround,guns} from './ground.js'
import {GroundArt} from './ground-art.js'
import {spaceHUD,flatSpace} from './space-ui.js'
import {footControls} from './space-controls.js'
import {bearing} from './heading.js'
import {showroomControls} from './showroom.js'
import {bindRiding,guardGestures} from './steering.js'
import {Pacing} from './pacing.js'
import {comms} from './comms.js'
import {staging} from './staging.js'
import {Game} from './net.js'
import {cleanName,tune,SOLO_TARGET,TEAM_TARGET} from './sim.js'
import {loadout,pregameUI} from './lineup.js'
import {gun} from './combat.js'
import {MAPS} from './prematch.js'
import {makeResults} from './results.js'
import {Display,COLORS} from './render.js'
import {Fallback} from './fallback.js'
import {Motor} from './sound.js'
import {soundtrack} from './music.js'
import {profile,vault} from './profile.js'
import {Social,openClan} from './social.js'

const $=id=>document.getElementById(id), doc=document, css=doc.documentElement.style
const colorNames=['Volt','Plasma','Cobalt','Ultraviolet','Pulse','Solar']
const modes=['easy','multiplayer','fast','hyper','ranked','hardpoint','ctf','frontline','war'], names=['Easy','Multiplayer','Fast','Hyper Mode','Ranked','Hardpoint','Capture the Flag','Frontline','Clan War']
const descriptions=['72 km/h · Gentle turns and calmer bots','108 km/h · Six-rider free-for-all','155 km/h · Quick reflexes','205 km/h · Wide chase view and 410 km/h boost','Automatic 30s rival duels. Equal bikes. Every KO earns 2 points, your rival earns you 3.','3v3 · Hold the beacon to earn points.','3v3 · Steal their flag and bring it home.','3v3 · Capture two posts to push the line.','3v3 · First team to eight KOs wins the round.']
modes.push(...battleModes);names.push(...playlists);descriptions.push(...rules)
const stages=MAPS.map(m=>m.name)
const bikes=['R-07','Kestrel','Bastion','Specter','Apex'], kits=['Stock','Pulse rims','Ion fins','Twin jets']
const teamNames=['Neutral','Dawn','Dusk'], teams=['#fff','#23e3ff','#ff577b']
const input=$('pilot'),modal=$('info'),motor=new Motor(false),map=$('map').getContext('2d')
let display,game,social,f,notifier,bannerTimer,prevTime=0,lastStatus=0,rankKey='',mode,stage,lastM,explicitOffline=false,monitor=0,version=0
function notify(s){$('notice').hidden=false;$('notice').textContent=s;clearTimeout(notifier);notifier=setTimeout(()=>$('notice').hidden=true,3800)}
const account=vault(notify)
const music=soundtrack(motor,profile,notify)
const pace=new Pacing()
let book,series,style,layout
const relay=()=>mode==='relay'
let lastTrigger=-10
const telemetry=new URLSearchParams(location.search).get('perf')==='1'
const results=makeResults({teamNames,motor})
const intro=pregameUI({teamNames,bikes,motor})
let arenaMap=-1
let riding,clearTouch=()=>{},closeStudio=()=>{}
const put=(id,value)=>{const n=$(id),s=String(value);if(n.textContent!==s)n.textContent=s}
function fillMeter(el,proportion){
  const scale='scaleX('+Math.max(0,Math.min(1,proportion)).toFixed(3)+')'
  if(el.style.transform!==scale)el.style.transform=scale
}
function teamScore(o,m){
  const values=f.teamKills||[0,0]
  for(const k of ['home','away']){
    const side=k==='home'?m.team:3-m.team
    const target=$(k+'Team')
    if(target.dataset.side!==String(side)){
      target.dataset.side=side
      target.style.setProperty('--side',teams[side])
      put(k+'Name',teamNames[side].toUpperCase())
    }
    put(k+'Points',values[side-1])
    fillMeter(target.querySelector('.bar i'),o.lives[side-1]/12)
  }
  const totals=mode==='war'?f.roundWins:f.matchScores
  const label=mode==='ctf'&&o.flags.some(a=>a.carrier===m.id)?'RETURN HOME':names[modes.indexOf(mode)].toUpperCase()
  put('match',label+(totals?'  ·  '+totals[m.team-1]+' – '+totals[2-m.team]+(mode==='war'?' ROUNDS':' PTS'):''))
  put('roundLabel','R'+(f.round||1)+'    /    FIRST TO '+TEAM_TARGET+' KO')
}
function stats(){
  $('sessionStats').hidden=!game
  if(!game)return
  const bits=[]
  if(f?.online)bits.push(f.me.alias,f.humans+' ONLINE',f.ping?f.ping+' MS':'LIVE')
  else bits.push(game.status.toUpperCase())
  if(f?.players){
    const bots=f.players.filter(p=>p.bot)
    if(bots.length){
      const ranks=['novice','regular','ace'].map(k=>[k,bots.filter(p=>p.skill===k).length]).filter(a=>a[1])
      if(ranks.length)bits.push('AI '+ranks.map(([k,n])=>n+' '+k).join(' / '))
    }
  }
  if(pace.fps)bits.push(pace.fps+' FPS')
  if(pace.p95)bits.push('P95 '+pace.p95+' MS')
  const screen=display.renderer?.domElement
  bits.push(screen?screen.width+' × '+screen.height:'2D')
  put('sessionStats',bits.join('  ·  '))
}
const rand=()=>['Vector','Delta','Zeno','Nightwave','Ion','Jet','Strix','Flux','Comet','Axis'][Math.floor(Math.random()*10)]+'-'+Math.floor(100+Math.random()*900)
function setName(){profile.name=cleanName(input.value||rand());input.value=profile.name;account.save()}
function tint(i){
  profile.color=i;css.setProperty('--accent',COLORS[i]);$('colorName').textContent=colorNames[i].toUpperCase()
  for(const [n,b] of [...$('colors').children].entries())b.setAttribute('aria-pressed',n===i)
  display?.tint(i)
  put('studioSpec',[colorNames[i],kits[profile.kit],gun(profile.weapon).name].join('  /  ').toUpperCase())
}
function updateSound(){
  motor.muted=profile.muted;motor.level();music.mix();doc.body.classList.toggle('silent',profile.muted)
  $('sound').setAttribute('aria-label',profile.muted?'Enable sound':'Mute sound')
  $('toggleSound').textContent='Game audio · '+(profile.muted?'Off':'On')
}
function sound(){profile.muted=!profile.muted;if(!profile.muted)motor.unlock();updateSound();account.save()}
async function online(){
  if(game||doc.hidden)return
  const id=++version
  if(relay()){$('presence').textContent='PRIVATE';return}
  try{
    const r=await fetch('/status?mode='+mode,{cache:'no-store',signal:AbortSignal.timeout(6500)})
    const s=await r.json();if(id!==version||s.mode!==mode)return
    $('presence').textContent=s.humans?s.humans+' ONLINE · '+s.bots+' AI':'GRID ONLINE';$('online').style.setProperty('--dot','#c2ff36')
  }catch{if(id===version){$('presence').textContent='OFFLINE';$('online').style.setProperty('--dot','#ffad77')}}
}
let art,foot,hudSpace,previewGun=null
function getArt(){
  if(!display.renderer)return null
  if(art?.renderer!==display.renderer)art=new GroundArt(display.renderer)
  return art
}
function toggleStyle(space){
  if(game||!relay()&&isGround(mode)===space)return
  closeStudio()
  const next=space?profile.footMode:profile.rideMode
  mode=profile.mode=modes.includes(next)&&next!=='relay'&&isGround(next)===space?next:space?'outpost':'multiplayer'
  change();online();account.save()
}
function primary(){return mode==='snipers'?3:profile.primary||0}
function change(){
  const space=isGround(mode)
  doc.body.classList.toggle('onfoot',space)
  doc.body.classList.toggle('relay',relay())
  $('relayTab').setAttribute('aria-pressed',relay())
  $('range').hidden=!space||relay()
  $('relayHelp').hidden=!relay()
  $('rideTab').setAttribute('aria-pressed',!space)
  $('footTab').setAttribute('aria-pressed',space&&!relay())
  if(!relay())profile[space?'footMode':'rideMode']=mode
  $('play').querySelector('span').textContent=relay()?'HOST RELAY':space?'DEPLOY':'ENTER ARENA'
  $('rotate').querySelector('p').textContent=space?'Move with your left thumb, drag to look with your right and tap an enemy to fire.':'Steer on the left. Tap a rider to shoot or drag the right stick to aim.'

  $('mode').querySelector('small').textContent=relay()?'Operation':'Mode'
  $('mode').querySelector('b').textContent=relay()?'How to play':mode==='ctf'?'Capture flag':names[modes.indexOf(mode)]
  doc.querySelector('.intro p').textContent=modes.indexOf(mode)>3?descriptions[modes.indexOf(mode)]:'Three minutes. First to five KOs wins the round.'
  if(space){
    $('stage').querySelector('b').textContent=guns[primary()].name
    $('sector').textContent='ORBITAL'
    $('locationTitle').textContent=relay()?'RELAY':'SPACE WAR'
    return
  }
  $('stage').querySelector('b').textContent=gun(profile.weapon).name
  $('locationTitle').textContent=stages[stage].toUpperCase()
  $('sector').textContent='SECTOR 0'+(stage+1)
  display.world?.setStage(stage)
}
function choose(){
  if(relay()){panel('guide','Relay');return}
  const wrap=$('choices')
  wrap.replaceChildren()
  names.forEach((title,i)=>{
    if(modes[i]==='relay'||isGround(mode)!==isGround(modes[i]))return
    const b=doc.createElement('button'),span=doc.createElement('span')
    b.textContent=title;span.textContent=(['multiplayer','outpost'].includes(modes[i])?'Quick play · ':'')+descriptions[i];b.append(span)
    b.setAttribute('aria-pressed',mode===modes[i])
    b.onclick=()=>{
        if(i>=5&&!isGround(mode)){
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
      change();account.save();modal.close()
    };wrap.append(b)
  })
  const tip=doc.createElement('p');tip.textContent=isGround(mode)?'Three minutes per deployment. Bring your loadout or choose Snipers only for an Atlas duel.':'Three minutes per match. A round takes 5 solo or 8 team KOs. Eliminate the opposition to win early.'
  wrap.append(tip);panel('choices','Choose mode')
}
function panel(section,title){
  for(const k of ['choices','guide','liveOptions'])$(k).hidden=k!==section
  modal.classList.toggle('preferences',section==='liveOptions')
  $('heading').textContent=title;$('leave').hidden=!game
  $('resume').textContent=game?'RESUME':section==='choices'?'BACK':'GOT IT'
  settingsLabels()
  modal.showModal();modal.scrollTop=0
}
function garageInfo(){
  put('profileLevel','LV '+profile.level)
  put('profileXP',profile.xp+' XP')
  put('studioName',bikes[profile.model])
  put('studioSpec',[colorNames[profile.color],kits[profile.kit],gun(profile.weapon).name].join('  /  ').toUpperCase())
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
function go(offline,options={}){
  if(game||!display)return
  if(needsTurn()&&!options.party){
    afterTurn=()=>go(offline,options)
    $('rotate').showModal()
    return
  }
  if(navigator.maxTouchPoints&&screen.orientation?.lock)screen.orientation.lock('landscape').catch(()=>{})
  livePaint=null
  startGame(offline,options)
}
function setSticks(){
  $('hud').classList.toggle('dual',navigator.maxTouchPoints>0&&profile.touchScheme!=='swipe')
  const side=profile.leftHand?'RIGHT':'LEFT'
  $('riderHint').textContent=profile.touchScheme==='swipe'?'SWIPE ON THE '+side+' TO TURN   /   SWIPE UP TO BOOST':side+' STICK TO STEER   /   HOLD TO BOOST   /   TAP TO FIRE'
}
function startGame(offline,options){
  if(game||!display)return
  closeStudio();display.inLobby?.(false);clearTouch();arenaMap=-1;pace.reset();explicitOffline=offline;setName();motor.start();music.play('battle');lastStatus=0;lastM=null;rankKey='';monitor=0
  $('telemetry').hidden=true
  $('notice').hidden=true;doc.activeElement?.blur()
  book.reset()
  game=new Game({...options,skillRating:profile.skillRating??1000,side:isGround(mode)?0:profile.warSide||0,name:profile.name,color:profile.color,model:profile.model,kit:profile.kit,weapon:isGround(mode)?primary():profile.weapon||0,tuning:isGround(mode)?profile.magazines?.[primary()]||0:profile.tuning||0,mode:options.range?'range':mode,offline})
  social=new Social({profile,save:account.save,notify});social.attach(game)
  if(game.ground){
    motor.hold(true)
    hudSpace=spaceHUD({motor,profile,award,save:account.save,exit:leave,choose:code=>game.groundInput(0,0,0,code)})
    foot=footControls(game,profile,()=>f,()=>getArt()?.camera,()=>!!game&&game.status!=='reconnecting'&&!doc.hidden&&!doc.querySelector('dialog[open]'),(id,t)=>{
      hudSpace.preview(id,t)
      if(display.renderer&&art)art.kick=1
    })
  }
  layout.apply()
  game.onquick=showQuick
  $('return').hidden=$('fade').hidden=$('pings').hidden=$('radio').hidden=true
  $('hud').classList.remove('teamPlay')
  setSticks()
  $('riderHint').hidden=!!profile.noTips||!navigator.maxTouchPoints
  $('quick').hidden=offline
  $('hud').classList.remove('down')
  $('lives').textContent='';$('count').textContent=''
  lastImpact='';lastBeat=0;lastTrigger=-10
  doc.body.classList.add('playing');$('hud').hidden=false
  $('match').textContent='';$('connection').textContent=offline?'PRACTICE':'CONNECTING';$('leaders').hidden=true
  $('kos').textContent='0';$('rank').textContent='—';$('clock').textContent='3:00'
  $('alert').textContent='';map.clearRect(0,0,360,360)
  announce(offline?'PRACTICE':'JOINING GRID',5000)
}
function leave(){
  series.close();book.close();layout.close()
  foot?.close();hudSpace?.close();foot=hudSpace=null
  clearTouch();results.close();intro.close();modal.close();chat.close();social?.destroy();social=null
  try{screen.orientation?.unlock?.()}catch{}
  game?.close();f=null;game=null;motor.stop();music.play('lobby')
  display.inLobby?.(true);tint(profile.color);change()
  doc.body.classList.remove('playing');$('hud').hidden=true;garageInfo();online()
}
function drawMap(){
  const m=f.me,k=164/f.size
  map.setTransform(1,0,0,1,0,0);map.clearRect(0,0,360,360)
  map.translate(180,180)
  map.strokeStyle='#ebe4ff55';map.lineWidth=2;map.strokeRect(-164,-164,328,328)
  map.lineWidth=f.size>450?1.3:2.8
  map.fillStyle='#aeb5e3ab'
  for(const [x,z,w,h] of f.obstacles||[])map.fillRect((x-w/2)*k,(z-h/2)*k,w*k,h*k)
  for(const b of f.blocks||[]){
    map.strokeStyle=COLORS[b.color];map.lineWidth=5
    map.beginPath();map.moveTo(b.x*k,b.z*k);map.lineTo(b.x2*k,b.z2*k);map.stroke()
    map.lineWidth=2.8
  }
  // A full curve can span hundreds of segments. Submit one path per color.
  const paths=[]
  for(const l of f.trails){
    const path=paths[l.color]??=new Path2D()
    path.moveTo(l.x*k,l.z*k);path.lineTo(l.x2*k,l.z2*k)
  }
  for(let i=0;i<paths.length;i++)if(paths[i]){
    map.strokeStyle=COLORS[i];map.globalAlpha=i===m.color?.99:.64
    map.stroke(paths[i])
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
  for(const p of f.players){
    if(p===m||p.dead)continue
    const friendly=m.team&&m.team===p.team,x=p.x*k,z=p.z*k
    map.beginPath()
    if(friendly)map.arc(x,z,9,0,Math.PI*2)
    else{map.moveTo(x,z-12);map.lineTo(x+11,z);map.lineTo(x,z+12);map.lineTo(x-11,z);map.closePath()}
    map.fillStyle=COLORS[p.color];map.fill()
    map.strokeStyle=friendly?'#fff':'#ff334b';map.lineWidth=4;map.stroke()
  }
  if(m.dead)return
  map.translate(m.x*k,m.z*k)
  if(f.aim!=null){
    map.save();map.rotate(f.aim*Math.PI/2)
    map.strokeStyle='#ffffffe0';map.lineWidth=3;map.setLineDash([6,5])
    map.beginPath();map.moveTo(0,-17);map.lineTo(0,-Math.min(120,gun(m.weapon,m.tuning).range*k));map.stroke()
    map.restore()
  }
  map.rotate(m.dir*Math.PI/2);map.fillStyle=COLORS[m.color];map.strokeStyle='#fff';map.lineWidth=4
  map.beginPath();map.moveTo(0,-16);map.lineTo(12,12);map.lineTo(0,8);map.lineTo(-12,12);map.closePath();map.stroke();map.fill()
}
function update(dt,t){
  const m=f.me
  if(m.color!==livePaint){
    livePaint=m.color
    display.tint(m.color)
    css.setProperty('--accent',COLORS[m.color])
    $('lives').style.color=COLORS[m.color]
  }
  if(f.status==='unavailable'&&lastM!==f.status){leave();notify('Match unavailable. Start a new match or ask for a fresh link.');return}
  if(f.status!==lastM){
    lastM=f.status
    $('quick').hidden=!f.online
    if(f.online)announce(m.color!==profile.color?'YOUR TRAIL  /  '+colorNames[m.color].toUpperCase():'',1450)
    else if(f.status==='full')announce('GRID FULL · PRACTICE',2500)
    else if(f.status==='reconnecting')announce('RECONNECTING')
    else announce(explicitOffline?'PRACTICE':'OFFLINE · PRACTICE',1900)
  }
  if(f.map!==arenaMap&&f.map!==undefined){
    display.world?.setStage(f.map);arenaMap=f.map
  }
  if(f.pregame){
    if(!intro.active){
      results.close();clearTouch();pace.reset()
      $('banner').textContent=''
    }
    intro.show(f,game,display)
    if(t-monitor>.2){social.update(f);music.voice(social.isAudible());monitor=t;if(modal.open)stats()}
    return
  }
  if(intro.active){
    intro.close();clearTouch();pace.reset();lastStatus=0;lastImpact=''
    motor.fx('start');announce('GO',420)
    $('riderHint').hidden=!!profile.noTips||!navigator.maxTouchPoints
  }
  let rewarded=false
  for(const e of f.events){
    if(e.type==='shot'){
      if(e.id===m.id&&t-lastTrigger<.38)continue
      const x=e.rays[0][0]-m.x,z=e.rays[0][1]-m.z,d=Math.hypot(x,z)
      if(e.id===m.id||e.rays.some(ray=>ray[4]===m.id)||d<45){
        const yaw=display.tactical||!display.bike?0:m.dir*Math.PI/2
        const pan=(Math.cos(yaw)*x+Math.sin(yaw)*z)/Math.max(1,d)
        motor.fx(gun(e.weapon).name.toLowerCase(),e.id===m.id?0:pan,e.id===m.id?1:Math.max(.12,.79-d/65))
      }
    }else if(e.type==='block'&&e.id===m.id)motor.fx('block')
    else if(e.type==='duel'){
      profile.skillRating=Math.min(1600,Math.max(800,(profile.skillRating??1000)+e.change));account.save()
      if(e.result==='win'){profile.credits+=25;profile.xp+=20;profile.level=1+Math.floor(profile.xp/100);account.save()}
      announce('DUEL '+e.result.toUpperCase()+'  '+e.score+'–'+e.otherScore+'  '+(e.change>0?'+':'')+e.change,2200)
    }else if(e.type==='winner'){
      if(e.id===m.id||(e.team&&e.team===m.team)){award(0,1);rewarded=true}
    }else if(e.type==='crash'&&e.id===m.id){
      motor.fx('crash');lastImpact=e.killer?(e.cause==='shot'?'SHOT BY ':e.cause==='block'?'BLOCKED BY ':'TAGGED BY ')+e.killerName:'BIKE DOWN'
      $('banner').textContent=''
    }else if(e.type==='clear'&&e.id===m.id){
      if(!e.killer&&!f.result)announce('TRAIL CLEARED',620)
    }else if(e.killer===m.id){
      award(1,0);motor.fx('ko');announce('KO  ·  '+e.name+'   +'+(f.online?10:5)+' CR')
    }
  }
  if(f.result){
    if(!results.active){clearTouch();pace.reset()}
    results.show(f,display,t,names[modes.indexOf(mode)],rewarded)
    if(t-monitor>.2){social.update(f);music.voice(social.isAudible());monitor=t;if(modal.open)stats()}
    return
  }
  if(results.active){
    results.close();clearTouch();lastStatus=0;pace.reset();lastImpact=''
    announce(f.round===1?'NEW MATCH':'ROUND '+f.round,850)
    motor.fx('start')
  }
  countdown(m)
  if(t-lastStatus<.083)return
  lastStatus=t;motor.update(m,t);drawMap()
  if(t-monitor>.2){social.update(f);music.voice(social.isAudible());monitor=t}
  for(const key of ['fire','block']){
    const el=$(key),v=m[key+'Charge']??1,wait=Math.max(m.shield||0,m[key+'In']||0)
    const value=v.toFixed(2)
    if(el.style.getPropertyValue('--level')!==value)el.style.setProperty('--level',value)
    el.classList.toggle('charged',wait<=0)
    put(key+'Time',wait>0&&(key!=='fire'||wait>.65)?wait.toFixed(1):'')
  }
  put('speed',Math.round(m.speed*3.6))
  put('lives',(m.team?teamNames[m.team].toUpperCase()+'  /  ':'')+m.lives+(m.lives===1?' LIFE':' LIVES'))
  fillMeter($('lifePips').firstElementChild,m.lives/4)
  put('kos',m.kos);put('rank',m.kos||m.deaths||f.players.some(p=>p.kos||p.deaths)?'#'+m.rank:'—')
  put('connection',f.online?m.alias+'  ·  '+f.humans+' ONLINE · '+(f.players.length-f.humans)+' AI · '+(f.ping||'—')+' MS':f.status.toUpperCase())
  if(telemetry&&pace.fps){
    $('telemetry').hidden=false
    put('telemetry',pace.fps+' FPS   /   '+pace.p95+' MS P95   /   '+(f.ping||'—')+' MS RTT')
  }
  if(modal.open)stats()
  $('hud').classList.toggle('teamPlay',!!f.objective)
  if(!f.objective)put('roundLabel','R'+(f.round||1)+'   /   FIRST TO '+SOLO_TARGET+' KO  ·  '+(m.roundWins||0)+' WON')
  if(f.objective)teamScore(f.objective,m)
  else if(mode==='ranked'){
    put('match',m.tier+' '+m.rating+'  /  '+(f.rival?(f.rival.bot?'AI ':'')+f.rival.name+'  '+m.duel+'–'+f.rival.duel+' · '+Math.ceil(f.duelRemaining)+'s':'Matching…'))
  }else put('match',names[modes.indexOf(mode)].toUpperCase()+'   /   '+f.players.filter(p=>!p.out).length+' IN')
  const s=Math.ceil(f.remaining)
  put('clock',Math.floor(s/60)+':'+String(s%60).padStart(2,'0'))
  $('clock').style.color=s<=10?'#ff8173':''
  put('alert',m.shield>0?'SHIELD · '+m.shield.toFixed(1)+'s':m.streak>=2?m.streak+' KO STREAK':'')
  $('boost').classList.toggle('ready',m.charge>=1)
  $('steering').classList.toggle('surging',m.boost>0)
  fillMeter($('charge'),m.charge)
  put('boostLabel',m.boost>0?'SURGE':m.charge<1?Math.ceil(tune(mode,m.model).recharge*(1-m.charge))+'s':'BOOST')
  const key=f.leaderboard.map(p=>p.id+'-'+p.kos+'-'+p.rating+'-'+p.lives).join()
  if(key!==rankKey){
    rankKey=key;$('leaders').replaceChildren();$('leaders').hidden=false
    for(const p of f.leaderboard){
      const row=doc.createElement('div'),c=doc.createElement('i'),k=doc.createElement('b')
      c.style.background=COLORS[p.color];row.append(c,p===m?'YOU':p.name)
      if(p.bot){const s=doc.createElement('span');s.className='bot';s.textContent='AI';row.append(s)}
      row.classList.toggle('out',!!p.out);k.textContent=p.out?'OUT':p.rating??(p.team?p.kos+' KO':p.lives+' ♥');row.append(k);$('leaders').append(row)
    }
  }
}
// Play local feedback as soon as a valid shot goes out. Only the received
// rays drive impacts, hit markers and scoring.
function rideInput(kind,value,slot){
  if(!game?.input(kind,value,slot))return false
  if(kind==='boostStart')motor.fx('boost')
  if((kind==='fire'||kind==='aim')&&f?.me){
    lastTrigger=performance.now()*.001
    display.trigger?.(f.me,kind==='aim'?value:f.me.dir,lastTrigger)
    motor.fx(gun(f.me.weapon).name.toLowerCase())
  }
  return true
}
function act(a){
  if(!game||doc.querySelector('dialog[open]')||!f?.me||f.me.dead||f.result||f.pregame)return
  $('pings').hidden=true
  if(a==='boost'&&f.me.charge<1)return
  if(!rideInput(a)||a==='fire'||a==='block')return
  motor.fx(a)
  if(a!=='boost'){
    $(a).classList.add('held');setTimeout(()=>$(a).classList.remove('held'),100)
  }
}
function view(){clearTouch();display.tactical=!display.tactical;announce(display.tactical?'TACTICAL VIEW':display.bike?'CHASE VIEW':'CLOSE VIEW',650)}
function pause(){$('pings').hidden=true;panel('liveOptions',game?'Arena menu':'Settings')}
async function daily(){
  const b=$('daily');b.disabled=true
  try{
    const nonce=crypto.randomUUID()
    const response=await fetch('/day?nonce='+nonce,{cache:'no-store'})
    if(!response.ok)throw Error()
    const {day,challenge}=await response.json()
    if(!Number.isSafeInteger(day)||challenge!==nonce)throw Error()
    if(day<=profile.lastDay){$('dailyNote').textContent='Already collected. Next reward at 00:00 UTC.';return}
    profile.lastDay=day;profile.credits+=25
    const ok=await account.save()
    if(!ok){profile.credits-=25;profile.lastDay=day-1;notify('Could not save. Reload to sync this rider.');return}
    garageInfo();resources();$('dailyNote').textContent='25 CR added. Next reward at 00:00 UTC.'
  }catch{$('dailyNote').textContent='Connect to the arena to verify today’s reward.'}
  finally{b.disabled=false}
}
const quickTexts=['Good luck!','Nice cut!','On my way','Group up','Defense!','Push now!','Thanks!','Good game!']
let livePaint,quickTimer,quickNext=0,radioTimer,lastBeat=0,lastImpact='',afterTurn
const needsTurn=()=>navigator.maxTouchPoints>0 && innerWidth<innerHeight && innerWidth<900
function settingsLabels(){
  stats()
  $('tapAds').textContent='One-tap ADS · '+(profile.hipFire?'Off':'On')
  $('handed').textContent=profile.leftHand?'Move · Right hand':'Move · Left hand'
  $('toggleNames').hidden=isGround(mode)
  $('graphics').textContent='Graphics · '+({Low:'Performance',High:'Detail',Auto:'Auto'}[profile.quality]||'Auto')
  $('touchMode').textContent=isGround(mode)?'Look speed · '+Math.round((profile.lookSpeed||1)*100)+'%':profile.touchScheme==='swipe'?'Controls · Swipes':profile.touchScheme==='heading'?'Steering · Heading':'Steering · Smooth'
  $('toggleNames').hidden=isGround(mode)
  $('toggleNames').textContent='Rider labels · '+(profile.hideNames?'Off':'On')
  $('toggleTips').textContent='Touch tips · '+(profile.noTips?'Off':'On')
  $('toggleRadio').textContent='Quick chat · '+(profile.noRadio?'Muted':'On')
  $('toggleInvites').textContent='Private invites · '+(profile.noInvites?'Off':'On')
  $('liveNote').textContent=game?'Your match continues while this menu is open.':'These settings stay on this device.'
  $('share').textContent=f?.room&&!game.party?'Share match':'Share game'
  $('shareResult').textContent=''
}
function resources(){
  $('balance').textContent=profile.credits+' CR'
  $('progress').style.width=(profile.xp%100)+'%'
  $('nextLevel').textContent='LEVEL '+profile.level+'    /    '+(100-profile.xp%100)+' XP TO LEVEL '+(profile.level+1)
  const items=[['KOs',profile.kos],['Wins',profile.wins],['Total XP',profile.xp],['Clan founder',profile.level>=3?'Unlocked':(200-profile.xp)+' XP left']]
  $('rewardsList').replaceChildren()
  for(const [label,v] of items){
    const a=doc.createElement('div'),b=doc.createElement('b')
    b.textContent=v;a.append(label,b);$('rewardsList').append(a)
  }
  if(!$('vault').open){
    $('dailyNote').textContent='Daily gift resets at 00:00 UTC. Win a match to earn 100 CR.'
    $('vault').showModal()
  }
}
function showQuick(p,i){
  if(profile.noRadio||!quickTexts[i])return
  const line=$('radio')
  line.hidden=false;line.textContent=(p===f?.me?'You':p.alias)+'  /  '+quickTexts[i]
  clearTimeout(radioTimer);radioTimer=setTimeout(()=>line.hidden=true,2500)
}
function quickMenu(){
  if(!f?.online)return
  if(profile.noRadio){profile.noRadio=false;account.save();notify('Quick chat enabled.')}
  const wrap=$('pings');wrap.hidden=!wrap.hidden
  clearTimeout(quickTimer);quickTimer=setTimeout(()=>wrap.hidden=true,5000)
}
function countdown(m){
  const active=!!m.dead
  $('return').classList.toggle('watching',!!m.out)
  if(active===$('return').hidden){
    $('return').hidden=$('fade').hidden=!active
    $('hud').classList.toggle('down',active)
    motor.hold(active)
    lastBeat=0
  }
  if(!active)return
  const put=(id,value)=>{if($(id).textContent!==value)$(id).textContent=value}
  if(m.out){
    put('impact','OUT OF LIVES')
    put('count','')
    put('reserve','SPECTATING   /   '+f.players.filter(p=>!p.out).length+' STILL IN')
    $('fade').style.opacity='.08'
  }else{
    const n=Math.max(1,Math.ceil(m.respawn))
    if(n!==lastBeat){motor.fx('tick');lastBeat=n}
    $('fade').style.opacity=String(Math.min(.96,.08+.92*(m.respawn/3)**.62))
    put('impact',lastImpact||'BIKE DOWN')
    put('count',String(n));put('reserve','RESPAWNING    /    '+m.lives+(m.team?' TEAM':'')+(m.lives===1?' LIFE':' LIVES'))
  }
  $('return').classList.toggle('wide',!!m.out)
}
async function share(url){
  if(navigator.share){
    try{await navigator.share({title:'Biker Lite',text:'Ride with me in Biker Lite',url});return}
    catch(e){if(e.name==='AbortError')return}
  }
  try{
    await navigator.clipboard.writeText(url)
    if(modal.open)$('shareResult').textContent='Link copied.'
    else {
      const box=doc.querySelector('dialog[open]')
      if(box){
        const tag=doc.createElement('div');tag.className='copyTag';tag.textContent='Link copied'
        box.append(tag);setTimeout(()=>tag.remove(),1600)
      }else notify('Link copied.')
    }
  }catch{window.prompt('Copy this link',url)}
}
function direct(){
  if(social)return social.open()
  const view=new Social({profile,save:account.save,notify})
  view.dialog.addEventListener('close',()=>view.destroy(),{once:true})
  view.open()
}
const chat=comms({profile,modes,names,privateChat:direct,manage:()=>$('clan').click(),join:code=>partyUI.open(code),
  canJoin:()=>!game&&!$('staging').open})
const partyUI=staging({profile,modes,names,current:()=>mode,notify,share,
  launch:opts=>{
    chat.close()
    for(const d of doc.querySelectorAll('dialog[open]'))d.close()
    mode=opts.mode;change();go(false,opts)
  },
  invite:chat.open})
function checkLink(){
  if(game||!location.hash)return
  const str=location.hash.slice(1)
  const party=/^party=([a-f0-9]{32})$/.exec(str)
  const live=/^match=([a-z]+)\.([a-f0-9]{12})$/.exec(str)
  if(!party&&!(live&&modes.includes(live[1])&&live[1]!=='relay'))return
  const button=doc.createElement('button')
  button.textContent=party?'Join pregame room':'Join '+names[modes.indexOf(live[1])]+' match'
  button.onclick=()=>{
    modal.close()
    if(party)partyUI.open(party[1])
    else{mode=live[1];change();go(false,{room:live[2]})}
  }
  $('choices').replaceChildren(button)
  panel('choices','Room invitation')
  history.replaceState(null,'',location.pathname)
}

function controls(){
  setupHome()
  book=career(profile,account.save,c=>{
    style=c
    display.bike?.userData.livery?.(c)
    if(display.table)display.table.changed=true
  })
  series=seriesControls({notify,recap:book.recap,getRating:()=>profile.skillRating??1000})
  layout=controlLayout(profile,account.save,()=>{settingsLabels();setSticks()})
  $('relayTab').onclick=()=>{
    if(game||relay())return
    closeStudio();mode=profile.mode='relay';change();online();account.save()
  }
  $('rideTab').onclick=()=>toggleStyle(false)
  $('footTab').onclick=()=>toggleStyle(true)
  music.controls()
  for(const key of ['lobbyMusic','battleMusic'])$(key).onchange=()=>account.save()
  $('daily').onclick=daily
  $('resources').onclick=resources
  $('vault').querySelector('.x').onclick=()=>$('vault').close()
  $('rooms').onclick=()=>partyUI.open()
  $('settings').onclick=pause
  $('lobbyChat').onclick=()=>chat.open()
  $('quick').onclick=quickMenu
  $('touchMode').onclick=()=>{
    clearTouch()
    if(isGround(mode))profile.lookSpeed=profile.lookSpeed===1.25 ? .75 : profile.lookSpeed===.75 ? 1 : 1.25
    else profile.touchScheme=profile.touchScheme==='swipe'?'dual':profile.touchScheme==='heading'?'swipe':'heading'
    setSticks();account.save();settingsLabels()}
  $('toggleNames').onclick=()=>{profile.hideNames=!profile.hideNames;display.hideNames=profile.hideNames;account.save();settingsLabels()}
  $('toggleTips').onclick=()=>{profile.noTips=!profile.noTips;account.save();settingsLabels()}
  $('toggleInvites').onclick=()=>{profile.noInvites=!profile.noInvites;account.save();settingsLabels()}
  $('toggleRadio').onclick=()=>{profile.noRadio=!profile.noRadio;account.save();settingsLabels();$('radio').hidden=true}
  $('share').onclick=()=>share(location.origin+'/'+(f?.room&&!game.party?'#match='+mode+'.'+f.room:''))
  $('rotateCancel').onclick=()=>{afterTurn=null;$('rotate').close()}
  $('rotate').oncancel=()=>afterTurn=null
  for(const [i,phrase] of quickTexts.entries()){
    const b=doc.createElement('button')
    b.textContent=phrase;b.onclick=()=>{
      $('pings').hidden=true
      if(performance.now()<quickNext){notify('Wait a moment before sending again.');return}
      if(game?.quick(i))quickNext=performance.now()+1450
    }
    $('pings').append(b)
  }
  $('clan').onclick=()=>social?social.openClan():openClan({profile,save:account.save,notify})

  $('launch').onsubmit=e=>{e.preventDefault();if(relay())partyUI.open();else go(false)}
  $('range').onclick=()=>go(true,{range:true})
  $('practice').onclick=()=>go(true);$('random').onclick=()=>{input.value=rand();setName()}
  input.onchange=setName
  $('profile').onclick=account.open
  $('garage').onclick=garage
  $('garagePanel').onclose=()=>{garageInfo();doc.body.classList.remove('tuning')}
  $('garageExit').onclick=()=>$('garagePanel').close()
  $('help').onclick=()=>panel('guide','How to play')
  $('mode').onclick=choose;$('stage').onclick=()=>isGround(mode)?armory(profile,account.save,mode,change,v=>previewGun=v):loadout(profile,account,bg=>{stage=bg;change();garageInfo()},mode==='ranked')
  $('sound').onclick=$('toggleSound').onclick=()=>{
    if(social?.isAudible?.()){social.silence();if(!profile.muted)sound();notify('Microphone, voice, music and effects muted.');return}
    sound()
  }
  $('screen').hidden=!doc.fullscreenEnabled
  $('screen').onclick=async()=>{try{await (doc.fullscreenElement?doc.exitFullscreen():doc.documentElement.requestFullscreen())}catch{notify('Fullscreen is unavailable in this browser.')}}
  $('graphics').onclick=()=>{
    profile.quality={High:'Auto',Auto:'Low',Low:'High'}[profile.quality]||'Auto'
    pace.reset();display.setQuality(profile.quality);settingsLabels();account.save()
  }
  $('dismiss').onclick=$('resume').onclick=()=>modal.close()
  $('dropMatch').onclick=$('exitResults').onclick=$('leave').onclick=leave;$('pause').onclick=pause;$('camera').onclick=view;$('friends').onclick=()=>social?.s?.phase==='invite'?social.open():chat.open()
  for(const a of ['boost','block']){
    $(a).onpointerdown=e=>{e.preventDefault();act(a)}
    $(a).onclick=e=>{if(!e.detail)act(a)}
  }
  guardGestures(doc,$('scene'),$('hud'),()=>!!game&&!doc.querySelector('dialog[open]'))
  riding=bindRiding($('scene'),$('fire'),{
    enabled:()=>!!game&&!doc.hidden&&game.status!=='reconnecting'&&!game.ground&&!!f?.me&&!f.me.dead&&!f.pregame&&!f.result&&!doc.querySelector('dialog[open]'),
    boostReady:()=>f.me.charge>=1&&!f.me.boost,
    reverse:()=>!!profile.leftHand,
    analog:()=>profile.touchScheme!=='heading'&&!display.tactical,
    pick:(x,y)=>{
      const m=f.me,p=display.pick?.(m,x,y)
      return p?{dir:bearing(p.x-m.x,p.z-m.z),color:p.color}:null
    },
    act,swipeAnywhere:()=>profile.touchScheme==='swipe',
    pads:left=>{
      const box=$(left?'moveRest':'aimRest').getBoundingClientRect()
      return box.width?{x:box.left+box.width/2,y:box.top+box.height/2,r:box.width/2}:null
    },
    input:rideInput,
    aimAt:(x,y,d)=>display.aimAt?.(f.me,x,y,d)??(d??Math.atan2(x-innerWidth/2,innerHeight/2-y)*2/Math.PI),
    stick:(id,x,y,dx,dy)=>{
      const ring=$(id)
      if(x===undefined){ring.hidden=true;return}
      $('riderHint').hidden=true
      ring.hidden=false
      ring.style.setProperty('--angle',(dx||dy?Math.atan2(dx,-dy):0)+'rad')
      ring.style.transform='translate('+x+'px,'+y+'px)'
      ring.firstElementChild.style.transform='translate('+dx+'px,'+dy+'px)'
    },
    closePings:()=>{if($('pings').hidden)return false;$('pings').hidden=true;return true}
  })
  clearTouch=riding.clear
  window.addEventListener('blur',clearTouch)
  doc.addEventListener('keyup',e=>riding.key(e.code,false))
  doc.addEventListener('keydown',e=>{
    if(e.repeat||e.altKey||e.metaKey||e.ctrlKey||doc.querySelector('dialog[open]')||!game)return
    if(game.ground&&!['KeyF','KeyQ','KeyM','Escape'].includes(e.code))return
    if(riding.key(e.code,true)){e.preventDefault();return}
    const a={ArrowLeft:'left',ArrowRight:'right',Space:'boost',ShiftLeft:'boost',KeyR:'block'}[e.code]
    if(a){e.preventDefault();act(a)}
    else if(e.code==='Escape'){e.preventDefault();pause()}
    else if(e.code==='KeyC')view()
    else if(e.code==='KeyF')chat.open()
    else if(e.code==='KeyQ')quickMenu()
    else if(e.code==='KeyM')$('sound').click()
  })
  let resizeTask
  window.addEventListener('resize',()=>{
    clearTimeout(resizeTask);clearTouch();foot?.clear();layout.apply()
    resizeTask=setTimeout(()=>display.resize(),75)
    if(afterTurn&&!needsTurn()){
      const next=afterTurn;afterTurn=null;$('rotate').close();next()
    }
  })
  doc.addEventListener('visibilitychange',()=>{motor.level();clearTouch();pace.reset()})
  window.addEventListener('pagehide',()=>{chat.close();partyUI.close();if(game)leave()})
}
// Feed both walkouts and riding to the governor. Static ballots and
// result panels are intentionally slower, so leave them out of the sample.
function paceDisplay(ms){
  const scale=pace.frame(ms,display.limit||1,display.ceiling||1)
  if(display.renderer&&display.quality==='Auto'&&display.limit!==scale){
    display.limit=scale;display.resize()
  }
}
let lastPaint=0
function loop(ms){
  requestAnimationFrame(loop)
  // Keep static summaries and ballots below gameplay cadence. Avoid burning
  // a 120 Hz phone's thermal headroom on frames above the 60 Hz budget.
  if(doc.hidden||(results.active||f?.phase==='end'||f?.pregame?.phase==='vote')&&ms-lastPaint<28)return
  if(game&&display.small&&display.quality==='Auto'&&ms-lastPaint<11)return
  if(game?.status==='unavailable'&&(game.party||game.resume)){
    const note=game.party?'Room closed. Ask the host for a new invite.':'Match unavailable. Start a new match to reconnect.'
    leave();notify(note);return
  }
  if(game?.status==='reconnecting'){
    if($('rejoin').hidden){
      $('rejoin').hidden=false;foot?.clear();clearTouch();pace.reset();social.suspend()
      music.voice(social.isAudible())
    }
    return
  }
  if(!$('rejoin').hidden){$('rejoin').hidden=true;prevTime=ms;monitor=0}
  if(isGround(mode)){
    if(!game&&ms-lastPaint<33)return
    const dt=Math.min((ms-prevTime)*.001,.1),t=ms*.001
    prevTime=lastPaint=ms
    const a=getArt()
    if(!game){
      if(a)a.dock(t,previewGun??primary(),style)
      else flatSpace(display,null)
      return
    }
    foot.update()
    f=game.frame(ms)
    if(game.status==='unavailable'){leave();notify('This match is unavailable. Try another room.');return}
    if(!f?.me)return
    if(f.phase!=='end')paceDisplay(ms)
    else if(pace.start)pace.reset()
    f.cosmetics=style
    f.lowDetail=display.quality==='Low'||display.limit<1
    if(telemetry&&pace.fps)f.performanceLabel=pace.fps+' FPS  ·  P95 '+pace.p95+' MS'+(f.online?'  ·  '+f.ping+' MS RTT':'')
    const perspective=hudSpace.play(f,t,a?.camera)
    book.play(f,t,social.isAudible())
    series.play(f,game)
    if(a)a.draw(perspective,dt,t)
    else flatSpace(display,perspective)
    book.painted()
    if(t-monitor>.2){
      $('quick').hidden=!f.online
      social.update(f);music.voice(social.isAudible());monitor=t
      if(modal.open)stats()
    }
    return
  }
  if(!game){
    const table=display.table
    const interval=table?.points.size||table?.spin||Math.abs(table?.speed)>.008?15:90
    if(!table?.changed&&ms-lastPaint<interval)return
  }
  const dt=Math.min((ms-prevTime)*.001,.1),t=ms*.001
  if(game)riding.update(ms)
  prevTime=lastPaint=ms;f=game?.frame(ms)
  if(f?.me){
    if(f.pregame&&f.pregame.phase!=='vote'&&intro.active)paceDisplay(ms)
    f.aim=riding.sight==='forward'?f.me.dir:riding.sight
    update(dt,t)
    if(!game)return
    book.play(f,t,social.isAudible())
    series.play(f,game)
  }
  if(game&&(!f?.me||f.result||f.pregame))return
  if(game&&f?.me)paceDisplay(ms)
  display.draw(f,dt,t)
  if(game)book.painted()
}
async function init(){
  await account.ready
  Object.assign(profile,{credits:profile.credits||0,wins:profile.wins||0,kos:profile.kos||0,model:profile.model||0,kit:profile.kit||0,bikes:profile.bikes||[0],kits:profile.kits||[0]})
  profile.xp=profile.xp||0;profile.level=1+Math.floor(profile.xp/100);profile.lastDay=profile.lastDay||0
  if(![0,1,2,3].includes(profile.primary))profile.primary=0
  mode=modes.includes(profile.mode)?profile.mode:'multiplayer';stage=stages[profile.stage]?profile.stage:0
  input.value=profile.name||rand();profile.name=input.value;updateSound()
  COLORS.forEach((c,i)=>{
    const b=doc.createElement('button');b.type='button';b.style.setProperty('--c',c);b.setAttribute('aria-label',colorNames[i]);b.title=colorNames[i];b.onclick=()=>{tint(i);account.save()};$('colors').append(b)
  })
  online();setInterval(online,30000)
  const root=$('scene')
  function flat(){
    closeStudio();$('viewBike').hidden=true
    root.replaceChildren()
    display=new Fallback(root,profile.color)
    notify('3D unavailable. Using the 2D arena.')
  }
  try{
    display=new Display(root,profile.color)
    display.renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();flat()},{once:true})
  }catch(e){console.warn('3D unavailable',e);flat()}
  display.setQuality(profile.quality);display.hideNames=!!profile.hideNames
  tint(profile.color);change();garageInfo();controls()
  if(display.table){
    $('viewBike').hidden=false
    closeStudio=showroomControls(root,()=>display.table,()=>!game&&!isGround(mode)&&!doc.querySelector('dialog[open]'))
  }
  $('play').disabled=$('practice').disabled=false
  checkLink()
  window.addEventListener('hashchange',checkLink)
  requestAnimationFrame(loop)
}
init().catch(()=>notify('Could not start the arena. Please reload.'))
