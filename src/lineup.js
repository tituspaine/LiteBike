import {MAPS,VOTE_SECONDS,INTRO_SECONDS,COUNTDOWN_SECONDS} from './prematch.js'
import {COLORS} from './render.js'
import {gun,choice} from './combat.js'
import {arenaIntro} from './tunnel.js'

const $=id=>document.getElementById(id)
const el=(tag,cls,txt)=>{
  const n=document.createElement(tag)
  n.className=cls
  if(txt!=null)n.textContent=txt
  return n
}
const themes=['#ff86b6','#66edff','#ff9447']
const tuning=['Stock','Overclock','Focus lens']
const weapons=['Rapid pulses','Precision beam','Three-way spread']
const layouts=['Eight city blocks','Ice channels','Reactor maze']

export function loadout(profile,account,apply,ranked){
  const d=$('arsenal')
  let weapon=choice(profile.weapon),kit=ranked?0:choice(profile.tuning),bg=profile.stage||0
  const unlocked=profile.mods||[0]
  function draw(){
    function options(id,labels,active,on,sub){
      const row=$(id)
      row.replaceChildren()
      for(const [i,n] of labels.entries()){
        const b=el('button','gearPart',n)
        if(sub)b.append(el('small','',sub[i]))
        b.setAttribute('aria-pressed',active===i)
        b.onclick=()=>{on(i);draw()}
        if(id==='tuningList'&&ranked&&i)b.disabled=true
        row.append(b)
      }
    }
    options('gunList',[0,1,2].map(n=>gun(n).name),weapon,i=>weapon=i,weapons)
    options('tuningList',tuning,kit,i=>kit=i,['Balanced','Faster · shorter','Slower · farther'])
    options('backdrops',MAPS.map(m=>m.name),bg,i=>bg=i)
    const current=gun(weapon,kit),cost=kit&&!unlocked.includes(kit)?50:0
    $('gunStats').textContent=current.range+' m range    /    '+current.cooldown+'s recharge    /    '+(ranked?'Ranked · Stock only':profile.credits+' CR')
    $('gunHelp').textContent='Drag on the left to steer. Drag on the right to aim and fire, or point and hold with a mouse. Hold the crosshair or E for auto-fire.'
    $('saveGear').textContent=cost?(profile.credits<cost?'NEED '+(cost-profile.credits)+' MORE CR':'UNLOCK & EQUIP  ·  50 CR'):'EQUIP'
    $('saveGear').disabled=profile.credits<cost
    $('saveGear').onclick=()=>{
      if(cost>profile.credits)return
      if(cost){profile.credits-=cost;profile.mods=[...unlocked,kit]}
      profile.weapon=weapon
      if(!ranked)profile.tuning=kit
      profile.stage=bg;account.save();apply(bg);d.close()
    }
  }
  $('closeGear').onclick=()=>d.close()
  draw();d.showModal()
}

