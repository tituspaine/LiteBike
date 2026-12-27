// The same 30 Hz ground rules run in a match and in local practice.
// Movement inputs are world axes. Only the simulation traces shots, awards
// points and changes the integrity of a pane or bulkhead.
import {dx,dz,bearing,wrap} from './heading.js'

const goals={outpost:75,strike:35,solo:20,snipers:25}
export const isGround=mode=>typeof mode==='string' && Object.hasOwn(goals,mode)
export const guns=[
  {name:'Vektor',mag:28,damage:27,delay:.10,range:60,reload:1.55},
  {name:'Kestrel',mag:36,damage:18,delay:.067,range:34,reload:1.32},
  {name:'Monsoon',mag:7,damage:112,delay:.66,range:19,reload:1.95},
  {name:'Atlas',mag:5,damage:115,delay:1.04,range:96,reload:2.18},
  {name:'Talon',mag:12,damage:31,delay:.20,range:40,reload:1.08}
]
// A loadout trades magazine capacity for reload speed. Damage and rate
// of fire never increase. Sidearms and the sniper playlist stay stock.
const magazines=guns.map((g,i)=>[1,.8,1.25].map(scale=>i===4?g:{
  ...g,mag:Math.round(g.mag*scale),reload:Math.round(100*g.reload*scale)/100
}))
export function equipped(weapon,mod=0){
  const kit=magazines[weapon]||magazines[0]
  return kit[mod===1||mod===2?mod:0]
}
const HZ=30, SIZE=32, R=.38, EYE=1.55, SPEED=6.7
const round=n=>Math.round(n*1000)/1000
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const ticks=seconds=>Math.round(seconds*HZ)
const seconds=t=>round(Math.max(0,t)/HZ)
const distance=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z)
const mirror=(x,z,w,d,h,m='solid')=>{
  const side=[[x,z,w,d,h,m],[-x,z,w,d,h,m]]
  return z?[...side,...side.map(([x])=>[x,-z,w,d,h,m])]:side
}
// x, z, width, depth, height, surface. Indices stay fixed after a breach
// so a late joiner needs only the list of missing pieces.
const plans=[
  [ // Docking bays with two glazed corridors and a cross-shaped plaza
    ...mirror(17,9,5,9,5.6),...mirror(9,20,6,4,2.65),
    ...mirror(7,7,3,3,3.2),...mirror(20,23,4,5,6.8),
    ...mirror(17,0,.38,9,3.5,'glass'),...mirror(11.5,7,6,.44,2.7,'panel')
  ],
  [ // Twin hangars with long sight lines around the outer hull
    ...mirror(13,8,14,3.5,4.8),...mirror(13,21,3.5,9,6.2),
    ...mirror(21,17,3,5,2.7),...mirror(8,0,3,3,2.2),
    ...mirror(13,13.125,.46,6.75,3.1,'glass'),...mirror(14,0,.5,12.5,3,'panel')
  ],
  [ // Reactor, blast fins and service tunnels
    ...mirror(9,11,4,10,6.3),...mirror(17,19,8,3,3.5),
    ...mirror(20,6,4,6,4.4),...mirror(10,25,4,3,2.6),
    ...mirror(14.5,7,7,.44,3.4,'glass'),...mirror(9,0,.52,12,3.1,'panel')
  ]
]
export const covers=map=>plans[map]||plans[0]
const free=(x,z,plan,broken)=>{
  if(Math.abs(x)>SIZE-R||Math.abs(z)>SIZE-R)return false
  for(let i=0;i<plan.length;i++){
    const b=plan[i]
    if(Math.abs(x-b[0])<b[2]/2+R && Math.abs(z-b[1])<b[3]/2+R && !broken.includes(i))return false
  }
  return true
}
export function moveGround(p,mx,mz,dt,map,broken=[]){
  const span=SPEED*Math.min(.35,Math.max(0,dt))/Math.max(1,Math.hypot(mx,mz))
  if(!span||!mx&&!mz)return
  const steps=Math.ceil(span/.28),sx=mx*span/steps,sz=mz*span/steps,plan=covers(map)
  for(let k=0;k<steps;k++){
    if(free(p.x+sx,p.z,plan,broken))p.x+=sx
    if(free(p.x,p.z+sz,plan,broken))p.z+=sz
  }
}

