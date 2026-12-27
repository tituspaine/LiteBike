// The same 30 Hz ground rules run in a match and in local practice.
// Movement inputs are world axes. Only the simulation traces shots, awards
// points and changes the integrity of a pane or bulkhead.
import {dx,dz,bearing,wrap} from './heading.js'

import {RelayRules} from './relay-rules.js'
import {balanceSkills,bandHint,waitForLane} from './sparring.js'
import {Ordnance,obscured} from './ordnance.js'
import {hasTerrain,terrain,terrainRay,SLAB,heightAt} from './terrain.js'
import {respawnKit} from './field-kit.js'

const goals={outpost:75,strike:35,solo:20,snipers:25,relay:3,range:9999}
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
const free=(x,z,plan,broken,shatter)=>{
  if(Math.abs(x)>SIZE-R||Math.abs(z)>SIZE-R)return false
  let pane=-1
  for(let i=0;i<plan.length;i++){
    const b=plan[i]
    if(Math.abs(x-b[0])>=b[2]/2+R||Math.abs(z-b[1])>=b[3]/2+R||broken.includes(i))continue
    if(!shatter||b[5]!=='glass')return false
    pane=i
  }
  if(pane!==-1)shatter(pane)
  return true
}
export function moveGround(p,mx,mz,dt,map,broken=[],speed=SPEED,shatter){
  const span=speed*Math.min(.35,Math.max(0,dt))/Math.max(1,Math.hypot(mx,mz))
  if(!span||!mx&&!mz)return
  const steps=Math.ceil(span/.28),sx=mx*span/steps,sz=mz*span/steps,plan=covers(map)
  for(let k=0;k<steps;k++){
    if(free(p.x+sx,p.z,plan,broken,shatter))p.x+=sx
    if(free(p.x,p.z+sz,plan,broken,shatter))p.z+=sz
  }
}