// A miniature overhead projection of the exact collision layout.
function plan(map){
  const canvas=el('canvas','holo')
  canvas.width=640;canvas.height=320
  const c=canvas.getContext('2d'),col=themes[map.id]
  const back=c.createLinearGradient(0,0,0,320)
  back.addColorStop(0,col+'99');back.addColorStop(.37,col+'16');back.addColorStop(1,'#02041299')
  c.fillStyle=back;c.fillRect(0,0,640,320)
  c.fillStyle='#fff9';c.beginPath();c.arc(464,62,38,0,Math.PI*2);c.fill()
  c.fillStyle='#0c0e24'
  for(let i=0;i<100;i++){
    const h=20+Math.sin(i*36)*19+Math.cos(i*14)*24+(i%6?0:28)
    const x=i*6.6
    c.fillStyle='#0c0e24';c.fillRect(x,85-h,11,110)
    if(map.id!==0){c.beginPath();c.moveTo(x-36,83);c.lineTo(x,62-h);c.lineTo(x+60,100);c.fill()}
    c.fillStyle=col+'99';c.fillRect(x,86-h,2,15)
  }
  c.fillStyle='#080919';c.fillRect(0,86,640,240)
  c.save()
  c.translate(320,173);c.transform(.85,.19,-.43,.55,0,0)
  c.fillStyle=col+'18';c.fillRect(-164,-164,328,328)
  c.strokeStyle=col+'4c';c.lineWidth=1
  for(let i=-12;i<=12;i++){
    c.beginPath();c.moveTo(i*32,-255);c.lineTo(i*32,300);c.moveTo(-600,i*32);c.lineTo(600,i*32);c.stroke()
  }
  c.strokeStyle=col;c.lineWidth=3;c.strokeRect(-164,-164,328,328)
  for(const [x,z,w,h] of map.obstacles){
    c.fillStyle=col+'85'
    for(let i=0;i<11;i++)c.fillRect(x-w/2-i*.4,z-h/2-i,w,h)
    c.fillStyle='#f5fcff';c.fillRect(x-w/2-4,z-h/2-11,w,h)
  }
  c.restore()
  return canvas
}
export function pregameUI({teamNames,bikes,motor}){
  let stage='',tunnel,prev=-1,revved=false,render,phase=''
  const hud=$('hud'),box=$('introShow'),list=$('lineup')
  function close(){
    if(!phase)return
    phase=stage=''
    list.replaceChildren();box.hidden=true
    hud.classList.remove('intro','counting')
    document.body.classList.remove('opening')
    motor.hold(false)
  }
  function show(f,game,display){
    const g=f.pregame,m=f.me,vote=g.phase==='vote',opponents=g.phase==='opponents',counting=g.phase==='countdown'
    const riders=vote||counting?[]:f.players.filter(p=>(m.team?p.team!==m.team:p.id!==m.id)===opponents).sort((a,b)=>a.id-b.id)
    const key=g.phase+f.map+'-'+riders.map(p=>p.id).join()+'-'+g.choices.join()
    const left=Math.max(1,Math.ceil(g.remaining)),duration=vote?VOTE_SECONDS:counting?COUNTDOWN_SECONDS:INTRO_SECONDS
    const t=duration-g.remaining
    if(phase!==g.phase){
      phase=g.phase
      prev=-1;revved=false
      hud.classList.remove('down')
      hud.classList.add('intro')
      hud.classList.toggle('counting',counting)
      $('return').hidden=$('fade').hidden=$('pings').hidden=true
      document.body.classList.toggle('opening',!counting)
      box.hidden=false;box.className=g.phase==='team'?'homeLineup':g.phase
      motor.hold(true)
      box.classList.toggle('flat',!display.renderer)
      if(!counting)motor.fx('round')
    }
    if(stage!==key){
      stage=key;list.replaceChildren()
      if(vote){
        $('introKicker').textContent='ARENA VOTE'
        $('introTitle').textContent='PICK THE MAP'
        for(const id of g.choices){
          const map=MAPS[id],b=el('button','ballot')
          b.style.setProperty('--ink',themes[id])
          b.dataset.map=id
          b.append(plan(map),el('span','votes'),el('strong','',map.name),el('small','',layouts[id]))
          b.onclick=()=>{if(game.vote(id))motor.fx('tick')}
          list.append(b)
        }
      }else if(!counting){
        const side=m.team?(opponents?3-m.team:m.team):0
        const sum=riders.reduce((n,p)=>n+(p.lastKos||0),0)
        const team=teamNames[side]
        $('introKicker').textContent=MAPS[f.map].name.toUpperCase()+'   /   '+(opponents?'OPPONENTS':m.team?'YOUR TEAM':'YOUR RIDER')
        $('introTitle').textContent=side?team.toUpperCase():opponents?'CHALLENGERS':m.name.toUpperCase()
        $('introNote').textContent=sum?'LAST MATCH   /   '+sum+' KO   ·   '+riders.length+(riders.length===1?' RIDER':' RIDERS'):(m.team?'TEAM  /  ':'')+riders.length+(riders.length===1?' RIDER':' RIDERS')+'    ·    '+riders.filter(p=>p.bot).length+' AI'
        list.style.setProperty('--seats',riders.length)
        for(const p of riders){
          const card=el('div','starter')
          card.style.setProperty('--ink',COLORS[p.color])
          const label=el('div','badge')
          label.append(el('strong','',(p.id===m.id?'YOU · ':'')+p.name),el('small','',(p.lastKos||0)+' KO   /   '+(p.lastWins||0)+' WINS · LAST MATCH'))
          if(!display.renderer){
            const picture=el('canvas','still')
            display.portrait(picture,p);card.append(picture)
          }
          card.append(label,el('div','machine',bikes[p.model]+'   /   '+gun(p.weapon).name))
          list.append(card)
        }
      }else{
        $('introTitle').textContent=''
        $('introNote').textContent=MAPS[f.map].name.toUpperCase()+'   /   '+(m.team?'FIRST TO 8 TEAM KOs':'FIRST TO 5 KOs')
        $('introKicker').textContent='READY'
      }
    }
    if(vote){
      const chosen=g.votes[m.id]
      for(const b of list.children){
        const id=+b.dataset.map,count=g.counts[id]
        const v=(chosen===id?'✓  ':'')+count+(count===1?' VOTE':' VOTES')
        if(b.querySelector('.votes').textContent!==v)b.querySelector('.votes').textContent=v
        if(b.getAttribute('aria-pressed')!==String(chosen===id))b.setAttribute('aria-pressed',chosen===id)
      }
      const n=Object.keys(g.votes).length+' / '+f.players.length+' VOTED   ·   '+(chosen==null?'TAP TO VOTE':'VOTE RECORDED')
      if($('introNote').textContent!==n)$('introNote').textContent=n
    }else if(!counting){
      if(display.renderer){
        if(render!==display.renderer){render=display.renderer;tunnel=arenaIntro(render,display.scene?.environment)}
        tunnel(riders,t,opponents,COLORS)
      }
      const fade=Math.min(1,(duration-t)*5,.08+t*6)
      box.style.setProperty('--curtain',1-Math.max(0,fade))
      if(t>=3.36&&!revved){motor.fx('burnout');revved=true}
      if(t>=3.72&&revved===true){motor.fx('lance');revved=2}
    }else{
      display.draw(f,.033,performance.now()*.001)
    }
    if(prev!==left){
      prev=left
      if(counting){motor.fx('tick');$('introTitle').textContent=String(left)}
      $('introCount').textContent=vote?'CLOSES IN '+left+'s':counting?'':opponents?'UP NEXT   /   YOUR SIDE':'STARTING GRID'
    }
    $('introBar').style.transform='scaleX('+Math.max(0,g.remaining/duration)+')'
  }
  return {show,close,get active(){return !!phase}}
}
