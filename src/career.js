import {tape,player} from './film.js'
import {sites,playlists,battleModes} from './space-kit.js'
import {MAPS} from './prematch.js'

export const paths=[
  ['Precision','Land 12 shots on opponents.','Etched weapon','engraving',12],
  ['Support','Break 8 panes or panels, or assist a delivery.','Solar suit','suit',8],
  ['Control','Hold a point for 30 seconds or bank a core.','Victory salute','pose',30],
  ['Pursuit','Score 5 bike KOs or interceptions.','Split fairing','fairing',5]
]
const colors=[0xf99549,0x50e4d6,0xb6ff35,0xd298ff,0xff598b,0xe5eaf5]
const $=id=>document.getElementById(id)
export function cosmetics(p){
  const c={}
  paths.forEach(([, , ,key,n],i)=>c[key]=(p.challenges?.[i]||0)>=n&&!p.hideRewards?.[i])
  c.clan=paths.filter((a,i)=>p.challenges?.[i]>=a[4]).length>=2
  c.color=colors[c.clan?p.bannerColor||0:0]||colors[0]
  return c
}
export function progress(p,points){
  const i=p.challenge||0,goal=paths[i]?.[4]
  if(!goal||!points[i])return null
  p.challenges??=[0,0,0,0]
  if(p.challenges[i]>=goal)return null
  const old=p.challenges[i]||0
  p.challenges[i]=Math.min(goal,old+points[i])
  if(p.challenges[i]===goal)return paths[i][2]
  return ''
}
const percent=(bins,n)=>{
  if(!n)return null
  let i=0,k=Math.ceil(n*.95)
  while(i<bins.length-1&&k>bins[i])k-=bins[i++]
  return i
}
const fmt=(n,unit='')=>n==null?'—':n+unit
const mem=()=>performance.memory?.usedJSHeapSize?Math.round(performance.memory.usedJSHeapSize/1048576):null
function line(parent,cls,text){
  const el=document.createElement('div')
  el.className=cls;el.textContent=text;parent.append(el)
  return el
}
const aggregate=(f)=>f.relay?[f.me.deliveries,f.me.assists,f.me.intercepts].join(' / ')+'  banks / assists / stops':f.zone?Math.floor(f.me.held)+' s held':''
export function career(profile,save,paint){
  const d=document.createElement('dialog')
  d.id='career'
  d.innerHTML=`<button class="icon x" id="careerClose" aria-label="Close career"><svg><use href="#close"/></svg></button>
    <div class="kicker">BIKER LITE &nbsp; / &nbsp; CAREER</div>
    <div id="careerNav"><button>Mastery</button><button>Highlights</button><button>Reports</button></div>
    <section id="trackPanel"></section><section id="filmPanel" hidden></section><section id="dataPanel" hidden></section>`
  document.body.append(d)
  const banner=line($('hud'),'matchReward','')
  banner.hidden=true
  let latest,dispose,record,start=0,last=0,born=0,wasDead=false,seen=false,done=false
  let pending=null,scene,heldTime=0,gate=0,steps=[],ready=false
  function updatePaint(){
    const c=cosmetics(profile)
    document.body.style.setProperty('--career-color','#'+c.color.toString(16).padStart(6,'0'))
    paint(c)
  }
  function tracks(){
    const box=$('trackPanel')
    box.replaceChildren()
    line(box,'careerLead','Choose one challenge to track. Switch any time without losing progress.')
    const grid=line(box,'pathGrid','')
    const styles=cosmetics(profile)
    paths.forEach(([title,tip,reward,key,goal],i)=>{
      const b=document.createElement('button'),n=profile.challenges?.[i]||0,complete=n>=goal
      b.dataset.path=i;b.setAttribute('aria-pressed',complete?styles[key]:i===(profile.challenge||0))
      line(b,'pathCount',complete?styles[key]?'EQUIPPED':'EQUIP':n+' / '+goal)
      line(b,'pathName',title)
      line(b,'pathHelp',complete?reward+' unlocked':tip)
      const meter=line(b,'pathMeter','')
      meter.style.setProperty('--progress',Math.min(100,n/goal*100)+'%')
      line(b,'pathPrize',complete?'Tap to '+(styles[key]?'remove':'equip'):(i===(profile.challenge||0)?'Tracking':'Select')+'   /   '+reward)
      b.onclick=()=>{
        if(complete){
          profile.hideRewards??=[]
          profile.hideRewards[i]=!!styles[key]
        }else profile.challenge=i
        save();updatePaint();tracks()
      }
      grid.append(b)
    })
    line(box,'careerLead',styles.clan?'Clan colors · Choose your local accent for unlocked finishes.':'Complete two challenges to unlock clan colors. Finishes are cosmetic.')
    if(styles.clan){
      const swatches=line(box,'pathSwatches','')
      colors.forEach((color,i)=>{
        const b=document.createElement('button')
        b.style.background='#'+color.toString(16).padStart(6,'0')
        b.setAttribute('aria-label',['Solar','Ice','Volt','Violet','Plasma','Pearl'][i])
        b.setAttribute('aria-pressed',i===(profile.bannerColor||0))
        b.onclick=()=>{profile.bannerColor=i;save();updatePaint();tracks()}
        swatches.append(b)
      })
    }
  }
  function highlights(){
    const box=$('filmPanel')
    box.replaceChildren()
    if(!latest){line(box,'careerLead','Complete a match to review the last result. Highlights stay in this tab until you close it.');return}
    line(box,'pathName',latest.title)
    line(box,'pathPrize',latest.note)
    if(latest.clip){
      const canvas=document.createElement('canvas')
      canvas.width=960;canvas.height=480
      box.append(canvas)
      const row=line(box,'clipTools','')
      const save=document.createElement('button'),share=document.createElement('button')
      save.textContent='Prepare clip';share.textContent='Share';share.hidden=true
      row.append(save,share)
      const info=line(row,'','Silent · No names, chat or voice.')
      dispose=player(canvas,latest.clip,save,share,info)
    }else line(box,'careerLead','No qualifying play in this match.')
  }
  function reports(){
    const box=$('dataPanel')
    box.replaceChildren()
    const enable=document.createElement('button')
    enable.className='careerAction';enable.id='reportOpt'
    enable.textContent=profile.recordStats?'Local reports · On':'Enable local reports'
    enable.onclick=()=>{profile.recordStats=!profile.recordStats;save();reports()}
    box.append(enable)
    line(box,'careerLead','Opt in to keep the last 12 match reports here. Frame gaps and input to frame submission are estimates. JS heap appears only when supported. Nothing is uploaded.')
    for(const r of profile.reports||[]){
      const card=line(box,'reportCard','')
      line(card,'pathPrize',r.title+'   /   '+r.outcome)
      line(card,'',r.surface+' · '+r.fps+' FPS · p95 '+fmt(r.p95,' ms')+' · input p95 '+fmt(r.input,' ms')+' · heap '+fmt(r.heap,' MB'))
      line(card,'','First contact '+fmt(r.contact,' s')+' · first hit '+fmt(r.firstHit,' s')+' · early deaths '+r.early+' · '+r.side+' · '+r.wonSide)
      if(r.compare)line(card,'',r.compare)
      line(card,'',r.voice?'Voice active during play':'Voice off during play')
    }
    if(profile.reports?.length){
      const erase=document.createElement('button')
      erase.className='careerAction';erase.textContent='Clear reports'
      erase.onclick=()=>{profile.reports=[];save();reports()}
      box.append(erase)
    }
  }
  function select(i){
    dispose?.();dispose=null
    ;['trackPanel','filmPanel','dataPanel'].forEach((key,j)=>{
      $(key).hidden=i!==j
      $('careerNav').children[j].setAttribute('aria-pressed',i===j)
    })
    ;[tracks,highlights,reports][i]()
    d.scrollTop=0
  }
  function open(i=0){
    if(document.pointerLockElement)document.exitPointerLock()
    select(i);if(!d.open)d.showModal()
  }
  $('careerClose').onclick=()=>d.close()
  d.onclose=()=>{dispose?.();dispose=null}
  Array.from($('careerNav').children).forEach((b,i)=>b.onclick=()=>select(i))
  $('careerKey').onclick=$('openPaths').onclick=$('pathOpen').onclick=()=>open()
  $('logOpen').onclick=()=>open(2)
  for(const event of ['pointerdown','keydown']){
    document.addEventListener(event,e=>{
      if(!record?.bins||pending!==null||document.querySelector('dialog[open]')||e.repeat)return
      pending=performance.now()
    },true)
  }
  function reset(){
    banner.hidden=true;ready=seen=done=false
    record=scene=null;last=start=born=heldTime=gate=0;steps=[];pending=null
  }
  function tick(f,t,voice){
    if(f.mode==='range')return
    const m=f.me,final=f.phase==='end'||f.result?.phase==='podium',live=f.phase?f.phase==='live':!f.pregame&&!f.result
    // Account for events that arrive on the same tick as the final score.
    if(final&&(done||!seen))return
    if(done)reset()
    if(f.pregame||f.phase==='ready'){ready=true;return}
    if(live&&!seen){
      start=born=t;seen=true;scene=tape();wasDead=!!m.dead
      const sampled=!!profile.recordStats
      record={bins:sampled?new Uint32Array(1001):null,inputs:sampled?new Uint32Array(1001):null,n:0,total:0,keys:0,
        early:0,contact:null,firstHit:null,kos:0,deaths:0,voice:false,xp:profile.xp,credits:profile.credits,
        reporting:sampled,late:!ready&&f.remaining<176,initialLevel:profile.level,baseMastery:[...(profile.mastery||[])]}
    }
    if(!seen)return
    if(live){
      if(wasDead&&!m.dead)born=t
      wasDead=!!m.dead
      if(record.bins&&!document.hidden){
        const gap=Math.round((t-last)*1000)
        if(last&&gap>0&&gap<1000){record.bins[gap]++;record.n++;record.total+=gap}
        record.voice ||= voice
      }
      last=t
    }else last=0
    scene.capture(f,t)
    const points=[0,0,0,0]
    if(f.zone&&m.held>heldTime){points[2]=Math.floor(m.held)-Math.floor(heldTime);heldTime=m.held}
    if(live&&f.objective&&t>=gate){
      gate=t+1
      if(!m.dead&&f.objective.zones.some(z=>z.team===m.team&&Math.hypot(m.x-z.x,m.z-z.z)<z.radius))points[2]++
    }
    for(const e of f.events){
      if(e.type==='explode'&&e.hits?.length){
        if(e.id===m.id)record.firstHit??=Math.round((t-start)*10)/10
        if(e.id===m.id||e.hits.some(h=>h.id===m.id))record.contact??=Math.round((t-start)*10)/10
      }
      const you=e.id===m.id
      if(e.type==='breach'&&you)points[1]++
      if(e.type==='shot'&&you){
        if(e.hit||e.rays?.some(v=>v[4])){
          points[0]++
          record.firstHit??=Math.round((t-start)*10)/10
          record.contact??=record.firstHit
        }
        points[1]+=e.impacts?.filter(i=>i.broke).length||0
      }
      if(e.type==='ko'||e.type==='crash'){
        const shooter=e.killer??e.id,down=e.victim??e.id
        if(shooter===m.id&&down!==m.id){
          record.kos++
          if(e.type==='crash'||m.bike||e.trail)points[3]++
        }
        if(down===m.id){
          record.deaths++
          if(t-born<5)record.early++
          if(e.killer||e.type==='ko')record.contact??=Math.round((t-start)*10)/10
        }
      }
      if(e.type==='shot'&&(e.hit===m.id||e.rays?.some(v=>v[4]===m.id)))record.contact??=Math.round((t-start)*10)/10
      if(e.type==='relay'&&you){
        if(e.kind==='delivery')points[2]+=30
        if(e.kind==='intercept')points[3]++
        if(e.kind==='assist')points[1]+=8
      }
    }
    if(points[profile.challenge||0])advance(points)
    if(final){finish(f);done=true}
  }
  function advance(points){
    const before=cosmetics(profile).clan
    const prize=progress(profile,points)
    if(prize!==null){
      if(prize){
        steps.push(prize)
        if(!before&&cosmetics(profile).clan)steps.push('Clan colors')
        updatePaint()
      }
      save()
    }
  }
  function finish(f){
    const m=f.me,result=f.result
    const winner=result?(result.team||result.id):f.winner
    const win=winner===(m.team||m.id)
    const title=(f.phase?playlists[battleModes.indexOf(f.mode)]+' · '+sites[f.map]:'Ride · '+(MAPS[f.map]?.name||'Arena'))
    const outcome=winner?win?'Victory':'Defeat':'Draw'
    const extra=aggregate(f)
    if(profile.level>record.initialLevel)steps.push('Level '+profile.level)
    if(profile.mastery?.some((n,i)=>[10,30,75,150].some(k=>n>=k&&(record.baseMastery[i]||0)<k)))steps.push('Weapon mastery')
    const note=[(m.matchKos??m.kos)+' KO',extra,'+'+(profile.xp-record.xp)+' XP','+'+(profile.credits-record.credits)+' CR',...steps].filter(Boolean).join('  ·  ')
    latest={title:title+'  /  '+outcome,note,clip:scene.clip}
    banner.textContent=steps.length?'UNLOCKED   /   '+steps.join(' · '):'+'+(profile.xp-record.xp)+' XP   /   +'+(profile.credits-record.credits)+' CR'
    banner.hidden=false
    // A local difficulty hint only. Never use it for matchmaking rewards.
    if(!record.late&&f.mode!=='ranked'&&f.mode!=='easy'){
      const margin=record.kos-record.deaths
      const delta=Math.max(-30,Math.min(30,margin*5+(win?7:-4)))
      profile.skillRating=Math.max(850,Math.min(1350,(profile.skillRating??1000)+delta))
      save()
    }
    if(record.bins){
      const a=f.matchScores||[],b=f.roundWins||[]
      const compare=['hardpoint','frontline','ctf'].includes(f.mode)?'Objectives '+a.join('–')+' · rounds '+b.join('–'):''
      const surface=window.navigator.standalone||matchMedia('(display-mode: standalone)').matches?'Home screen':'Browser'
      const entry={title,outcome,surface,side:m.team?'Side '+m.team:'Solo',wonSide:m.team&&winner?'Side '+winner+' won':outcome,voice:record.voice,
        fps:Math.round(1000*record.n/Math.max(1,record.total)),p95:percent(record.bins,record.n),input:percent(record.inputs,record.keys),heap:mem(),
        contact:record.contact,firstHit:record.firstHit,early:record.early,compare}
      profile.reports=[entry,...profile.reports||[]].slice(0,12)
      save()
    }
  }
  function painted(){
    if(pending==null||!record?.inputs)return
    const ms=Math.max(0,Math.round(performance.now()-pending))
    record.inputs[Math.min(1000,ms)]++;record.keys++;pending=null
  }
  updatePaint()
  return {play:tick,painted,reset,recap:()=>open(1),close(){d.close();reset()}}
}