// Ray and axis-aligned footprint intersection, measured along the floor.
// A positive margin allows a walking radius for path planning.
function entry(x,z,vx,vz,b,margin=0){
  const w=b[2]/2+margin,d=b[3]/2+margin
  let lo=0,hi=Infinity
  if(Math.abs(vx)<1e-9){if(Math.abs(x-b[0])>w)return Infinity}
  else {
    const a=(b[0]-x)/vx,s=w/Math.abs(vx)
    lo=Math.max(lo,a-s);hi=a+s
  }
  if(Math.abs(vz)<1e-9){if(Math.abs(z-b[1])>d)return Infinity}
  else{
    const a=(b[1]-z)/vz,s=d/Math.abs(vz)
    lo=Math.max(lo,a-s);hi=Math.min(hi,a+s)
  }
  return lo<=hi?lo:Infinity
}

const pads=[[-27,0],[27,0],[-26,-17],[26,17],[-26,17],[26,-17],[-21,-29],[21,29],[-21,29],[21,-29]]
const patrol=[[0,0],[-4,-23],[4,23],[-26,0],[26,0]]
const hills=[[0,0],[0,-19],[0,19]]
const callsigns=['Rook','Flint','Nova','Six','Knox','Vega']
const navCache=new Map()
function pathClear(a,b,plan){
  const vx=b.x-a.x,vz=b.z-a.z
  for(const wall of plan)if(wall[5]==='solid' && entry(a.x,a.z,vx,vz,wall,R+.03)<=1)return false
  return true
}
// Static visibility graph around solid corners. A pane across a planned route
// is deliberately traversable in the graph. The bot has to shoot it first.
function graph(map){
  if(navCache.has(map))return navCache.get(map)
  const plan=covers(map),points=[]
  for(const [x,z,w,d,,m] of plan){
    if(m!=='solid')continue
    for(const dx of [-1,1])for(const dz of [-1,1]){
      const p={x:x+dx*(w/2+.75),z:z+dz*(d/2+.75),links:[]}
      if(free(p.x,p.z,plan,[]))points.push(p)
    }
  }
  points.forEach((a,i)=>points.forEach((b,j)=>{
    if(i!==j && pathClear(a,b,plan))a.links.push([j,distance(a,b)])
  }))
  navCache.set(map,points)
  return points
}
function waypoint(p,goal,map){
  const plan=covers(map)
  if(pathClear(p,goal,plan))return goal
  const points=graph(map)
  const costs=points.map(v=>pathClear(v,goal,plan)?distance(v,goal):Infinity)
  const seen=new Uint8Array(points.length)
  let best=Infinity,next=goal
  for(;;){
    let min=best,k=-1
    for(let i=0;i<costs.length;i++)if(!seen[i]&&costs[i]<min){k=i;min=costs[i]}
    if(k<0)return next
    seen[k]=1
    const v=points[k],full=min+distance(p,v)
    if(full<best&&pathClear(p,v,plan)){best=full;next=v}
    for(const [j,len] of v.links)if(min+len<costs[j])costs[j]=min+len
  }
}
const controls=/^I([1-9]\d{0,5}),(-?\d{1,3}),(-?\d{1,3}),(\d{1,4}),([012]),([01])(?:,([01])(?:,(-?\d{1,3}))?)?$/
export class Ground {
  constructor(mode,opts={}){
    this.mode=isGround(mode)?mode:'outpost'
    this.target=goals[this.mode]
    this.capacity=[2,4,6].includes(opts.capacity)?opts.capacity:6
    this.fixed=[0,1,2].includes(opts.map)?opts.map:null
    this.ground=true
    this.hz=HZ
    this.tick=0
    this.riders=new Map()
    this.nextId=1
    this.reset(opts.pregame!==false)
  }
  reset(ready=true){
    this.map=this.fixed??(this.map==null?Math.floor(Math.random()*3):(this.map+1+Math.floor(Math.random()*2))%3)
    this.phase=ready?'ready':'live'
    this.until=this.tick+ticks(ready?3:180)
    this.events=[]
    this.scores=[0,0]
    this.winner=0
    this.broken=[]
    this.integrity=covers(this.map).map(b=>b[5]==='glass'?34:b[5]==='panel'?92:Infinity)
    this.zone=this.mode==='outpost'?{x:0,z:0,r:4.2,team:0,contested:false,left:30}:null
    this.control=[0,0]
    for(const p of this.riders.values())p.hp=0
    for(const p of this.riders.values()){
      p.kos=p.deaths=p.holdTicks=0
      this.spawn(p)
    }
  }
  spawn(p){
    let best=-Infinity,pad
    for(let i=0;i<pads.length;i++){
      const [x,z]=pads[i]
      if(p.team && (p.team===1)!==(x<0))continue
      let score=-i*.3+Math.random()
      for(const q of this.riders.values()){
        if(p===q||q.hp<=0)continue
        const d=Math.hypot(x-q.x,z-q.z)
        if(d<4)score-=100
        if(!p.team||p.team!==q.team)score-=Math.max(0,23-d)
      }
      if(score>best){best=score;pad={x,z}}
    }
    const {x,z}=pad
    Object.assign(p,{x,z,hp:100,dir:bearing(-x,-z),pitch:0,speed:0,mx:0,mz:0,weapon:p.primary,
      rounds:[equipped(p.primary,p.mod).mag,guns[4].mag],reloadEnd:0,fireAt:0,respawnTick:0,shieldEnd:this.tick+ticks(1.5),
      history:new Float64Array(6),samples:0,lastInput:-Infinity,held:false,tap:null,swap:false,load:false,swapAt:0,lastHit:this.tick,
      nextThink:0,focus:0,lock:0,patrol:p.id%3,sighting:null})
  }
  seat(bot,side,color,name,weapon,mod){
    const all=[...this.riders.values()]
    if(all.length>=this.capacity)return null
    const id=this.nextId++,used=new Set(all.map(q=>q.color))
    color=Number.isInteger(+color)&&+color>=0&&+color<6?+color:0
    while(used.has(color))color=(color+1)%6
    let team=0
    if(this.mode!=='solo'){
      const a=all.filter(p=>p.team===1).length,b=all.length-a
      team=+side===1&&a<this.capacity/2?1:+side===2&&b<this.capacity/2?2:a<=b?1:2
    }
    const primary=this.mode==='snipers'?3:bot?color%4:[0,1,2,3].includes(+weapon)?+weapon:0
    const alias=bot?callsigns[color]:name||'Pilot-'+String(id).padStart(3,'0')
    const p={id,name:alias,bot,team,color,primary,mod:this.mode!=='snipers'&&(+mod===1||+mod===2)?+mod:0,kos:0,deaths:0,holdTicks:0,ack:0}
    this.spawn(p)
    this.riders.set(id,p)
    return p
  }
  populate(){
    while(this.riders.size<this.capacity)this.seat(true,0,0)
  }
  addHuman(name,color,model,kit,side,weapon,mod){
    if(this.riders.size===this.capacity){
      const bots=[...this.riders.values()].filter(q=>q.bot)
      if(!bots.length)return null
      // Auto seats alternate human teammates even when their preferred
      // paints happen to be assigned to bots on the same team.
      const a=bots.filter(p=>p.team===1).length,b=bots.filter(p=>p.team===2).length
      const chosen=+side|| (a>b?1:b>a?2:0)
      const preferred=bots.filter(q=>q.team===chosen)
      const choices=preferred.length?preferred:bots
      const q=choices.find(p=>p.color===+color)||choices[0]
      this.leave(q)
      side=q.team
    }
    return this.seat(false,side,color,name,weapon,mod)
  }
  leave(p){this.riders.delete(p.id)}
  command(p,str){
    if(typeof str!=='string'||str.length>52||this.riders.get(p.id)!==p)return false
    const m=controls.exec(str)
    if(!m)return false
    const [,seq,x,z,yaw,fire,load,swap,pitch]=m.map(v=>Number(v??0))
    if(Math.abs(x)>100||Math.abs(z)>100||yaw>=4000||Math.abs(pitch)>900)return false
    if(p.ack&&((seq-p.ack+999999)%999999>499999||seq===p.ack))return true
    p.ack=seq
    if(this.phase!=='live'||!p.hp)return true
    p.mx=x/100;p.mz=z/100;p.dir=yaw/1000;p.pitch=pitch/1000
    p.lastInput=this.tick
    if(fire===2||fire===1&&!p.held)p.tap={dir:p.dir,pitch:p.pitch,until:this.tick+6}
    p.held=fire===1
    if(load)p.load=true
    if(swap&&this.mode!=='snipers')p.swap=true
    return true
  }
  bot(p){
    const plan=covers(this.map)
    let target=null,visible=null,dist=Infinity,sight=Infinity
    for(const q of this.riders.values()){
      if(q===p||q.hp<=0||p.team&&q.team===p.team)continue
      const d=distance(p,q)
      if(d>=dist || this.tick<q.shieldEnd)continue
      if(plan.some((b,i)=>b[5]!=='glass'&&!this.broken.includes(i)&&entry(p.x,p.z,q.x-p.x,q.z-p.z,b)<=1))continue
      target=q;dist=d
      if(d>guns[p.weapon].range)continue
      sight=d;visible=q
    }
    p.lastInput=this.tick
    p.nextThink=this.tick+4+Math.floor(Math.random()*3)
    p.held=false;p.mx=p.mz=0
    // No wall vision. A bot can investigate its last sighting, then
    // patrols the next open lane instead of following a hidden enemy.
    if(target)p.sighting={x:target.x,z:target.z,expires:this.tick+ticks(2)}
    if(!target && p.sighting?.expires>this.tick && distance(p,p.sighting)>1)target=p.sighting
    if(!target){
      let [x,z]=patrol[p.patrol]
      if(distance(p,{x,z})<1.2){
        p.patrol=(p.patrol+1+Math.floor(Math.random()*(patrol.length-1)))%patrol.length
        ;[x,z]=patrol[p.patrol]
      }
      target={x,z}
    }
    const capture=this.zone && (distance(p,this.zone)>this.zone.r*.76 || !visible)
    const goal=capture?this.zone:visible||target
    const via=waypoint(p,goal,this.map)
    const d=distance(p,via)||1, fx=(via.x-p.x)/d,fz=(via.z-p.z)/d
    const advance=via!==goal||capture?Math.min(1,d*.4):!visible?1:sight>(p.weapon===2?6:14)?1:sight<4?-.6:0
    const flank=visible?Math.sin(this.tick*.094+p.id)*.7:0
    p.mx=advance*fx+flank*fz;p.mz=advance*fz-flank*fx
    if(visible){
      if(visible.id!==p.focus){
        p.focus=visible.id
        p.lock=this.tick+ticks(.25+.29*Math.random())
      }
      const err=(.023+Math.min(.045,.45/Math.max(1,sight)))*(p.weapon===3?.8:1)
      p.dir=wrap(bearing(visible.x-p.x,visible.z-p.z)+(Math.random()-.5)*2*err)
      p.held=this.tick>=p.lock
    }else{
      p.focus=0;p.dir=bearing(fx,fz)
      let breach=null,nearest=Math.min(8,d)
      for(let i=0;i<plan.length;i++){
        const b=plan[i]
        if(b[5]==='solid'||this.broken.includes(i))continue
        const reach=entry(p.x,p.z,fx,fz,b,R+.04)
        if(reach>nearest)continue
        nearest=reach;breach=b
      }
      if(breach){
        // Shoot the part across the planned lane. A breach immediately
        // restores this waypoint on the next AI decision.
        const x=clamp(p.x+fx*nearest,breach[0]-breach[2]*.44,breach[0]+breach[2]*.44)
        const z=clamp(p.z+fz*nearest,breach[1]-breach[3]*.44,breach[1]+breach[3]*.44)
        p.dir=bearing(x-p.x,z-p.z)
        p.held=true
        if(nearest<2)p.mx=p.mz=0
      }
      if(p.rounds[0] < guns[p.weapon].mag*.28&&!p.held)p.load=true
    }
  }
  fire(p,dir,pitch,hits){
    const {x,z,weapon}=p,g=equipped(weapon,p.mod),plan=covers(this.map)
    const vx=dx(dir),vz=dz(dir),slope=Math.tan(pitch)
    p.fireAt=this.tick+ticks(g.delay)
    const clip=+(weapon===4)
    if(!--p.rounds[clip])p.reloadEnd=this.tick+ticks(g.reload)
    let reach=Math.min(g.range*Math.cos(pitch),
      vx?(Math.sign(vx)*SIZE-x)/vx:Infinity,vz?(Math.sign(vz)*SIZE-z)/vz:Infinity,
      slope<0?-EYE/slope:Infinity)
    let target=null,head=false
    for(const q of this.riders.values()){
      if(p===q||q.hp<=0||this.tick<q.shieldEnd||p.team&&q.team===p.team)continue
      // A first press may have been aimed at the last displayed pose.
      // Use at most 100 ms of server history. Never credit a historical
      // hit after the target reaches cover or starts a new life.
      const samples=p.tap&&!p.bot?q.samples:0
      for(let n=0;n<=samples;n++){
        const rx=(n?q.history[2*n-2]:q.x)-x,rz=(n?q.history[2*n-1]:q.z)-z
        const along=vx*rx+vz*rz
        if(along<=0||along>reach)continue
        const y=EYE+slope*along
        const high=y>=1.6,margin=weapon===2?.035*along:0
        if(y<0||y>1.95||Math.abs(vz*rx-vx*rz)>(high?.26:.43)+margin)continue
        if(n&&plan.some((b,i)=>!this.broken.includes(i)&&entry(x,z,q.x-x,q.z-z,b)<=1))break
        target=q;head=high;reach=along
        break
      }
    }
    const barriers=[],impacts=[]
    for(let i=0;i<plan.length;i++){
      if(this.broken.includes(i))continue
      const t=entry(x,z,vx,vz,plan[i])
      if(t<=reach&&EYE+slope*t<=plan[i][4])barriers.push({t,i})
    }
    let power=g.damage
    for(const {t,i} of barriers.sort((a,b)=>a.t-b.t)){
      const m=plan[i][5]
      this.integrity[i]-=power
      const broke=this.integrity[i]<=0
      if(broke)this.broken.push(i)
      impacts.push({x:round(x+t*vx),z:round(z+t*vz),y:round(EYE+slope*t),i,broke})
      if(weapon===3&&m!=='solid'&&power>35){
        power*=m==='glass'?.81:.59
        continue
      }
      reach=t;target=null;head=false
      break
    }
    if(weapon===2)power*=clamp(1-(reach-6)*.064,.22,1)
    const damage=target?Math.round(power*(head?1.65:1)):0
    const shot={type:'shot',id:p.id,weapon,x:round(x),z:round(z),x2:round(x+vx*reach),z2:round(z+vz*reach),
      y2:round(EYE+slope*reach),hit:target?.id||0,damage,head,impacts}
    this.events.push(shot)
    if(target)hits.push({target,p,damage,head})
  }
  update(p){
    if(!p.hp){
      if(this.tick>=p.respawnTick)this.spawn(p)
      return
    }
    if(p.bot&&this.tick>=p.nextThink)this.bot(p)
    if(this.tick-p.lastInput>10){p.mx=p.mz=0;p.held=false}
    const x=p.x,z=p.z
    if(this.tick>p.shieldEnd){
      p.history.copyWithin(2,0,4)
      p.history[0]=x;p.history[1]=z
      p.samples=Math.min(3,p.samples+1)
    }
    moveGround(p,p.mx,p.mz,1/HZ,this.map,this.broken)
    p.speed=distance({x,z},p)*HZ
    if(this.tick-p.lastHit>ticks(4)&&this.tick%3===0)p.hp=Math.min(100,p.hp+2)
    if(p.reloadEnd&&this.tick>=p.reloadEnd){
      p.rounds[+(p.weapon===4)]=equipped(p.weapon,p.mod).mag
      p.reloadEnd=0
    }
    if(p.swap&&p.swapAt<=this.tick){
      p.weapon=p.weapon===4?p.primary:4
      p.reloadEnd=0
      p.swapAt=this.tick+ticks(.25)
      p.fireAt=Math.max(p.fireAt,this.tick+ticks(.18))
      p.tap=null
    }
    const g=equipped(p.weapon,p.mod),ammo=p.rounds[+(p.weapon===4)]
    if(!p.reloadEnd&&(!ammo||p.load&&ammo<g.mag))p.reloadEnd=this.tick+ticks(g.reload)
    p.swap=p.load=false
    if(p.tap&&p.tap.until<this.tick)p.tap=null
  }
  step(){
    this.tick++
    if(this.phase!=='live'){
      if(this.tick<this.until)return
      if(this.phase==='end'){this.reset();return}
      this.phase='live'
      this.until=this.tick+ticks(180)
      for(const p of this.riders.values())p.shieldEnd=this.tick+ticks(1.5)
      return
    }
    for(const p of this.riders.values())this.update(p)
    // Resolve all shots before applying damage, allowing simultaneous trades.
    const hits=[],firing=[]
    for(const p of this.riders.values()){
      if(!p.hp||p.reloadEnd||this.tick<p.fireAt||!(p.held||p.tap))continue
      p.shieldEnd=0
      firing.push(p)
    }
    for(const p of firing){
      const aim=p.tap||p
      this.fire(p,aim.dir,aim.pitch,hits)
      p.tap=null
    }
    for(const {target:q,p,damage,head} of hits){
      if(!q.hp)continue
      q.hp=Math.max(0,q.hp-damage)
      q.lastHit=this.tick
      if(q.hp)continue
      q.respawnTick=this.tick+ticks(3)
      q.deaths++;q.speed=0;q.reloadEnd=0
      p.kos++
      if(!this.zone&&p.team)this.scores[p.team-1]++
      this.events.push({type:'ko',id:p.id,victim:q.id,head,weapon:p.weapon})
    }
    if(this.zone)this.capture()
    const high=this.mode==='solo'?Math.max(0,...[...this.riders.values()].map(p=>p.kos)):Math.max(...this.scores)
    if(this.tick>=this.until||high>=this.target)this.finish()
  }
  capture(){
    const z=this.zone, elapsed=ticks(180)-(this.until-this.tick)
    const here=[]
    let teams=0
    for(const p of this.riders.values()){
      if(!p.hp||this.tick<p.shieldEnd||distance(p,z)>z.r)continue
      teams|=p.team;here.push(p)
    }
    z.contested=teams===3;z.team=z.contested?0:teams
    if(z.team){
      for(const p of here)p.holdTicks++
      const side=z.team-1
      if(++this.control[side]%HZ===0)this.scores[side]++
    }
    z.left=seconds(ticks(30)-elapsed%ticks(30))
    if(elapsed%ticks(30)===0&&this.until>this.tick){
      const [x,y]=hills[(elapsed/ticks(30))%hills.length]
      Object.assign(z,{x,z:y,team:0,contested:false})
    }
  }
  finish(){
    this.phase='end'
    this.until=this.tick+ticks(9)
    if(this.mode==='solo'){
      const [a,b]=[...this.riders.values()].sort((a,b)=>b.kos-a.kos||a.deaths-b.deaths)
      this.winner=a&&(!b||a.kos!==b.kos||a.deaths!==b.deaths)?a.id:0
    }else this.winner=this.scores[0]===this.scores[1]?0:this.scores[0]>this.scores[1]?1:2
  }
  packet(id){
    const players=[]
    for(const p of this.riders.values()){
      const {id,name,bot,team,color,hp,weapon,primary,kos,deaths,ack}=p
      players.push({id,name,bot,team,color,hp,weapon,primary,mod:p.mod,kos,deaths,ack,
        x:round(p.x),z:round(p.z),dir:round(p.dir)%4,pitch:round(p.pitch),speed:round(p.speed),
        ammo:p.rounds[+(weapon===4)],dead:!hp,respawn:seconds(p.respawnTick-this.tick),
        shield:seconds(p.shieldEnd-this.tick),reload:seconds(p.reloadEnd-this.tick),
        held:seconds(p.holdTicks),cooldown:seconds(p.fireAt-this.tick)})
    }
    const events=this.events
    this.events=[]
    return {tick:this.tick,map:this.map,mode:this.mode,remaining:seconds(this.until-this.tick),
      phase:this.phase,scores:[...this.scores],target:this.target,players,zone:this.zone?{...this.zone}:null,
      broken:[...this.broken],events,winner:this.winner,...(id?{id}:{})}
  }
}
