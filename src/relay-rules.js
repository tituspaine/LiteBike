// The only persistent geometry in Relay is the route each bike actually
// travelled. Server and client use the same speed and turn response.
import {bearing,wrap,dx,dz} from './heading.js'
const HZ=30, SHIFT=15, MAX_SEGMENTS=240
export const RELAY_BOOST=48,RELAY_RECHARGE=174
const docks=[],stations=[]
for(const team of [1,2]){
  const side=team===1?-1:1
  for(const z of [-10,10])docks.push({x:26*side,z,r:4,team})
  stations.push({x:29*side,z:0,r:2.7,team})
}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const round=n=>Math.round(n*100)/100
const seconds=n=>Math.max(0,Math.round(n*1000/HZ)/1000)
const inDock=p=>docks.find(d=>dist(p,d)<=d.r)
const nearest=(p,team)=>docks[(team-1)*2+(p.z>=0?1:0)]
const emptyCore=()=>({x:0,z:0,id:0,team:0,charged:false})
const canSwap=p=>!!(p.hp&&!p.transferAt&&!p.y&&!p.slide&&(p.bike?inDock(p):p.park&&dist(p,p.park)<=2.6))
const protect=(w,p,n)=>{p.shieldEnd=Math.max(p.shieldEnd,w.tick+n);p.samples=0}
export function rideMotion(p,steer,brake,boost,dt,move,map,broken){
  const rate=boost?2.2:2.8,pace=brake>.4?2.4:boost?16.8:10.8
  p.dir=wrap(p.dir+Math.min(1,Math.max(-1,steer))*rate*dt)
  move(p,dx(p.dir),dz(p.dir),dt,map,broken,pace)
}

// Return distance along a ray to the first ribbon. Friendly shots have
// no radius assistance. Sweeps use a little width at the tyre contact.
function across(path,x,z,vx,vz,length,pad=0,skip=0){
  let best=Infinity
  for(let i=2;i<path.length-skip;i+=2){
    const ax=path[i-2]-x,az=path[i-1]-z,ex=path[i]-x-ax,ez=path[i+1]-z-az
    const den=vx*ez-vz*ex
    if(Math.abs(den)<.00001){
      if(Math.abs(vx*az-vz*ax)>pad+.00001)continue
      const a=ax*vx+az*vz,b=a+ex*vx+ez*vz
      if(Math.max(a,b)>=-pad&&Math.min(a,b)<=length+pad)best=Math.min(best,Math.max(0,Math.min(a,b)))
      continue
    }
    const k=(ax*ez-az*ex)/den
    if(k < -pad||k>length+pad||k>=best)continue
    const u=(ax*vz-az*vx)/den
    const outside=Math.max(-u,0,u-1)
    if(outside*outside*(ex*ex+ez*ez)<=pad*pad)best=k
  }
  return best
}
function addPoint(p){
  const a=p.path,x=round(p.x),z=round(p.z),i=a.length
  if(i<2){a.push(x,z);return}
  const rx=x-a[i-2],rz=z-a[i-1]
  if(rx*rx+rz*rz<.015)return
  if(i>=4){
    const vx=a[i-2]-a[i-4],vz=a[i-1]-a[i-3]
    if(rx*vx+rz*vz>0&&Math.abs(rx*vz-rz*vx)<.035*Math.hypot(vx+rx,vz+rz)){
      a[i-2]=x;a[i-1]=z
      return
    }
  }
  a.push(x,z)
  // Bound worst-case packet sizes without truncating the oldest trail.
  // Collapse the least significant bend in an exceptionally long path.
  if(a.length>(MAX_SEGMENTS+1)*2){
    let at=2,loss=Infinity
    for(let j=2;j<a.length-2;j+=2){
      const area=Math.abs((a[j]-a[j-2])*(a[j+3]-a[j+1])-(a[j+1]-a[j-1])*(a[j+2]-a[j]))
      if(area<loss){loss=area;at=j}
    }
    a.splice(at,2)
  }
}

