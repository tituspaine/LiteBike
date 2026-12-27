import {moveGround,moveFoot,eyeHeight,grounded} from './ground.js'
import {hasTerrain} from './terrain.js'
import {rideMotion} from './relay-rules.js'
import {wrap} from './heading.js'

// A short interpolation window hides the distance between packets. The
// camera and the local stick respond every paint, even on a slow network.
export class GroundView {
  constructor(){
    this.rows=new Map()
    this.events=[]
    this.state={}
    this.stick={x:0,z:0,dir:0,pitch:0,sprint:false}
    this.snapshot=0
  }
  action(code){
    const p=this.rows.get(this.id)
    if(!p||p.dead||p.bike||p.transfer||this.state.phase!=='live'||!grounded(p)||p.slide)return
    if(code===3&&!p.jumpIn)p.jump=true
    else if(code===5&&!p.slideIn&&Math.hypot(this.stick.x,this.stick.z)>=.35)p.slidePressed=true
    else return
    // Retain local input through a packet that was already in flight.
    // Corrections resume as soon as the server echoes the new stance.
    this.pending=code
    this.expiry=(this.last??this.snapshot)+240
  }
  apply(packet,t){
    if(packet.id){
      this.id=packet.id;this.room=packet.room
      this.rows.clear();this.events.length=0
    }
    const next=new Map()
    for(const p of packet.players){
      const old=this.rows.get(p.id)
      const reset=!old||old.bike!==p.bike||old.dead!==p.dead||this.state.phase!==packet.phase||this.state.map!==packet.map||Math.hypot(old.x-p.x,old.z-p.z)>4
      const row={...p,alias:p.name,tx:p.x,tz:p.z,td:p.dir,y:p.y||0,ty:p.y||0,vy:p.vy||0}
      if(!reset&&!p.dead){
        row.x=old.x;row.z=old.z;row.dir=old.dir;row.y=old.y||0
        if(this.id===p.id&&!p.bike){
          if(t>=this.expiry||p.transfer||this.pending===3&&p.jumpIn||this.pending===5&&p.slideIn)this.pending=0
          row.vy=old.vy||0;row.floor=old.floor||0
          if(this.pending)for(const key of ['slide','slideIn','slideX','slideZ','jump','jumpIn','slidePressed'])row[key]=old[key]
        }
      }else if(this.id===p.id){
        this.pending=0
        Object.assign(this.stick,{dir:p.dir,pitch:0,x:0,z:0,sprint:false})
        this.epoch=(this.epoch||0)+1
      }
      next.set(row.id,row)
      if(this.id===p.id)this.pose=p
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
        if(!p.bike)p.dir=a.dir
        else p.aim=a.dir
        if(s.phase==='live'&&!p.transfer){
          const v={x:p.tx,z:p.tz,dir:p.td}
          const lag=Math.min(.18,Math.max(0,(t-this.snapshot+(status==='live'?ping*.85:0))/1000))
          if(p.bike){
            rideMotion(p,a.x,a.z,p.boost>0,dt,moveGround,s.map,s.broken)
            rideMotion(v,a.x,a.z,p.boost>0,lag,moveGround,s.map,s.broken)
          }else{
            const elevated=hasTerrain(s.mode)
            moveFoot(p,a.x,a.z,a.sprint,dt,s.map,s.broken,undefined,elevated)
            const pose=this.pose
            v.y=pose.y;v.vy=pose.vy;v.slide=pose.slide;v.floor=pose.floor
            v.slideX=pose.slideX;v.slideZ=pose.slideZ
            moveFoot(v,a.x,a.z,a.sprint,lag,s.map,s.broken,undefined,elevated)
            if(!this.pending){
              const match=1-Math.exp(-dt*17)
              if(grounded(v)&&Math.abs(v.y-p.y)<.3&&Math.abs(p.vy)<1){
                p.y=p.floor=p.y+(v.y-p.y)*match;p.vy=0
              }else{
                p.y+=(v.y-p.y)*match;p.vy+=(v.vy-p.vy)*match
                if(grounded(v)&&Math.abs(p.y-v.y)<.012){p.y=p.floor=v.y;p.vy=0}
              }
            }else if(this.pending===5){
              v.x=p.x;v.z=p.z
            }
          }
          const snap=Math.hypot(p.x-v.x,p.z-v.z)>1.7?1:1-Math.exp(-dt*13)
          p.x+=(v.x-p.x)*snap;p.z+=(v.z-p.z)*snap
          if(p.bike)p.dir=wrap(p.dir+(wrap(v.dir-p.dir+2)-2)*snap)
        }else if(p.transfer){
          p.x=p.tx;p.z=p.tz;p.dir=p.td;p.y=p.vy=0
        }
      }else{
        p.x+=(p.tx-p.x)*other;p.z+=(p.tz-p.z)*other
        p.y+=((p.ty||0)-p.y)*other
        p.dir=wrap(p.dir+(wrap(p.td-p.dir+2)-2)*other)
      }
      p.eye=eyeHeight(p)
    }
    const events=this.events;this.events=[]
    return {...s,players,me,room:this.room,events,pitch:a.pitch,zoom:a.zoom,
      moving:me?.slide?1:Math.min(1,Math.hypot(a.x,a.z)),humans:players.filter(p=>!p.bot).length,
      online:status==='live',status,ping}
  }
}
