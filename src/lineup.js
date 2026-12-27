import {MAPS,obstaclesFor,VOTE_SECONDS,INTRO_SECONDS,COUNTDOWN_SECONDS} from './prematch.js'
import {SOLO_TARGET,TEAM_TARGET} from './sim.js'
import {COLORS} from './render.js'
import {gun,choice} from './combat.js'
import {arenaIntro,featured} from './tunnel.js'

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
    $('gunHelp').textContent='Steer on the left. Tap a rider on either side to shoot, or drag the right stick to aim. On desktop, click a rider or hold E to fire ahead.'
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
function plan(map,size=110){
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
  c.scale(164/size,164/size)
  for(const [x,z,w,h] of obstaclesFor(map.id,size)){
    c.fillStyle=col+'85'
    for(let i=0;i<11;i++)c.fillRect(x-w/2-i*.4,z-h/2-i,w,h)
    c.fillStyle='#f5fcff';c.fillRect(x-w/2-4,z-h/2-11,w,h)
  }
  c.restore()
  return canvas
}
export function pregameUI({teamNames,bikes,motor}){
  let tunnel,prev=-1,revved=false,render,phase='',warmed=false,curtain=-1,lastFrame=0,voteState=-1
  const riders=[]
  // Keep the lead pilot on the center dolly mark. Rebuild the graphic only
  // when a seat changes, including mid-intro replacement by another rider.
  function roster(f,opponents,changed){
    let n=0
    const m=f.me
    for(const p of f.players){
      if((m.team?p.team!==m.team:p.id!==m.id)!==opponents)continue
      n++
      let j=0
      while(j<riders.length&&riders[j].id!==p.id)j++
      const old=riders[j]
      if(!old||old.name!==p.name||old.model!==p.model||old.color!==p.color||
        old.weapon!==p.weapon||old.bot!==p.bot||old.skill!==p.skill||old.lastKos!==p.lastKos||old.lastWins!==p.lastWins)changed=true
      else riders[j]=p
    }
    if(!changed&&n===riders.length)return false
    riders.length=0
    for(const p of f.players)if((m.team?p.team!==m.team:p.id!==m.id)===opponents)riders.push(p)
    riders.sort((a,b)=>a.id-b.id)
    if(n){
      let lead=0
      for(let i=1;i<n;i++)if(opponents?(riders[i].lastKos||0)>(riders[lead].lastKos||0):riders[i].id===m.id)lead=i
      const hero=Math.floor((n-1)/2),other=riders[hero]
      riders[hero]=riders[lead];riders[lead]=other
    }
    return true
  }
  const hud=$('hud'),box=$('introShow'),list=$('lineup')
  function close(){
    if(!phase)return
    phase='';warmed=false;curtain=-1;riders.length=0
    list.replaceChildren();box.hidden=true
    hud.classList.remove('intro','counting')
    document.body.classList.remove('opening')
    motor.hold(false)
  }
  function show(f,game,display){
    const g=f.pregame,m=f.me,vote=g.phase==='vote',opponents=g.phase==='opponents',counting=g.phase==='countdown'
    const changed=phase!==g.phase
    const redraw=vote||counting?changed:roster(f,opponents,changed)
    const left=Math.max(1,Math.ceil(g.remaining)),duration=vote?VOTE_SECONDS:counting?COUNTDOWN_SECONDS:INTRO_SECONDS
    const t=duration-g.remaining
    if(changed){
      phase=g.phase
      prev=-1;revved=false;lastFrame=0;voteState=-1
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
    if(redraw){
      list.replaceChildren();list.className=''
      if(vote){
        warmed=false
        $('introKicker').textContent='ARENA VOTE'
        $('introTitle').textContent='PICK THE MAP'
        for(const id of g.choices){
          const map=MAPS[id],b=el('button','ballot')
          b.style.setProperty('--ink',themes[id])
          b.dataset.map=id
          b.append(plan(map,f.size),el('span','votes'),el('strong','',map.name),el('small','',layouts[id]))
          b.onclick=()=>{if(game.vote(id))motor.fx('tick')}
          list.append(b)
        }
      }else if(!counting){
        const side=m.team?(opponents?3-m.team:m.team):0
        const sum=riders.reduce((n,p)=>n+(p.lastKos||0),0)
        const team=teamNames[side],history=sum>0||riders.some(p=>p.lastWins>0)
        $('introKicker').textContent=MAPS[f.map].name.toUpperCase()+'   /   '+(opponents?'OPPONENTS':m.team?'YOUR TEAM':'YOUR RIDER')
        $('introTitle').textContent=side?team.toUpperCase():opponents?'CHALLENGERS':m.name.toUpperCase()
        const bots=riders.filter(p=>p.bot).length
        $('introNote').textContent=history?'LAST MATCH   /   '+sum+' KO':riders.length+(riders.length===1?' RIDER':' RIDERS')+(bots?'    ·    '+bots+' AI':'')
        list.style.setProperty('--seats',riders.length)
        const hero=riders[Math.floor((riders.length-1)/2)]
        if(riders.length>3)list.className='crowded'
        for(const p of riders){
          const card=el('div',p===hero?'starter lead':'starter')
          card.style.setProperty('--ink',COLORS[p.color])
          const label=el('div','badge')
          label.append(el('strong','',(p.id===m.id?'YOU · ':'')+p.name))
          if(history)label.append(el('small','',(p.lastKos||0)+' KO   /   '+(p.lastWins||0)+(p.lastWins===1?' WIN':' WINS')))
          else if(p.skill)label.append(el('small','',p.skill.toUpperCase()+' AI'))
          if(!display.renderer){
            const picture=el('canvas','still')
            display.portrait(picture,p);card.append(picture)
          }
          card.append(label,el('div','machine',bikes[p.model]+'   /   '+gun(p.weapon).name))
          list.append(card)
        }
      }else{
        $('introTitle').textContent=''
        $('introNote').textContent=MAPS[f.map].name.toUpperCase()+'   /   FIRST TO '+(m.team?TEAM_TARGET+' TEAM KOs':SOLO_TARGET+' KOs')
        $('introKicker').textContent=g.repeat?'REMATCH':'READY'
      }
    }
    if(vote){
      if(display.renderer&&t>.23){
        if(!g.repeat){
          if(render!==display.renderer){render=display.renderer;tunnel=arenaIntro(render,display.scene?.environment)}
          else tunnel.prepare(m.team?3:5)
        }
        if(!warmed&&t>1.25){warmed=true;display.prep?.(f,performance.now()*.001)}
      }
      const chosen=g.votes[m.id]
      const tally=g.counts[g.choices[0]]+8*g.counts[g.choices[1]]+64*(chosen??3)+f.players.length*256
      if(tally!==voteState){
        voteState=tally
        for(const b of list.children){
          const id=+b.dataset.map,count=g.counts[id]
          b.querySelector('.votes').textContent=(chosen===id?'✓  ':'')+count+(count===1?' VOTE':' VOTES')
          b.setAttribute('aria-pressed',chosen===id)
        }
        $('introNote').textContent=Object.keys(g.votes).length+' / '+f.players.length+' VOTED   ·   '+(chosen==null?'TAP TO VOTE':'VOTE RECORDED')
      }
    }else if(!counting){
      if(display.renderer){
        if(!warmed){warmed=true;display.prep?.(f,performance.now()*.001)}
        if(render!==display.renderer){render=display.renderer;tunnel=arenaIntro(render,display.scene?.environment)}
        list.classList.toggle('featured',featured(t))
        tunnel(riders,t,opponents,COLORS)
      }
      const fade=Math.min(1,(duration-t)*5,.08+t*6)
      if(curtain!==fade){curtain=fade;box.style.setProperty('--curtain',1-Math.max(0,fade))}
      if(t>=3.36&&!revved){motor.fx('burnout');revved=true}
      if(t>=3.72&&revved===true){motor.fx('lance');revved=2}
    }else{
      const now=performance.now()*.001
      display.draw(f,lastFrame?Math.min(.05,now-lastFrame):1/60,now)
      lastFrame=now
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
