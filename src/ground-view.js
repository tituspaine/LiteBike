import {moveGround} from './ground.js'
import {wrap} from './heading.js'

// A short interpolation window hides the distance between packets. The
// camera and the local stick respond every paint, even on a slow network.
export class GroundView {
  constructor(){
    this.rows=new Map()
    this.events=[]
    this.state={}
    this.stick={x:0,z:0,dir:0,pitch:0}
    this.snapshot=0
  }
  apply(packet,t){
    if(packet.id){
      this.id=packet.id;this.room=packet.room
      this.rows.clear();this.events.length=0
    }
    const next=new Map()
    for(const p of packet.players){
      const old=this.rows.get(p.id)
      const reset=!old||old.dead!==p.dead||this.state.phase!==packet.phase||this.state.map!==packet.map||Math.hypot(old.x-p.x,old.z-p.z)>4
      const row={...p,alias:p.name,tx:p.x,tz:p.z,td:p.dir}
      if(!reset&&!p.dead){
        row.x=old.x;row.z=old.z;row.dir=old.dir
      }else if(this.id===p.id){
        Object.assign(this.stick,{dir:p.dir,pitch:0,x:0,z:0})
        this.epoch=(this.epoch||0)+1
      }
      next.set(row.id,row)
    }
    this.rows=next
    this.snapshot=t
    this.state=packet
    this.events.push(...packet.events)
    if(this.events.length>100)this.events.splice(0,this.events.length-100)
  }
  frame(t,status,ping){
    const dt=Math.max(0,Math.min(.08,(t-(this.last??t))*.001))
    this.last=t
    const me=this.rows.get(this.id),s=this.state,a=this.stick
    const players=[...this.rows.values()]
    const other=1-Math.exp(-dt*24)
    for(const p of players){
      if(p.dead)continue
      if(p===me){
        p.dir=a.dir
        if(s.phase==='live'){
          moveGround(p,a.x,a.z,dt,s.map,s.broken)
          const v={x:p.tx,z:p.tz}
          const lag=Math.min(.18,Math.max(0,(t-this.snapshot+(status==='live'?ping*.85:0))/1000))
          moveGround(v,a.x,a.z,lag,s.map,s.broken)
          const snap=Math.hypot(p.x-v.x,p.z-v.z)>1.7?1:1-Math.exp(-dt*13)
          p.x+=(v.x-p.x)*snap;p.z+=(v.z-p.z)*snap
        }
      }else{
        p.x+=(p.tx-p.x)*other;p.z+=(p.tz-p.z)*other
        p.dir=wrap(p.dir+(wrap(p.td-p.dir+2)-2)*other)
      }
    }
    const events=this.events;this.events=[]
    return {...s,players,me,room:this.room,events,pitch:a.pitch,zoom:a.zoom,
      moving:Math.min(1,Math.hypot(a.x,a.z)),humans:players.filter(p=>!p.bot).length,
      online:status==='live',status,ping}
  }
}
