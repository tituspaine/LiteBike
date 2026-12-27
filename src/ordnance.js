// Both practice and live rooms use world-space projectile motion. Clients
// supply a throw request and a view direction, never an impact or a fuse.
import {dx,dz} from './heading.js'
import {terrain,terrainRay,hasTerrain,heightAt,SLAB} from './terrain.js'

const hz=30, radius=.095, border=32-radius
const kinds={6:'mine',7:'smoke',8:'frag'}
const fuse={mine:35,smoke:1.25,frag:2.1}
const round=n=>Math.round(n*1000)/1000
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
const eye=p=>p.eye??((p.y||0)+(p.slide?.78:1.55))

// Endpoint clamping handles a player inside the smoke as well as views
// through it. Bullets can still travel through the cloud without aim help.
export function obscured(clouds,from,to){
  if(!clouds?.length)return false
  const y=eye(from),vx=to.x-from.x,vz=to.z-from.z,vy=eye(to)-y
  const sq=vx*vx+vz*vz+vy*vy
  for(const c of clouds){
    if(c.r<.08)continue
    const x=c.x-from.x,z=c.z-from.z,h=c.y-y
    const u=clamp((x*vx+z*vz+h*vy)/(sq||1),0,1)
    if((x-vx*u)**2+(z-vz*u)**2+(h-vy*u)**2<c.r*c.r)return true
  }
  return false
}
function event(w,d,type,hits=[]){
  const {owner:id,id:device,kind,team}=d
  w.events.push({type,id,device,team,kind,x:round(d.x),y:round(d.y),z:round(d.z),
    damage:hits.reduce((sum,h)=>sum+h.damage,0),hits})
}
function contact(x,y,z,plan,broken,extra){
  if(y<=radius||Math.abs(x)>border||Math.abs(z)>border)return -1
  for(let i=0;i<plan.length;i++){
    const b=plan[i]
    if(y<b[4]+radius&&Math.abs(x-b[0])<b[2]/2+radius&&Math.abs(z-b[1])<b[3]/2+radius&&!broken.includes(i))return i
  }
  if(extra){
    for(const b of extra.decks){
      if(y>b.y-SLAB-radius&&y<b.y+radius&&Math.abs(x-b.x)<b.w/2+radius&&Math.abs(z-b.z)<b.d/2+radius)return -1
    }
    for(const b of extra.ramps){
      if(Math.abs(x-b.x)>b.w/2+radius||Math.abs(z-b.z)>b.d/2+radius)continue
      if(y<radius+heightAt(b,x,z))return -1
    }
  }
  return null
}
function move(w,d,plan,extra){
  // Sweep in increments smaller than the thinnest glass panel. Damping
  // only at contact keeps a lob consistent with the on-screen reticle.
  const n=Math.max(1,Math.ceil(Math.max(Math.abs(d.vx),Math.abs(d.vz),Math.abs(d.vy))/(hz*.13)))
  const dt=1/(hz*n)
  for(let j=0;j<n;j++){
    d.vy-=16*dt
    for(const axis of ['x','z','y']){
      const vel='v'+axis,v=d[vel]
      if(!v)continue
      const before=d[axis]
      d[axis]+=v*dt
      const face=contact(d.x,d.y,d.z,plan,w.broken,extra)
      if(face===null)continue
      d[axis]=before
      if(d.kind==='mine'){
        // Find the face within this small step so the backing plate
        // touches the wall even when arriving at a shallow angle.
        let low=0,high=1
        for(let i=0;i<6;i++){
          const t=(low+high)*.5
          d[axis]=before+t*v*dt
          if(contact(d.x,d.y,d.z,plan,w.broken,extra)===null)low=t
          else high=t
        }
        d[axis]=before+low*v*dt
        d.stuck=true;d.face=face;d.arm=w.tick+Math.ceil(.65*hz)
        d.nx=d.ny=d.nz=d.vx=d.vy=d.vz=0
        d['n'+axis]=-Math.sign(v)
        event(w,d,'stick')
        return
      }
      d[vel]=-v*.36
      if(axis==='y'&&v<0){
        d.vx*=.61;d.vz*=.61
        if(d.vy<.6)d.vy=0
        if(Math.abs(d.vx)+Math.abs(d.vz)<.13)d.vx=d.vz=0
      }
    }
  }
}
export class Ordnance {
  constructor(plan,entry){
    this.plan=plan;this.entry=entry
    this.devices=[];this.clouds=[];this.next=1
  }
  spawn(w,p){
    p.smoke=1
    p.frag=p.mine=w.mode==='snipers'?0:1
    p.throwAt=0;p.resupply={}
  }
  leave(p){
    this.devices=this.devices.filter(d=>d.owner!==p.id)
    this.clouds=this.clouds.filter(c=>c.owner!==p.id)
  }
  launch(w,p,action){
    const kind=kinds[action]
    if(!p[kind]||!p.hp||p.bike||p.transferAt||w.tick<p.throwAt)return
    p[kind]=0;p.throwAt=w.tick+21;p.shieldEnd=0
    p.fireAt=Math.max(p.fireAt,w.tick+10)
    p.held=false;p.tap=null
    if(w.mode==='range')p.resupply[kind]=w.tick+5*hz
    // Limit practice resupplies and repeated lives to one of each type.
    this.devices=this.devices.filter(d=>d.owner!==p.id||d.kind!==kind)
    const speed=kind==='mine'?(p.pitch<-.55?6:15):14
    const flat=speed*Math.cos(p.pitch)
    const d={id:this.next++,kind,team:p.team,owner:p.id,x:p.x,y:eye(p)-.1,z:p.z,
      vx:dx(p.dir)*flat,vz:dz(p.dir)*flat,vy:Math.sin(p.pitch)*speed+(kind==='mine'?1:3.8),
      stuck:false,arm:Infinity,nx:0,ny:1,nz:0,end:w.tick+Math.ceil(hz*fuse[kind])}
    this.devices.push(d)
    event(w,d,'throw')
  }
  // Restrict a bullet to its first mine, then let the normal surface
  // penetration pass decide whether the bullet actually reached it.
  trace(p,vx,vz,slope,y,reach){
    let found=null
    for(const d of this.devices){
      if(d.kind!=='mine'||!d.stuck||d.owner===p.id||p.team&&d.team===p.team)continue
      const x=d.x-p.x,z=d.z-p.z,t=x*vx+z*vz
      if(t<=0||t>=reach||(x*vz-z*vx)**2+(d.y-y-slope*t)**2>.24**2)continue
      reach=t;found={d,t}
    }
    return found
  }
  disarm(w,d,shooter){
    this.devices.splice(this.devices.indexOf(d),1)
    event(w,d,'disarm')
    w.events.at(-1).by=shooter.id
  }
  clear(w,d,x,y,z,ignore=-1){
    const vx=x-d.x,vz=z-d.z,vy=y-d.y
    for(let i=0;i<this.plan.length;i++){
      if(i===ignore||w.broken.includes(i))continue
      if(this.entry(d.x,d.z,vx,vz,this.plan[i],0,d.y,vy)<=1)return false
    }
    if(hasTerrain(w.mode)&&terrainRay(w.map,d.x,d.z,d.y,vx,vz,vy)<=1)return false
    return true
  }
  targets(w,d,range){
    const targets=[]
    for(const q of w.riders.values()){
      if(!q.hp||q.id===d.owner||d.team&&q.team===d.team||q.shieldEnd>w.tick)continue
      const y=q.y+(q.slide?.49:.91)
      const distance=Math.hypot(q.x-d.x,y-d.y,q.z-d.z)
      if(distance<range&&this.clear(w,d,q.x,y,q.z))targets.push({q,distance})
    }
    return targets
  }
  scan(w,p){
    if(p.bike||p.skill==='novice'||!this.devices.length)return null
    const h=eye(p),x=dx(p.dir),z=dz(p.dir)
    for(const d of this.devices){
      if(d.kind!=='mine'||!d.stuck||d.owner===p.id||p.team&&p.team===d.team)continue
      const rx=d.x-p.x,rz=d.z-p.z,range=Math.hypot(rx,rz)
      if(range<.5||range>9||rx*x+rz*z<.67*range)continue
      if(obscured(this.clouds,p,{x:d.x,z:d.z,eye:d.y})||!this.clear(w,d,p.x,h,p.z))continue
      return d
    }
    return null
  }
  explode(w,d,p,hits){
    const victims=[]
    if(d.kind==='smoke'){
      this.clouds=this.clouds.filter(c=>c.owner!==d.owner)
      this.clouds.push({id:d.id,owner:d.owner,x:d.x,z:d.z,y:d.y+1.1,r:.15,born:w.tick})
    }else{
      const range=d.kind==='mine'?4.8:6
      for(const {q,distance} of this.targets(w,d,range)){
        const damage=Math.max(1,Math.round(130*clamp((range-distance)/(range-1.65),0,1)))
        hits.push({p,target:q,damage,head:false,kind:d.kind,device:d.id})
        victims.push({id:q.id,damage})
      }
      // An intact pane shields this blast and shatters for the next one.
      for(let i=0;i<this.plan.length;i++){
        const [cx,cz,width,depth,height,mat]=this.plan[i]
        if(mat==='solid'||w.broken.includes(i))continue
        const x=clamp(d.x,cx-width/2,cx+width/2),z=clamp(d.z,cz-depth/2,cz+depth/2),y=Math.min(d.y,height)
        if(Math.hypot(x-d.x,y-d.y,z-d.z)>(mat==='glass'?3.8:2.2)||!this.clear(w,d,x,y,z,i))continue
        w.shatter(p,i,d)
      }
      w.noise(p,d.x,d.z,28)
    }
    event(w,d,'explode',victims)
  }
  step(w,hits){
    if(w.mode==='range')for(const p of w.riders.values()){
      for(const kind in p.resupply)if(w.tick>=p.resupply[kind]){
        p[kind]=1;delete p.resupply[kind]
      }
    }
    for(let i=this.clouds.length-1;i>=0;i--){
      const c=this.clouds[i],t=(w.tick-c.born)/hz
      if(t>=8)this.clouds.splice(i,1)
      else c.r=4.2*Math.min(1,(t+.02)/.6,(8-t)/.85)
    }
    if(!this.devices.length)return
    const extra=hasTerrain(w.mode)?terrain(w.map):null
    for(let i=this.devices.length-1;i>=0;i--){
      const d=this.devices[i],p=w.riders.get(d.owner)
      if(!p||d.kind==='mine'&&w.tick>=d.end){this.devices.splice(i,1);continue}
      if(d.stuck&&w.broken.includes(d.face)){
        d.stuck=false;d.arm=Infinity
      }
      if(!d.stuck)move(w,d,this.plan,extra)
      if(d.kind==='mine'){
        if(w.tick<d.arm||!this.targets(w,d,3).length)continue
      }else if(w.tick<d.end)continue
      this.devices.splice(i,1)
      this.explode(w,d,p,hits)
    }
  }
  packet(tick){
    return {
      devices:this.devices.map(d=>({
        id:d.id,kind:d.kind,owner:d.owner,team:d.team,stuck:d.stuck,armed:tick>=d.arm,
        x:round(d.x),y:round(d.y),z:round(d.z),vx:round(d.vx),vy:round(d.vy),vz:round(d.vz),
        nx:d.nx,ny:d.ny,nz:d.nz,left:round((d.end-tick)/hz)
      })),
      clouds:this.clouds.map(c=>({id:c.id,x:round(c.x),y:round(c.y),z:round(c.z),r:round(c.r),left:round(8-(tick-c.born)/hz)}))
    }
  }
}
