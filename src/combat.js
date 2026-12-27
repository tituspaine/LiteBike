// No client-supplied aim, victims, impact coordinates or cooldowns.
import {dx as dirX,dz as dirZ,coord,bridge,bearing} from './heading.js'

export const BLOCK_TIME=5, BLOCK_RECHARGE=10
const base=[
  {name:'Pulse',range:52,cooldown:.16,width:1,spread:[0]},
  {name:'Lance',range:90,cooldown:.52,width:.48,spread:[0]},
  {name:'Scatter',range:34,cooldown:.34,width:.55,spread:[0,-.2,.2]}
]
export const choice=n=>+n===1?1:+n===2?2:0
const kits=base.map(g=>[1,.8,1.2].map(scale=>({...g,range:Math.round(g.range*scale),cooldown:Math.round(g.cooldown*scale*100)/100})))
export function gun(weapon,tuning=0) {return kits[choice(weapon)][choice(tuning)]}

export class Combat {
  constructor(){
    this.blocks=[]
    this.cells=new Map()
    this.shots=[]
    this.sweeps=new Set()
  }
  expire(tick,owner=0) {
    for(let i=this.blocks.length-1;i>=0;i--) {
      const b=this.blocks[i]
      if (b.id!==owner && b.end>tick) continue
      for(const key of b.keys) this.cells.delete(key)
      this.blocks.splice(i,1)
    }
  }
  deploy(w,p) {
    const dx=dirX(p.dir),dz=dirZ(p.dir)
    const cx=p.x-9*dx, cz=p.z-9*dz
    const free=(x,z)=>{
      if (Math.abs(x)>=w.size || Math.abs(z)>=w.size) return false
      const key=w.index(x,z)
      if (w.blocked?.[key] || this.cells.has(key) || w.owners[key] && w.owners[key]!==p.id) return false
      for(const q of w.running) if ((q.x-x)**2+(q.z-z)**2<25) return false
      return true
    }
    // Never create cover inside a rider, across an obstacle or on top of
    // another rider's trail. Clip each wing independently to fit the lane.
    for(let i=1;i<=9;i++) {
      const x=p.x-i*dx,z=p.z-i*dz
      if (Math.abs(x)>=w.size || Math.abs(z)>=w.size || w.blocked?.[w.index(x,z)]) return
    }
    if (!free(cx,cz)) return
    let lo=0,hi=0
    while(lo>-6 && free(cx+(lo-1)*dz,cz-(lo-1)*dx)) lo--
    while(hi<6 && free(cx+(hi+1)*dz,cz-(hi+1)*dx)) hi++
    if (hi-lo<2) return
    const keys=[]
    for(let i=lo;i<=hi;i++) {
      const x=cx+i*dz,z=cz-i*dx
      const mid=i===lo ? -1 : bridge(w,x-dz,z+dx,x,z)
      if (mid>=0) {
        if (w.blocked[mid] || this.cells.has(mid) || w.owners[mid] && w.owners[mid]!==p.id) return
        keys.push(mid)
      }
      keys.push(w.index(x,z))
    }
    for (const k of keys) this.cells.set(k,p.id)
    const line={id:p.id,color:p.color,x:coord(cx+lo*dz),z:coord(cz-lo*dx),x2:coord(cx+hi*dz),z2:coord(cz-hi*dx)}
    this.blocks.push({id:p.id,line,keys,start:w.tick,end:w.tick+BLOCK_TIME*w.hz})
    p.blockReady=w.tick+BLOCK_RECHARGE*w.hz
    w.changes.events.push({type:'block',...line})
  }
  assist(w,p,range) {
    // Legacy forward fire gets a narrow two-degree assist. An explicit
    // bearing is always fired exactly as specified, even behind the bike.
    const dx=dirX(p.dir),dz=dirZ(p.dir)
    let nearest=range,aim=p.dir
    for (const q of w.running) {
      if (p===q || q.ghost || w.teammate(p,q.id)) continue
      const x=q.x-p.x,z=q.z-p.z,forward=x*dx+z*dz
      if (forward<=0 || forward>nearest || x*x+z*z>range*range || Math.abs(x*dz-z*dx)>forward*.034) continue
      nearest=forward
      aim=bearing(x,z)
    }
    return aim
  }
  fire(w,p,hits) {
    const g=gun(p.weapon,p.tuning)
    const aim=p.aim??this.assist(w,p,g.range),dx=dirX(aim),dz=dirZ(aim)
    p.fireReady=w.tick+Math.round(w.hz*g.cooldown)
    const rays=[]
    const muzzle=w.index(p.x,p.z)
    for (const slope of g.spread) {
      const scale=1/Math.hypot(1,slope)
      const vx=(dx+slope*dz)*scale,vz=(dz-slope*dx)*scale
      const rear=vx*dirX(p.dir)+vz*dirZ(p.dir)<-1e-8
      let reach=g.range,target=null
      // Project the target onto the continuous firing ray before tracing
      // the intervening walls. A small lateral hitbox models bike width.
      for (const q of w.running) {
        if (p===q || q.ghost) continue
        const rx=q.x-p.x,rz=q.z-p.z,distance=rx*vx+rz*vz
        if (distance<=0 || distance>reach+1e-8 || Math.abs(rx*vz-rz*vx)>g.width+1e-8) continue
        target=q
        reach=distance
      }
      let x=p.x,z=p.z,hit=0
      trace:for (let i=1;i<=Math.ceil(reach);i++) {
        const fromX=x,fromZ=z,d=Math.min(i,reach)
        x=p.x+vx*d;z=p.z+vz*d
        const mid=bridge(w,fromX,fromZ,x,z)
        if (Math.abs(x)>=w.size || Math.abs(z)>=w.size) {target=null;break}
        for(let j=mid<0?1:0;j<2;j++) {
          const k=j?w.index(x,z):mid
          if (w.blocked[k] || this.cells.has(k)) {target=null;break trace}
          const owner=w.owners[k]
          // A rearward shot leaves through the shooter's own exhaust.
          // Other walls, solid cover and blocks still absorb the shot.
          if (!owner || (rear || k===muzzle) && owner===p.id) continue
          if (owner===target?.id && reach-d<=.85) continue
          if (w.teammate(p,owner)) this.sweeps.add(w.riders.get(owner))
          target=null
          break trace
        }
      }
      if (target) {
        if (w.teammate(p,target.id)) this.sweeps.add(target)
        else {
          hit=target.id
          const prev=hits.get(target)
          if (!prev || reach<prev.range || reach===prev.range && p.id<prev.id)
            hits.set(target,{id:p.id,range:reach})
        }
      }
      rays.push([coord(p.x),coord(p.z),coord(x),coord(z),hit])
    }
    const shot={type:'shot',id:p.id,weapon:p.weapon,color:p.color,rays}
    w.changes.events.push(shot)
    this.shots.push({tick:w.tick,shot})
    if (this.shots.length>160) this.shots.shift()
  }
  resolve(w) {
    if (w.result || w.pregame) return
    let hits
    for(const p of w.running)
      if (p.use===4 && !p.ghost && w.tick>=p.blockReady) this.deploy(w,p)
    for(const p of w.running)
      if ((p.use===3 || p.aim!=null) && !p.ghost && w.tick>=p.fireReady) this.fire(w,p,hits??=new Map())
    for(const q of this.sweeps) w.sweep(q,w.tick)
    this.sweeps.clear()
    if (hits) for (const [p,hit] of hits) {
      p.crash=true
      p.nx=p.x;p.nz=p.z
      p.killer=hit.id;p.hitAt=0;p.cause='shot'
    }
  }
  snapshot() { return this.blocks.map(b=>({...b.line,end:b.end})) }
  replay(start,hz) {
    return {
      shots:this.shots.filter(a=>a.tick>=start).map(a=>({...a.shot,t:(a.tick-start)/hz})),
      blocks:this.blocks.map(b=>({...b.line,t:(b.start-start)/hz,end:(b.end-start)/hz}))
    }
  }
}