export const eyeHeight=p=>(p.y||0)+(p.slide?.78:EYE)
const previewBreak=()=>{}
const BODY=1.85,STEP=.39
const overlaps=(b,x,z)=>Math.abs(x-b.x)<b.w/2+R&&Math.abs(z-b.z)<b.d/2+R
// Sweep the entire footprint. Adjacent ramps and roofs share a small step
// tolerance so their seam cannot catch a sprinting player. A high edge can
// be dropped from, but never climbed from the side in a single step.
function floorAt(x,z,y,plan,broken,extra,shatter){
  if(Math.abs(x)>SIZE-R||Math.abs(z)>SIZE-R)return -1
  let floor=0,pane=-1
  for(let i=0;i<plan.length;i++){
    const b=plan[i]
    if(Math.abs(x-b[0])>=b[2]/2+R||Math.abs(z-b[1])>=b[3]/2+R||broken.includes(i))continue
    if(b[4]<=y+STEP){if(b[5]==='solid')floor=Math.max(floor,b[4])}
    else if(shatter&&b[5]==='glass')pane=i
    else return -1
  }
  for(const b of extra.ramps){
    if(!overlaps(b,x,z))continue
    const top=heightAt(b,x,z)
    if(top>y+STEP)return -1
    floor=Math.max(floor,top)
  }
  for(const b of extra.decks){
    if(!overlaps(b,x,z))continue
    if(b.y<=y+STEP)floor=Math.max(floor,b.y)
    else if(y+BODY>b.y-SLAB+.001)return -1
  }
  if(pane>=0)shatter(pane)
  return floor
}
export const grounded=p=>Math.abs((p.y||0)-(p.floor||0))<.015&&Math.abs(p.vy||0)<.1
function walk(p,mx,mz,speed,dt,map,broken,shatter){
  const plan=covers(map),extra=terrain(map)
  const span=speed*Math.min(.35,Math.max(0,dt))/Math.max(1,Math.hypot(mx,mz))
  const steps=Math.max(1,Math.ceil(span/.26)),sx=mx*span/steps,sz=mz*span/steps
  const contact=(x,z)=>{
    const level=floorAt(x,z,p.y,plan,broken,extra,shatter)
    if(level<0)return
    if(level>p.y||grounded(p)&&p.y-level<=STEP){p.y=level;p.vy=0}
    p.x=x;p.z=z;p.floor=level
  }
  if(!sx&&!sz)contact(p.x,p.z)
  else for(let i=0;i<steps;i++){
    if(sx)contact(p.x+sx,p.z)
    if(sz)contact(p.x,p.z+sz)
  }
  if(!grounded(p)){
    let limit=Infinity
    for(const b of extra.decks)if(p.y<b.y-SLAB&&overlaps(b,p.x,p.z))limit=Math.min(limit,b.y-SLAB-BODY)
    p.y=Math.max(p.floor,Math.min(limit,p.y+(p.vy-12*dt)*dt))
    p.vy=p.y===p.floor||p.y===limit?0:p.vy-24*dt
  }
}
// The caller supplies only move axes and intent. Speed, stance and the
// collision sweep are derived here for both prediction and authority.
export function moveFoot(p,mx,mz,sprint,dt,map,broken=[],shatter=previewBreak,elevated=true){
  const len=Math.hypot(mx,mz)
  p.floor??=0;p.y??=0;p.vy??=0
  p.jumpIn=Math.max(0,(p.jumpIn||0)-dt)
  p.slideIn=Math.max(0,(p.slideIn||0)-dt)
  if(grounded(p)&&!p.slide){
    if(p.jump&&!p.jumpIn){
      p.vy=7.8;p.jumpIn=.8
    }else if(p.slidePressed&&!p.slideIn&&len>=.35){
      p.slide=.6;p.slideIn=2.4
      p.slideX=mx/len;p.slideZ=mz/len
    }
  }
  p.jump=p.slidePressed=false
  if(!elevated&&(p.vy||p.y)){
    p.y=Math.max(0,p.y+(p.vy-12*dt)*dt)
    p.vy=p.y?p.vy-24*dt:0
  }
  p.sprint=!!(sprint&&!p.slide&&len>.7)
  if(p.slide){
    // Preserve momentum on release. A little steering is available but
    // a reversed stick cannot instantly reverse a committed slide.
    const x=p.slideX+mx*dt*1.6,z=p.slideZ+mz*dt*1.6,n=Math.hypot(x,z)||1
    p.slideX=x/n;p.slideZ=z/n
    const speed=SPEED+5.3*p.slide/.6
    if(elevated)walk(p,p.slideX,p.slideZ,speed,dt,map,broken,null)
    else moveGround(p,p.slideX,p.slideZ,dt,map,broken,speed)
    p.slide=Math.max(0,p.slide-dt)
    if(p.slide<.0001)p.slide=0
  }else if(elevated)walk(p,mx,mz,p.sprint?9.6:SPEED,dt,map,broken,p.sprint?shatter:null)
  else moveGround(p,mx,mz,dt,map,broken,p.sprint?9.6:SPEED,p.sprint?shatter:null)
}

// Ray and axis-aligned footprint intersection, measured along the floor.
// A positive margin allows a walking radius for path planning.
function entry(x,z,vx,vz,b,margin=0,eye=0,slope=0){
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
  if(eye+slope*lo>b[4]){
    if(slope>=0)return Infinity
    lo=(b[4]-eye)/slope
  }
  return lo<=hi?lo:Infinity
}

export function sightBlocked(map,broken,a,b,elevated=true,glass=false){
  const plan=covers(map),eye=a.eye??eyeHeight(a),vx=b.x-a.x,vz=b.z-a.z,slope=(b.eye??eyeHeight(b))-eye
  if(elevated&&terrainRay(map,a.x,a.z,eye,vx,vz,slope)<=1)return true
  for(let i=0;i<plan.length;i++){
    const wall=plan[i]
    if((glass||wall[5]!=='glass')&&!broken.includes(i)&&entry(a.x,a.z,vx,vz,wall,0,eye,slope)<=1)return true
  }
  return false
}

