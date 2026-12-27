// No client-supplied aim, victims, impact coordinates or cooldowns.
import {DX,DZ} from './sim.js'

export const BLOCK_TIME=5, BLOCK_RECHARGE=10
const base=[
  {name:'Pulse',range:52,cooldown:2.4,width:1,spread:[0]},
  {name:'Lance',range:90,cooldown:4.6,width:0,spread:[0]},
  {name:'Scatter',range:34,cooldown:3.4,width:0,spread:[0,-.2,.2]}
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
    const dx=DX[p.dir],dz=DZ[p.dir]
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
      const k=w.index(cx+i*dz,cz-i*dx)
      keys.push(k)
      this.cells.set(k,p.id)
    }
    const line={id:p.id,color:p.color,x:cx+lo*dz,z:cz-lo*dx,x2:cx+hi*dz,z2:cz-hi*dx}
    this.blocks.push({id:p.id,line,keys,start:w.tick,end:w.tick+BLOCK_TIME*w.hz})
    p.blockReady=w.tick+BLOCK_RECHARGE*w.hz
    w.changes.events.push({type:'block',...line})
  }
  fire(w,p,hits) {
    const g=gun(p.weapon,p.tuning),dx=DX[p.dir],dz=DZ[p.dir]
    p.fireReady=w.tick+Math.round(w.hz*g.cooldown)
    const rays=[]
    for (const slope of g.spread) {
      let x=p.x,z=p.z,hit=0
      const end=Math.floor(g.range/Math.hypot(1,slope))
      for(let i=1;i<=end;i++) {
        const shift=Math.round(i*slope)
        x=p.x+dx*i+dz*shift
        z=p.z+dz*i-dx*shift
        const k=w.index(x,z)
        if (Math.abs(x)>=w.size || Math.abs(z)>=w.size || w.blocked?.[k] || this.cells.has(k)) break
        let target=null
        for (const q of w.running) {
          if (p===q || q.ghost) continue
          const lateral=Math.abs(q.x-x)+Math.abs(q.z-z)
          if (lateral>g.width || (q.x-x)*dx+(q.z-z)*dz) continue
          if (lateral && (target || w.owners[k] && w.owners[k]!==q.id)) continue
          target=q
          if (!lateral) break
        }
        if (target) {
          if (w.teammate(p,target.id)) this.sweeps.add(target)
          else {
            hit=target.id
            // Resolve simultaneous fire independently of iteration order.
            const prev=hits.get(target)
            if (!prev || i<prev.range || i===prev.range && p.id<prev.id) hits.set(target,{id:p.id,range:i})
          }
          break
        }
        if (w.owners[k]) {
          if (w.teammate(p,w.owners[k])) this.sweeps.add(w.riders.get(w.owners[k]))
          break
        }
      }
      rays.push([p.x,p.z,x,z,hit])
    }
    const shot={type:'shot',id:p.id,weapon:p.weapon,color:p.color,rays}
    w.changes.events.push(shot)
    this.shots.push({tick:w.tick,shot})
    if (this.shots.length>20) this.shots.shift()
  }
  resolve(w) {
    if (w.result || w.pregame) return
    let hits
    for(const p of w.running)
      if (p.use===4 && !p.ghost && w.tick>=p.blockReady) this.deploy(w,p)
    for(const p of w.running)
      if (p.use===3 && !p.ghost && w.tick>=p.fireReady) this.fire(w,p,hits??=new Map())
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