export class RelayRules {
  constructor(){
    this.core=emptyCore()
    this.ot=false
    this.returnAt=0
    this.opened=[]
  }
  event(w,p,kind){
    w.events.push({type:'relay',kind,id:p.id,team:p.team})
  }
  spawn(w,p){
    Object.assign(p,{bike:true,park:null,path:[],aim:p.dir,transferAt:0,fadeAt:0,
      boostAt:0,boostUntil:0,holdActive:false,breach:0,role:'carrier',startRide:0})
    addPoint(p)
  }
  exposedLane(w,team,x,z){
    const yaw=bearing(-x,-z)
    for(const q of w.riders.values()){
      if(q.team===team||!q.hp||q.path.length<4)continue
      if(across(q.path,x,z,dx(yaw),dz(yaw),24,.12)<Infinity)return true
    }
    return false
  }
  goal(w,p){
    const c=this.core,owner=w.riders.get(c.id)
    const goal=(q,label)=>({x:q.x,z:q.z,label})
    if(!p.hp)return goal(c,'Take core')
    if(c.id===p.id){
      if(!c.charged){
        if(!p.bike)return goal(stations[2-p.team],'Charge core')
        const dock=nearest(p,3-p.team)
        return goal(dock,dist(p,dock)<=dock.r?'Dismount':'Enemy dock')
      }
      if(!p.bike)return goal(p.park,canSwap(p)?'Mount':'Find bike')
      return goal(nearest(p,p.team),'Deliver')
    }
    if(!p.bike)return goal(p.park,canSwap(p)?'Mount':'Find bike')
    if(!owner)return goal(c,'Take core')
    return goal(c,p.team===owner.team?'Escort':'Intercept')
  }
  botGoal(w,p){
    const core=this.core
    const friends=[...w.riders.values()].filter(q=>q.hp&&q.team===p.team)
      .sort((a,b)=>dist(core,a)-dist(core,b)||a.id-b.id)
    const carrier=w.riders.get(core.id)
    const rank=friends.indexOf(p)
    const enemy=3-p.team
    const attacking=carrier?.team===p.team
    if(core.id===p.id||!carrier&&rank===0)p.role='carrier'
    else if(!attacking&&rank===0||rank===2)p.role='interceptor'
    else p.role='escort'
    if(!p.bike){
      if(canSwap(p)&&(core.charged||p.id!==core.id))this.action(w,p,1)
      return p.id===core.id&&!core.charged?stations[enemy-1]:p.park
    }
    if(p.id===core.id){
      if(!core.charged&&inDock(p)?.team===enemy)this.action(w,p,1)
      return nearest(p,core.charged?p.team:enemy)
    }
    if(!carrier){
      if(rank===0||dist(core,p)<(w.botLevel===0?2.5:6))return core
      const flank=p.team===1?1:-1
      return rank===1?{x:core.x+flank*4,z:core.z<0?-4:4}:{x:flank*12,z:p.z>=0?18:-18}
    }
    if(attacking){
      // Escort screens a parallel lane. Interceptor cuts back toward home.
      if(p.role==='interceptor')return nearest(p,p.team)
      return {x:core.x*.86,z:core.z>0?core.z-6:core.z+6}
    }
    if(rank>0)return nearest(core,core.charged?enemy:p.team)
    return core
  }
  steer(w,p,via){
    const x=via.x-p.x,z=via.z-p.z,d=Math.hypot(x,z)
    const desired=bearing(x,z)
    const err=wrap(desired-p.dir+2)-2
    if(p.stuck>6){p.avoid=2;p.stuck=0}
    p.mx=Math.min(1,Math.max(-1,err*2.7))
    p.mz=d<3||Math.abs(err)>.38?1:0
    // Give new players a shot at the neutral core. Novices roll at
    // braking speed briefly and save their boost for a carrier run.
    if(!p.startRide)p.startRide=w.tick
    if(w.botLevel===0&&w.tick-p.startRide<(p.skill==='novice'?24:12)){p.mz=1;return}
    if(p.avoid){
      p.mx=p.id%2?1:-1;p.mz=1;p.avoid--
    }else if(d>11&&Math.abs(err)<.044&&p.role==='carrier'&&(w.botLevel!==0||this.core.id===p.id))this.action(w,p,2)
  }
  action(w,p,key){
    if(p.transferAt||!p.hp)return
    if(key===1&&canSwap(p)){
      p.transferAt=w.tick+SHIFT
      p.held=p.tap=p.holdActive=false;p.boostUntil=0
      p.jump=p.sprint=p.slidePressed=false;p.sprintUntil=0
    }
    if(key===23&&p.holdActive){
      p.boostUntil=0;p.holdActive=false
    }
    if((key===2||key===22)&&p.bike&&p.boostAt<=w.tick){
      p.holdActive=key===22
      p.boostUntil=w.tick+RELAY_BOOST
      p.boostAt=w.tick+RELAY_RECHARGE
    }
  }
  shift(w,p){
    if(w.tick<p.transferAt)return
    p.transferAt=0;p.shiftTick=w.tick
    p.mx=p.mz=p.pitch=0
    if(p.bike){
      p.park={x:round(p.x),z:round(p.z),dir:round(p.dir)}
      p.bike=false
      const station=stations[p.x<0?0:1]
      p.dir=bearing(station.x-p.x,station.z-p.z)
      p.x+=dx(p.dir);p.z+=dz(p.dir)
      this.event(w,p,'dock')
    }else{
      p.bike=true
      p.x=p.park.x;p.z=p.park.z
      p.dir=bearing(-p.x,-p.z)
      p.park=null
      this.event(w,p,'mount')
    }
    p.aim=p.dir
    p.nextThink=0
    p.samples=0
    p.held=p.tap=false
    protect(w,p,18)
  }
  travel(w,p,move){
    if(p.boostUntil<=w.tick)p.holdActive=false
    if(p.transferAt){this.shift(w,p);return}
    rideMotion(p,p.mx,p.mz,w.tick<p.boostUntil,1/HZ,move,w.map,w.broken)
  }
  release(w,p,killer){
    p.boostUntil=0;p.holdActive=false
    if(p.path?.length)p.fadeAt=w.tick+15
    p.park=null
    p.transferAt=0
    if(this.core.id!==p.id)return
    this.core={...this.core,x:round(p.x),z:round(p.z),id:0}
    this.returnAt=w.tick+HZ*10
    if(killer){
      killer.intercepts++
      this.event(w,killer,'intercept')
    }
  }
  clear(w,p){
    p.path.length=0
    if(p.bike)addPoint(p)
    p.fadeAt=0
  }
  shot(w,p,vx,vz,reach,impacts,plan){
    if(impacts.some(a=>a.broke)){
      for(const a of impacts)if(a.broke)this.opened.push({id:p.id,team:p.team,place:plan[a.i],at:w.tick})
    }
    for(const q of w.riders.values()){
      if(q===p||!q.hp||q.team!==p.team)continue
      const x=q.x-p.x,z=q.z-p.z,d=x*vx+z*vz
      if((d>0&&d<=reach&&Math.abs(z*vx-x*vz)<.47)||across(q.path,p.x,p.z,vx,vz,reach)<Infinity)this.clear(w,q)
    }
  }
  trails(w,hits){
    const clear=new Set()
    for(const p of w.riders.values()){
      if(!p.hp){
        if(p.fadeAt&&w.tick>=p.fadeAt){p.path=[];p.fadeAt=0}
        continue
      }
      const vx=p.x-p.oldX,vz=p.z-p.oldZ,len=Math.hypot(vx,vz)
      // The dock animation moves a rider clear of their own bike. It
      // must never count as riding back over the trail they just parked.
      if(p.shiftTick===w.tick||len<.001||p.y>.93)continue
      for(const q of w.riders.values()){
        if(!q.hp||q.path.length<4)continue
        const skip=p===q&&p.bike?2:0
        if(across(q.path,p.oldX,p.oldZ,vx/len,vz/len,len,.06,skip)===Infinity)continue
        if(p.team===q.team){
          if(p!==q||p.bike||dist(p,p.park)>.55)clear.add(q)
        }else if(w.tick>=p.shieldEnd){
          hits.push({target:p,p:q,damage:999,trail:true,head:false});break
        }
      }
    }
    for(const p of clear)this.clear(w,p)
    for(const p of w.riders.values())if(p.hp&&p.bike&&!p.transferAt)addPoint(p)
  }
  step(w){
    let c=this.core,p=w.riders.get(c.id)
    if(!p){
      if(this.returnAt&&w.tick>=this.returnAt){this.core=c=emptyCore();this.returnAt=0}
      const options=[...w.riders.values()].filter(q=>q.hp&&q.bike&&!q.transferAt&&dist(c,q)<=1.85)
      options.sort((a,b)=>dist(c,a)-dist(c,b))
      const close=options.filter(q=>dist(c,q)-dist(c,options[0])<.065)
      p=close.length>1?close[Math.floor(Math.random()*close.length)]:options[0]
      if(p){
        p.breach=0
        if(c.team!==p.team)c.charged=false
        c.id=p.id;c.team=p.team
        this.returnAt=0
        this.event(w,p,'pickup')
        protect(w,p,55)
      }
    }
    if(p){
      c.x=round(p.x);c.z=round(p.z)
      const station=stations[2-p.team]
      if(!p.bike&&!c.charged&&dist(station,p)<=station.r){
        c.charged=true;this.event(w,p,'charge');protect(w,p,51)
      }
      for(const breach of this.opened){
        if(breach.team!==p.team||breach.id===p.id||w.tick-breach.at>HZ*13)continue
        const [x,z,width,depth]=breach.place
        if(Math.abs(p.x-x)<width*.5+.75&&Math.abs(p.z-z)<depth*.5+.75)p.breach=breach.id
      }
      if(c.charged&&p.bike&&inDock(p)?.team===p.team){
        w.scores[p.team-1]++;p.deliveries++
        this.event(w,p,'delivery')
        const helper=w.riders.get(p.breach)
        if(helper&&helper.team===p.team){helper.assists++;this.event(w,helper,'assist')}
        p.breach=0;this.core=emptyCore()
      }
    }
    if(w.tick>=w.until&&!this.ot&&this.core.id&&w.scores[this.core.team-1]<w.scores[2-this.core.team]){
      this.ot=true;w.until=w.tick+HZ*15
    }
  }
  player(w,p){
    return {bike:p.bike,aim:round(p.aim)%4,park:p.park,transfer:seconds(p.transferAt-w.tick),
      boost:seconds(p.boostUntil-w.tick),boostIn:seconds(p.boostAt-w.tick),canSwap:canSwap(p),
      deliveries:p.deliveries,intercepts:p.intercepts,assists:p.assists,role:p.role,goal:this.goal(w,p)}
  }
  packet(w){
    const trails=[]
    for(const p of w.riders.values())if(p.path.length>=4)trails.push({
      id:p.id,team:p.team,color:p.color,fade:seconds(p.fadeAt-w.tick),points:[...p.path]})
    return {core:{...this.core},stations,docks,ot:this.ot,trails}
  }
}