const pads=[[-27,0],[27,0],[-26,-17],[26,17],[-26,17],[26,-17],[-21,-29],[21,29],[-21,29],[21,-29]]
const patrol=[[0,0],[-4,-23],[4,23],[-26,0],[26,0]]
const hills=[[0,0],[0,-19],[0,19]]
const callsigns=['Rook','Flint','Nova','Six','Knox','Vega']
const navCache=new Map()
// Ground patrols navigate around the solid ramp flanks. The low entrance
// is approached head-on by the patrol assigned to the high route.
const navMaps=plans.map((plan,map)=>[...plan,...terrain(map).ramps.map(b=>[b.x,b.z,b.w,b.d,b.y,'solid'])])
function pathClear(a,b,plan){
  const vx=b.x-a.x,vz=b.z-a.z
  // A wall slide leaves the bot just outside R. A larger search radius
  // would put its origin inside the wall and reject every escape path.
  for(const wall of plan)if(wall[5]==='solid' && entry(a.x,a.z,vx,vz,wall,R-.001)<=1)return false
  return true
}
// Static visibility graph around solid corners. A pane across a planned route
// is deliberately traversable in the graph. The bot has to shoot it first.
function graph(plan){
  if(navCache.has(plan))return navCache.get(plan)
  const points=[]
  for(const [x,z,w,d,,m] of plan){
    if(m!=='solid')continue
    for(const dx of [-1,1])for(const dz of [-1,1]){
      const p={x:clamp(x+dx*(w/2+.75),-31.55,31.55),z:clamp(z+dz*(d/2+.75),-31.55,31.55),links:[]}
      if(free(p.x,p.z,plan,[]))points.push(p)
    }
  }
  points.forEach((a,i)=>points.forEach((b,j)=>{
    if(i!==j && pathClear(a,b,plan))a.links.push([j,distance(a,b)])
  }))
  navCache.set(plan,points)
  return points
}
function waypoint(p,goal,map,elevated){
  const plan=elevated?navMaps[map]:covers(map)
  if(elevated&&p.floor>.1)return goal
  if(pathClear(p,goal,plan))return goal
  const points=graph(plan)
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
function roofRoute(map,p){
  const a=Math.sign(p.x)||1,b=Math.sign(p.z)||(p.id%2?1:-1)
  const nodes=map===0?[[31.22*a,9*b],[17*a,9*b],[17*a,0]]:
    map===1?[[30.85*a,8*b],[17*a,8*b],[4*a,8*b]]:
    [[3.5*a,31.47*b],[3.5*a,25*b],[9*a,25*b],[9*a,11*b],[4*a,11*b]]
  return nodes.map(([x,z])=>({x,z}))
}
function highPatrol(w,p){
  const route=p.ascent
  if(!route)return
  if(w.tick>p.climbUntil||p.stuck>22){p.ascent=null;return}
  while(route.length&&distance(p,route[0])<.53){
    route.shift()
    p.climbing=true
  }
  if(!route.length){
    p.ascent=null
    p.watchUntil=w.tick+ticks(5)
    return
  }
  return route[0]
}
const controls=/^I([1-9]\d{0,5}),(-?\d{1,3}),(-?\d{1,3}),(\d{1,4}),([012]),([01])(?:,([01])(?:,(-?\d{1,3})(?:,([0-8]|1\d|2[0-3]))?)?)?$/
export class Ground {
  constructor(mode,opts={}){
    this.mode=isGround(mode)?mode:'outpost'
    this.elevated=hasTerrain(this.mode)
    this.botRank=opts.botRank
    this.target=goals[this.mode]
    this.capacity=[2,4,6].includes(opts.capacity)?opts.capacity:6
    this.fixed=[0,1,2].includes(opts.map)?opts.map:null
    if(this.mode==='range'){this.fixed=0;this.capacity=2}
    this.ground=true
    this.hz=HZ
    this.tick=0
    this.riders=new Map()
    this.nextId=1
    this.reset(opts.pregame!==false)
  }
  reset(ready=true){
    balanceSkills(this)
    this.map=this.fixed??(this.map==null?Math.floor(Math.random()*3):(this.map+1+Math.floor(Math.random()*2))%3)
    this.phase=ready?'ready':'live'
    this.until=this.tick+ticks(ready?3:180)
    this.events=[]
    this.scores=[0,0]
    this.winner=0
    this.broken=[]
    this.noises=[]
    this.ordnance=new Ordnance(covers(this.map),entry)
    this.relay=this.mode==='relay'?new RelayRules():null
    this.integrity=covers(this.map).map(b=>b[5]==='glass'?34:b[5]==='panel'?92:Infinity)
    this.zone=this.mode==='outpost'?{x:0,z:0,r:4.2,team:0,contested:false,left:30}:null
    this.control=[0,0]
    for(const p of this.riders.values())p.hp=0
    for(const p of this.riders.values()){
      p.kos=p.deaths=p.holdTicks=p.deliveries=p.intercepts=p.assists=0
      this.spawn(p)
    }
  }
  spawn(p){
    let best=-Infinity,pad
    for(let i=0;i<pads.length;i++){
      const [x,z]=pads[i]
      if(p.team && (p.team===1)!==(x<0))continue
      let score=-i*.3+Math.random()
      if(p.deaths&&this.relay?.exposedLane(this,p.team,x,z))score-=8
      for(const q of this.riders.values()){
        if(p===q||q.hp<=0)continue
        const d=Math.hypot(x-q.x,z-q.z)
        if(d<4)score-=100
        if(!p.team||p.team!==q.team){
          score-=Math.max(0,23-d)
          // On redeploy prefer a sheltered pad to a firing lane. Only
          // consider enemy sight near this spawn, never change damage.
          if(p.deaths&&d<35&&!sightBlocked(this.map,this.broken,q,{x,z},this.elevated))score-=6
        }
      }
      if(score>best){best=score;pad={x,z}}
    }
    const {x,z}=pad
    Object.assign(p,{x,z,hp:100,dir:bearing(-x,-z),pitch:0,speed:0,mx:0,mz:0,weapon:p.primary,
      y:0,vy:0,floor:0,jump:false,jumpIn:0,slidePressed:false,slide:0,slideIn:0,sprint:false,sprintUntil:0,
      rounds:[equipped(p.primary,p.mod).mag,guns[4].mag],reloadEnd:0,fireAt:0,respawnTick:0,shieldEnd:this.tick+ticks(1.5),
      history:new Float64Array(6),samples:0,lastInput:-Infinity,held:false,tap:null,swap:false,load:false,swapAt:0,lastHit:this.tick,
      nextThink:0,focus:0,lock:0,patrol:p.id%3,sighting:null,stuck:0,avoid:0,rest:0})
    this.ordnance.spawn(this,p)
    if(p.bot&&this.elevated){
      p.climbing=false
      p.watchUntil=0
      p.climbUntil=this.tick+ticks(21)
      p.ascent=p.id%3===0||p.weapon===3&&p.id%2?roofRoute(this.map,p):null
    }
    p.spotted=0
    if(this.relay)this.relay.spawn(this,p)
    if(this.mode==='range'){
      Object.assign(p,{x:-11.5,z:p.bot?-11:0,dir:p.bot?2:0,shieldEnd:0})
      if(p.bot)p.name='Training drone'
    }
  }
  seat(bot,side,color,name,weapon,mod,model,kit){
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
    let primary=[0,1,2,3].includes(+weapon)?+weapon:0
    if(this.mode==='snipers')primary=3
    else if(bot)primary=this.relay?Math.floor(Math.random()*4):color%4
    const alias=bot?callsigns[color]:name||'Pilot-'+String(id).padStart(3,'0')
    const p={id,name:alias,bot,team,color,primary,mod:this.mode!=='snipers'&&(+mod===1||+mod===2)?+mod:0,kos:0,deaths:0,holdTicks:0,ack:0}
    Object.assign(p,{deliveries:0,assists:0,intercepts:0,
      model:bot?color%5:[0,1,2,3,4].includes(+model)?+model:0,kit:bot?color%4:[0,1,2,3].includes(+kit)?+kit:0})
    this.spawn(p)
    this.riders.set(id,p)
    return p
  }
  populate(){
    while(this.riders.size<this.capacity)this.seat(true,0,0)
    balanceSkills(this)
  }
  addHuman(name,color,model,kit,side,weapon,mod,band=0){
    if(this.riders.size===this.capacity){
      const bots=[...this.riders.values()].filter(q=>q.bot&&!q.reserved)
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
    const p=this.seat(false,side,color,name,weapon,mod,model,kit)
    if(p){p.botBand=bandHint(band);balanceSkills(this)}
    return p
  }
  leave(p){
    this.ordnance.leave(p)
    if(this.relay)this.relay.release(this,p)
    this.riders.delete(p.id)
  }
  command(p,str){
    if(typeof str!=='string'||str.length>52||this.riders.get(p.id)!==p)return false
    const m=controls.exec(str)
    if(!m)return false
    const [,seq,x,z,yaw,fire,load,swap,pitch,action]=m.map(v=>Number(v??0))
    const rideAction=action===1||action===2||action===22||action===23
    if((rideAction&&!this.relay)||Math.abs(x)>100||Math.abs(z)>100||yaw>=4000||Math.abs(pitch)>900)return false
    if(p.ack&&((seq-p.ack+999999)%999999>499999||seq===p.ack))return true
    p.ack=seq
    if(this.phase!=='live')return true
    if(action>=10&&action<=21){
      if(!p.hp)respawnKit(p,this.mode,action)
      return true
    }
    if(!p.hp)return true
    if(rideAction)this.relay.action(this,p,action)
    if(p.transferAt)return true
    if(!p.bike){
      if(action===3)p.jump=true
      if(action===5)p.slidePressed=true
      if(action===4)p.sprintUntil=this.tick+8
      else if(!action)p.sprintUntil=0
    }
    p.mx=x/100;p.mz=z/100;p.aim=yaw/1000;p.pitch=pitch/1000
    if(!p.bike)p.dir=p.aim
    p.lastInput=this.tick
    if(action>=6&&action<=8){
      this.ordnance.launch(this,p,action)
      return true
    }
    if(fire===2||fire===1&&!p.held)p.tap={dir:p.aim,pitch:p.pitch,until:this.tick+6}
    p.held=fire===1
    if(load)p.load=true
    if(swap&&this.mode!=='snipers')p.swap=true
    return true
  }
  bot(p){
    if(this.mode==='range'){
      p.lastInput=this.tick;p.nextThink=this.tick+1
      p.mx=clamp((-11.5+2.5*Math.sin(this.tick*.05)-p.x)*HZ/SPEED,-.7,.7)
      p.mz=0
      return
    }
    const plan=covers(this.map)
    const novice=p.skill==='novice',regular=p.skill==='regular'
    let target=null,visible=null,dist=Infinity,sight=Infinity
    for(const q of this.riders.values()){
      if(q===p||q.hp<=0||p.team&&q.team===p.team)continue
      const d=distance(p,q)
      if(d>=dist || this.tick<q.shieldEnd)continue
      if(waitForLane(this,p,q))continue
      if(obscured(this.ordnance.clouds,p,q))continue
      if(sightBlocked(this.map,this.broken,p,q,this.elevated))continue
      target=q;dist=d
      if(d>guns[p.weapon].range)continue
      sight=d;visible=q
    }
    p.lastInput=this.tick
    // Relay bike navigation needs frequent steering decisions even when
    // the pilot is slow to react to threats. Its attack timing is separate.
    p.nextThink=this.tick+(this.relay?4:novice?8:regular?6:4)+Math.floor(Math.random()*3)
    p.held=false;p.mx=p.mz=0
    // No wall vision. A bot can investigate its last sighting, then
    // patrols the next open lane instead of following a hidden enemy.
    if(target)p.sighting={x:target.x,z:target.z,at:this.tick,expires:this.tick+ticks(2)}
    if(!target){
      // A heard cue gives an approximate location, never a fire solution.
      for(let i=this.noises.length-1;i>=0;i--){
        const sound=this.noises[i]
        if(sound.id===p.id||p.team&&sound.team===p.team||distance(sound,p)>sound.radius)continue
        if(!p.sighting||sound.at>p.sighting.at)p.sighting={x:sound.x+Math.random()*4-2,z:sound.z+Math.random()*4-2,at:sound.at,expires:sound.at+ticks(1.6)}
        break
      }
    }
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
    const ascent=this.elevated?highPatrol(this,p):null
    const goal=this.relay?this.relay.botGoal(this,p):ascent||(capture?this.zone:visible||target)
    const via=ascent&&p.climbing?goal:waypoint(p,goal,this.map,this.elevated)
    const d=distance(p,via)||1, fx=(via.x-p.x)/d,fz=(via.z-p.z)/d
    const advance=via!==goal||capture?Math.min(1,d*.4):!visible?1:sight>(p.weapon===2?6:14)?1:sight<4?-.6:0
    const flank=visible?Math.sin(this.tick*.094+p.id)*(novice?.13:regular?.4:.7):0
    p.mx=advance*fx+flank*fz;p.mz=advance*fz-flank*fx
    if(ascent){
      const pace=Math.min(1,d*.65)
      p.mx=fx*pace;p.mz=fz*pace
      if(!visible&&d>5)p.sprintUntil=this.tick+7
    }else if(p.watchUntil>this.tick&&p.floor>2){
      p.mx=p.mz=0
    }
    if(this.relay){
      if(!p.bike){
        p.mx=fx;p.mz=fz
      }else this.relay.steer(this,p,via)
    }else if(p.stuck>13){
      p.patrol=(p.patrol+1)%patrol.length
      p.stuck=0;p.avoid=3;p.sighting=null
    }else if(p.avoid){
      p.mx=fx*.45+fz*.86;p.mz=fz*.45-fx*.86
      p.avoid--
    }
    if(visible){
      const yaw=bearing(visible.x-p.x,visible.z-p.z)
      const facing=p.bike?p.aim:p.dir,delta=wrap(yaw-facing+2)-2
      if(visible.id!==p.focus){
        p.focus=visible.id
        p.engagedAt=this.tick
        // Hearing someone behind you is different from having a bead on
        // them. Turn first, then acquire the target before opening fire.
        const turn=Math.abs(delta)*(novice?.32:regular?.21:.08)
        p.lock=this.tick+ticks((novice?1.04:regular?.64:.25)+turn+.29*Math.random())
      }
      const base=this.relay?(novice?.23:regular?.15:.105):(novice?.13:regular?.068:.023)
      const err=(base+Math.min(.045,.45/Math.max(1,sight)))*(p.weapon===3?.8:1)
      const maxTurn=(p.bike?.6:1)*(novice?.68:regular?.86:2)
      p.aim=wrap(facing+clamp(delta+(Math.random()-.5)*2*err,-maxTurn,maxTurn))
      p.held=this.tick>=p.lock&&this.tick>=p.rest&&Math.abs(delta)<=maxTurn&&
        (!novice&&!regular||Math.random()<(novice?.53:.79))
      // Allow one short volley, then lower the gun to recover. Never
      // change the weapon, projectile or cooldown used by the transfer seat.
      if(p.held&&novice&&p.weapon<2)p.rest=p.nextThink+1
    }else{
      p.focus=0;p.aim=bearing(fx,fz)
      let breach=null,nearest=Math.min(8,d)
      for(let i=0;i<plan.length;i++){
        const b=plan[i]
        if(b[5]==='solid'||this.broken.includes(i))continue
        const reach=entry(p.x,p.z,fx,fz,b,R+.04,eyeHeight(p))
        if(reach>nearest)continue
        nearest=reach;breach=b
      }
      if(breach){
        // Shoot the part across the planned lane. A breach immediately
        // restores this waypoint on the next AI decision.
        const x=clamp(p.x+fx*nearest,breach[0]-breach[2]*.44,breach[0]+breach[2]*.44)
        const z=clamp(p.z+fz*nearest,breach[1]-breach[3]*.44,breach[1]+breach[3]*.44)
        p.aim=bearing(x-p.x,z-p.z)
        p.held=true
        if(nearest<2&&!p.bike)p.mx=p.mz=0
      }
      if(p.rounds[0] < guns[p.weapon].mag*.28&&!p.held)p.load=true
    }
    p.pitch=visible?clamp(Math.atan2(visible.y+(visible.slide&&!novice?.58:1.55)-eyeHeight(p),sight),-.9,.9):0
    if(!visible&&!p.held){
      const mine=this.ordnance.scan(this,p)
      if(mine){
        p.mx=p.mz=0
        p.aim=bearing(mine.x-p.x,mine.z-p.z)
        p.pitch=clamp(Math.atan2(mine.y-eyeHeight(p),distance(mine,p)),-.9,.9)
        if(p.spotted!==mine.id){
          p.spotted=mine.id
          p.reactAt=this.tick+(regular?15:9)
        }
        p.held=this.tick>=p.reactAt
      }else p.spotted=0
    }
    if(!p.bike)p.dir=p.aim
  }
  noise(p,x,z,radius){
    this.noises.push({x,z,id:p.id,team:p.team,at:this.tick,radius})
    if(this.noises.length>16)this.noises.shift()
  }
  shatter(p,i,from=p){
    this.integrity[i]=0
    this.broken.push(i)
    const place=covers(this.map)[i],[cx,cz,width,depth]=place
    const x=round(clamp(from.x,cx-width*.5,cx+width*.5)),z=round(clamp(from.z,cz-depth*.5,cz+depth*.5))
    this.noise(p,x,z,21)
    this.events.push({type:'breach',id:p.id,x,z,i})
    if(this.relay)this.relay.opened.push({id:p.id,team:p.team,place,at:this.tick})
  }
  fire(p,dir,pitch,hits){
    const {x,z,weapon}=p,g=equipped(weapon,p.mod),plan=covers(this.map)
    const vx=dx(dir),vz=dz(dir),slope=Math.tan(pitch),eye=eyeHeight(p)
    p.fireAt=this.tick+ticks(g.delay)
    const clip=+(weapon===4)
    if(!--p.rounds[clip])p.reloadEnd=this.tick+ticks(g.reload)
    let reach=Math.min(g.range*Math.cos(pitch),
      vx?(Math.sign(vx)*SIZE-x)/vx:Infinity,vz?(Math.sign(vz)*SIZE-z)/vz:Infinity,
      slope<0?-eye/slope:Infinity)
    if(this.elevated)reach=Math.min(reach,terrainRay(this.map,x,z,eye,vx,vz,slope))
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
        const y=eye+slope*along-q.y
        const high=y>=(q.slide?.77:1.6),margin=weapon===2?.035*along:0
        if(y<0||y>(q.slide?1.08:1.95)||Math.abs(vz*rx-vx*rz)>(high?.26:.43)+margin)continue
        if(n&&sightBlocked(this.map,this.broken,p,q,this.elevated,true))break
        target=q;head=high;reach=along
        break
      }
    }
    const mine=this.ordnance.trace(p,vx,vz,slope,eye,reach)
    if(mine){reach=mine.t;target=null;head=false}
    const barriers=[],impacts=[]
    for(let i=0;i<plan.length;i++){
      if(this.broken.includes(i))continue
      const t=entry(x,z,vx,vz,plan[i],0,eye,slope)
      if(t<=reach)barriers.push({t,i})
    }
    let power=g.damage
    for(const {t,i} of barriers.sort((a,b)=>a.t-b.t)){
      const m=plan[i][5]
      this.integrity[i]-=power
      const broke=this.integrity[i]<=0
      if(broke){this.broken.push(i);this.noise(p,x+t*vx,z+t*vz,21)}
      impacts.push({x:round(x+t*vx),z:round(z+t*vz),y:round(eye+slope*t),i,broke})
      if(weapon===3&&m!=='solid'&&power>35){
        power*=m==='glass'?.81:.59
        continue
      }
      reach=t;target=null;head=false
      break
    }
    if(mine&&reach===mine.t)this.ordnance.disarm(this,mine.d,p)
    if(weapon===2)power*=clamp(1-(reach-6)*.064,.22,1)
    const damage=target?Math.round(power*(head?1.65:1)):0
    const shot={type:'shot',id:p.id,weapon,x:round(x),y:round(eye),z:round(z),x2:round(x+vx*reach),z2:round(z+vz*reach),
      y2:round(eye+slope*reach),hit:target?.id||0,damage,head,impacts}
    if(this.relay)this.relay.shot(this,p,vx,vz,reach,impacts,plan)
    this.events.push(shot)
    if(target)hits.push({target,p,damage,head})
  }
  update(p){
    if(!p.hp){
      if(this.tick>=p.respawnTick)this.spawn(p)
      return
    }
    if(p.bot&&!p.transferAt&&this.tick>=p.nextThink)this.bot(p)
    if(this.tick-p.lastInput>10){p.mx=p.mz=0;p.held=false}
    const x=p.x,z=p.z
    if(this.tick>p.shieldEnd){
      p.history.copyWithin(2,0,4)
      p.history[0]=x;p.history[1]=z
      p.samples=Math.min(3,p.samples+1)
    }
    p.oldX=x;p.oldZ=z
    if(p.bike||p.transferAt)this.relay.travel(this,p,moveGround)
    else moveFoot(p,p.mx,p.mz,p.sprintUntil>=this.tick,1/HZ,this.map,this.broken,i=>this.shatter(p,i),this.elevated)
    p.speed=p.shiftTick===this.tick?0:distance({x,z},p)*HZ
    p.stuck=p.bot&&p.speed<.3&&(Math.abs(p.mx)+Math.abs(p.mz)>.45||p.bike)?p.stuck+1:0
    if(p.speed>3&&(this.tick+p.id)%12===0)this.noise(p,p.x,p.z,p.bike?14:8)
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
      if(this.mode!=='range')for(const p of this.riders.values())p.shieldEnd=this.tick+ticks(1.5)
      return
    }
    while(this.noises.length&&this.tick-this.noises[0].at>16)this.noises.shift()
    for(const p of this.riders.values())this.update(p)
    // Resolve all shots before applying damage, allowing simultaneous trades.
    const hits=[],firing=[]
    if(this.relay)this.relay.trails(this,hits)
    for(const p of this.riders.values()){
      if(!p.hp||p.transferAt||p.reloadEnd||this.tick<p.fireAt||!(p.held||p.tap))continue
      if(p.bot&&p.focus&&this.ordnance.clouds.length){
        const target=this.riders.get(p.focus)
        if(target&&obscured(this.ordnance.clouds,p,target)){p.held=false;continue}
      }
      p.shieldEnd=0
      firing.push(p)
    }
    for(const p of firing){
      const aim=p.tap||p
      this.fire(p,p.bike&&!p.tap?p.aim:aim.dir,aim.pitch,hits)
      p.tap=null
    }
    this.ordnance.step(this,hits)
    for(const {target:q,p,damage,head,trail,kind,device} of hits){
      if(!q.hp)continue
      q.hp=Math.max(0,q.hp-damage)
      q.lastHit=this.tick
      if(q.hp)continue
      q.respawnTick=this.tick+ticks(this.mode==='range'?1:10)
      if(this.relay)this.relay.release(this,q,p)
      q.deaths++
      Object.assign(q,{speed:0,mx:0,mz:0,vy:0,held:false,tap:null,load:false,swap:false,
        sprint:false,slide:0,jump:false,slidePressed:false,reloadEnd:0,fireAt:0})
      p.kos++
      if(!this.zone&&!this.relay&&p.team)this.scores[p.team-1]++
      this.events.push({type:'ko',id:p.id,victim:q.id,head,weapon:p.weapon,...(trail?{trail:true}:{}),...(kind?{kind,device}:{})})
    }
    if(this.zone)this.capture()
    if(this.relay)this.relay.step(this)
    const high=this.mode==='solo'?Math.max(0,...[...this.riders.values()].map(p=>p.kos)):Math.max(...this.scores)
    if(this.tick>=this.until||high>=this.target)this.finish()
  }
  capture(){
    const z=this.zone, elapsed=ticks(180)-(this.until-this.tick)
    const here=[]
    let teams=0
    for(const p of this.riders.values()){
      if(!p.hp||p.floor>1.5||this.tick<p.shieldEnd||distance(p,z)>z.r)continue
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
      players.push({id,name,bot,team,color,hp,weapon,primary,mod:p.mod,kos,deaths,ack,...(p.skill?{skill:p.skill}:{}),
        x:round(p.x),z:round(p.z),dir:round(p.dir)%4,pitch:round(p.pitch),speed:round(p.speed),
        eye:round(eyeHeight(p)),y:round(p.y),vy:round(p.vy),floor:round(p.floor),jumpIn:round(p.jumpIn),
        sprint:p.sprint,slide:round(p.slide),slideIn:round(p.slideIn),
        ...(p.slide?{slideX:round(p.slideX),slideZ:round(p.slideZ)}:{}),
        ammo:p.rounds[+(weapon===4)],dead:!hp,respawn:seconds(p.respawnTick-this.tick),
        mine:p.mine,smoke:p.smoke,frag:p.frag,throwIn:seconds(p.throwAt-this.tick),
        shield:seconds(p.shieldEnd-this.tick),reload:seconds(p.reloadEnd-this.tick),
        held:seconds(p.holdTicks),cooldown:seconds(p.fireAt-this.tick),
        ...(this.relay?{...this.relay.player(this,p),model:p.model,kit:p.kit}:{})})
    }
    const events=this.events
    this.events=[]
    return {tick:this.tick,map:this.map,mode:this.mode,remaining:seconds(this.until-this.tick),
      phase:this.phase,scores:[...this.scores],target:this.target,players,zone:this.zone?{...this.zone}:null,
      ...this.ordnance.packet(this.tick),
      ...(this.relay?{relay:this.relay.packet(this)}:{}),broken:[...this.broken],events,winner:this.winner,...(id?{id}:{})}
  }
}
