// Relay shares the first-person scene, geometry pool and simulation clock.
// The boom is clipped against the exact cover footprints, including breaches.
import * as T from 'three'
import {makeBike} from './bike.js'
import {Chase,clamp} from './dynamics.js'
import {bearing} from './heading.js'
import {covers} from './ground.js'
import {obscured} from './ordnance.js'

const H=Math.PI*.5
const paint=[0xc2ff36,0x27f1ff,0x578aff,0xb879ff,0xff419c,0xff833b]
const hues=paint.map(rgb=>new T.Color(rgb).convertLinearToSRGB())
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
const vec=new T.Vector3(),axis=new T.Vector3()
const damp=(rate,dt)=>1-Math.exp(-rate*dt)
const angle=a=>Math.atan2(Math.sin(a),Math.cos(a))

// Segment versus wall. Return the first obstructed fraction. Glass blocks
// the physical camera boom but doesn't prevent aiming at someone behind it.
function entry(f,x,z,rx,rz,margin=0){
  let hit=1
  const plan=covers(f.map)
  for(let i=0;i<plan.length;i++){
    const [cx,cz,w,d,,surface]=plan[i]
    if((!margin&&surface==='glass')||f.broken?.includes(i))continue
    let low=0,high=hit
    if(Math.abs(rx)<1e-6){
      if(Math.abs(x-cx)>w*.5+margin)continue
    }else{
      const a=(cx-x)/rx,r=(w*.5+margin)/Math.abs(rx)
      low=Math.max(0,a-r);high=Math.min(hit,a+r)
      if(low>high)continue
    }
    if(Math.abs(rz)<1e-6){
      if(Math.abs(z-cz)>d*.5+margin)continue
    }else{
      const a=(cz-z)/rz,r=(d*.5+margin)/Math.abs(rz)
      low=Math.max(low,a-r);high=Math.min(high,a+r)
    }
    if(low<=high)hit=low
  }
  return hit
}

// Picking in Chase uses the actual camera projection, rather than treating
// the player's position as the optical origin. All damage stays server-side.
export function aimRide(f,x,y,w,h){
  const m=f.me,c=this
  let score=Infinity,best=null
  for(const p of f.players){
    if(p.id===m.id||p.dead||p.team&&p.team===m.team||obscured(f.clouds,m,p))continue
    const rx=p.x-m.x,rz=p.z-m.z
    const d=Math.hypot(rx,rz)
    const eye=p.eye??(1.55+(p.y||0)-(p.slide>0?.77:0))
    const chest=eye-(p.slide>0?.157:.42)
    vec.set(p.x,chest,p.z).project(c)
    if(vec.z<0||vec.z>1||Math.abs(vec.x)>1.08||Math.abs(vec.y)>1.1)continue
    const px=(1+vec.x)*w*.5,py=(1-vec.y)*h*.5
    vec.set(p.x,eye+.64,p.z).project(c)
    const top=(1-vec.y)*h*.5
    const r=clamp(9+(py-top)*(p.bike?1.06:.57),16,71)
    const rank=((x-px)/r)**2+((y-clamp(y,top,py+(py-top)*.54))/Math.max(14,r*.58))**2+.00015*d
    if(rank>1||rank>=score||entry(f,m.x,m.z,rx,rz)<1)continue
    if(entry(f,c.position.x,c.position.z,p.x-c.position.x,p.z-c.position.z)<1)continue
    best={id:p.id,dir:bearing(rx,rz),pitch:clamp(Math.atan2(chest-(m.eye??1.55),d),-.9,.9)}
    score=rank
  }
  if(best)return best
  vec.set(x/w*2-1,1-y/h*2,.35).unproject(c).sub(c.position).normalize()
  const t=Math.min(100,(c.position.y-1.1)/Math.max(.01,-vec.y))
  const rx=c.position.x+vec.x*t-m.x,rz=c.position.z+vec.z*t-m.z
  return {dir:bearing(rx,rz),pitch:0}
}

// Two triangles across the full height of each segment. Reuse the same
// typed arrays even during a six-rider chase with every trail still alive.
function fences(parent){
  const capacity=6*244,points=new Float32Array(capacity*12),colors=new Float32Array(capacity*16)
  const pattern=new Uint16Array(capacity*6)
  for(let i=0;i<capacity;i++){
    const n=i*4
    pattern.set([n,n+1,n+2,n,n+2,n+3],i*6)
  }
  const geo=new T.BufferGeometry()
  const pos=new T.BufferAttribute(points,3).setUsage(T.DynamicDrawUsage)
  const ink=new T.BufferAttribute(colors,4).setUsage(T.DynamicDrawUsage)
  geo.setIndex(new T.BufferAttribute(pattern,1))
  geo.setAttribute('position',pos);geo.setAttribute('ink',ink)
  const mat=new T.ShaderMaterial({
    side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
    uniforms:{clock:{value:0},owner:{value:new T.Vector2()}},
    vertexShader:`
      attribute vec4 ink; varying vec4 color; varying vec3 xyz;
      void main(){
        xyz=position;color=ink;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float clock;
      uniform vec2 owner;
      varying vec3 xyz;
      varying vec4 color;
      void main(){
        float y=xyz.y;
        float own=step(.0,color.a);
        float edge=exp(-abs(y-.89)*19.)+exp(-y*12.);
        float highlight=.06*sin(33.*y+clock*4.)+.08*cos(3.*(xyz.x+xyz.z)+clock*8.);
        float near=smoothstep(1.,3.4,distance(xyz.xz,owner));
        float alpha=(.44+edge*.64+highlight)*mix(1.,near,own);
        vec3 col=color.rgb*(.91+edge*.33)+vec3(edge*edge*.58);
        gl_FragColor=vec4(col,alpha*abs(color.a));
      }`
  })
  const mesh=new T.Mesh(geo,mat)
  mesh.renderOrder=1;mesh.frustumCulled=false;parent.add(mesh)
  return (f,t)=>{
    let n=0
    mat.uniforms.clock.value=t
    mat.uniforms.owner.value.set(f.me.x,f.me.z)
    for(const path of f.relay.trails){
      const pts=path.points,col=hues[path.color]||hues[0],own=path.id===f.me.id
      const k=(own?1:-1)*(path.fade>0?.28+.68*Math.min(1,path.fade*2)*(.5+.5*Math.sin(t*19)):1)
      for(let j=2;j<pts.length&&n<capacity;j+=2){
        const a=n*4
        pos.setXYZ(a,pts[j-2],.018,pts[j-1]);pos.setXYZ(a+1,pts[j],.018,pts[j+1])
        pos.setXYZ(a+2,pts[j],.93,pts[j+1]);pos.setXYZ(a+3,pts[j-2],.93,pts[j-1])
        for(let o=0;o<4;o++)ink.setXYZW(a+o,col.r,col.g,col.b,k)
        n++
      }
    }
    geo.setDrawRange(0,n*6)
    if(n){
      pos.clearUpdateRanges();ink.clearUpdateRanges()
      pos.addUpdateRange(0,n*12);ink.addUpdateRange(0,n*16)
      pos.needsUpdate=ink.needsUpdate=true
    }
  }
}

// A large deck plate and an elevated, occludable beacon identify the same
// objective up close and from across the station.
function label(word){
  const canvas=document.createElement('canvas')
  canvas.width=256;canvas.height=76
  const g=canvas.getContext('2d')
  g.fillStyle='#071521dd'
  g.beginPath();g.moveTo(5,8);g.lineTo(248,8);g.lineTo(234,66);g.lineTo(19,66);g.fill()
  g.fillStyle='#fff';g.fillRect(15,6,224,5)
  g.font='bold italic 45px sans-serif';g.textAlign='center'
  g.fillText(word,128,54,205)
  const map=new T.CanvasTexture(canvas)
  return map
}
function pads(parent){
  const names=[label('DOCK'),label('RELAY')]
  const geometry=new T.PlaneGeometry(2,2).rotateX(-H)
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{seconds:{value:0}},
    vertexShader:`
      varying vec2 q;varying vec3 color;
      void main(){
        q=position.xz;color=instanceColor;
        gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float seconds;
      varying vec2 q;
      varying vec3 color;
      void main(){
        float r=length(q);
        float a=atan(q.x,q.y);
        float tooth=step(.37,fract(a*7.6394373));
        float ticks=step(.85,r)*step(r,.925)*tooth;
        float band=step(.943,r)*step(r,.983);
        float circle=step(.64,r)*step(r,.676)*step(.25,fract(a*1.90986+seconds*.13));
        float wave=.08/(.08+abs(r-fract(seconds*.57)));
        float shade=1.-smoothstep(.85,1.,r);
        gl_FragColor=vec4(color,shade*(.14+.34*wave)+ticks*.73+band+circle);
      }`
  })
  const floor=new T.InstancedMesh(geometry,material,6)
  floor.frustumCulled=false;floor.renderOrder=1
  const badges=[]
  for(let i=0;i<6;i++){
    const tag=new T.Sprite(new T.SpriteMaterial({map:names[+(i>3)],depthWrite:false,toneMapped:false}))
    badges.push(tag);parent.add(tag)
  }
  const rgb=new T.Color(),matrix=new T.Matrix4()
  parent.add(floor)
  return (f,t)=>{
    const a=f.relay
    material.uniforms.seconds.value=t
    for(let i=0;i<6;i++){
      const tag=badges[i],p=i>3?a.stations[i-4]:a.docks[i]
      const color=f.me.team===p.team?0x84ebff:0xff5458
      const hot=f.me.goal&&Math.hypot(p.x-f.me.goal.x,p.z-f.me.goal.z)<.45
      floor.setMatrixAt(i,matrix.makeScale(p.r,1,p.r).setPosition(p.x,.031,p.z))
      floor.setColorAt(i,rgb.set(hot?0xffc276:color).convertLinearToSRGB())
      const d=Math.hypot(f.me.x-p.x,f.me.z-p.z)
      const scale=clamp(.116*d,1.84,3.7)
      tag.scale.set(scale,scale*.297,1)
      tag.position.set(p.x,2.64+(hot?.13*Math.sin(t*4)+.34:0),p.z)
      tag.material.color.set(hot?0xffc276:color)
      tag.visible=d>p.r*.73
    }
    floor.instanceColor.needsUpdate=floor.instanceMatrix.needsUpdate=true
  }
}

function payload(parent){
  const group=new T.Group()
  const gold=new T.MeshBasicMaterial({color:0xffcd71,toneMapped:false})
  const poly=new T.OctahedronGeometry(.385)
  const crystal=new T.Mesh(poly,gold)
  const casing=new T.LineSegments(new T.EdgesGeometry(new T.OctahedronGeometry(.58)),gold)
  group.add(crystal,casing)
  const halo=new T.Mesh(new T.TorusGeometry(.635,.027,6,32),gold)
  halo.rotation.x=H;group.add(halo)
  const tag=new T.Sprite(new T.SpriteMaterial({map:label('CORE'),depthWrite:false,toneMapped:false}))
  tag.scale.set(2.2,.65,1)
  group.add(tag)
  parent.add(group)
  return (f,t)=>{
    const core=f.relay.core
    const carrier=core.id&&f.players.find(p=>p.id===core.id)
    const own=carrier?.id===f.me.id
    const charged=core.charged
    group.visible=!(own&&!carrier.bike)&&!(carrier&&!own&&obscured(f.clouds,f.me,carrier))
    if(!group.visible)return
    const x=carrier?carrier.x:core.x,z=carrier?carrier.z:core.z
    const lift=carrier?(own?1.61:(carrier.eye??1.55)+1.26):1.31
    group.position.set(x,lift+(own?.041:.092)*Math.sin(3*t),z)
    if(own){
      group.position.x-=.72*Math.sin(H*carrier.dir)
      group.position.z+=.72*Math.cos(H*carrier.dir)
    }
    const scale=own?.365:carrier?.74:1
    group.scale.setScalar(scale)
    group.rotation.y=t*1.32
    casing.rotation.y=-2.75*t
    halo.rotation.y=.4*Math.sin(t*1.42);halo.rotation.x=H+Math.sin(t*.8)*.36
    crystal.rotation.y=.6*t
    gold.color.set(charged?0x96fffd:0xffbe46)
    tag.visible=!own
    tag.position.y=1.35;tag.material.color.copy(gold.color)
  }
}

function bikeSlot(root,local,keep){
  const bike=makeBike(paint[0],local,true)
  bike.userData.race(true)
  const holder=new T.Group();holder.add(bike);root.add(holder)
  const shadow=new T.Mesh(new T.PlaneGeometry(.93,2.75).rotateX(-H),new T.MeshBasicMaterial({
    transparent:true,depthWrite:false,opacity:.42,color:0x050b13
  }))
  shadow.position.y=.02;holder.add(shadow)
  bike.scale.setScalar(.76)
  return {holder,bike,shadow,id:null,lean:0,local,keep}
}

function placeBike(slot,p,dt,t,chase,cosmetics){
  const {holder,bike,local,shadow}=slot
  const api=bike.userData,here=p.bike?p:p.park,dir=-H*here.dir
  if(slot.id!==p.id){slot.id=p.id;slot.lean=0;slot.last=dir}
  const speed=typeof p.speed==='number'&&p.bike?p.speed:0
  const turn=angle(dir-slot.last)
  const target=reduced||!p.bike?0:clamp(turn/Math.max(dt,.015)*.135,-.49,.49)
  slot.lean+=(target-slot.lean)*damp(13,dt);slot.last=dir
  const lean=local&&p.bike?chase.bank:slot.lean
  const boost=p.bike&&p.boost>0?1:0
  if(slot.mounted!==p.bike){
    slot.mounted=p.bike
    api.mounted(p.bike)
  }
  const tint=paint[p.color]||paint[0]
  if(tint!==api.paintCss)api.tint(tint)
  api.configure(p.model,p.kit)
  if(local)api.livery(cosmetics)
  // Shared geometry is also referenced by the normal Ride showroom.
  for(const mesh of bike.children)slot.keep.add(mesh.geometry)
  api.update(dt,speed/.76,t,lean,boost)
  holder.rotation.y=local&&p.bike?chase.bodyYaw:dir
  holder.position.set(local&&p.bike?chase.x:here.x,0,local&&p.bike?chase.z:here.z)
  const fork=local&&p.bike?chase.fork:0
  bike.position.y=fork+.029*Math.abs(lean)
  bike.rotation.z=lean
  shadow.scale.x=1+Math.abs(lean)*.21
}

export class RelayArt{
  constructor(scene,keep){
    this.root=new T.Group();scene.add(this.root)
    this.keep=keep;this.bikes=[]
    this.pads=pads(this.root)
    this.payload=payload(this.root)
    this.fences=fences(this.root)
    this.chase=new Chase()
  }
  hide(){
    this.root.visible=false
    this.chase.fresh=true
    this.boom=this.remaining=undefined
  }
  update(f,c,dt,t){
    this.root.visible=true
    const m=f.me,chase=this.chase
    this.fences(f,t)
    this.pads(f,t)
    this.payload(f,t)
    if(!m.dead&&(m.bike||m.transfer>0)){
      if(this.wasMounted!==m.bike)chase.fresh=true
      const steering=chase.fresh||m.transfer?0:clamp(angle(H*m.dir+chase.yaw)/Math.max(.03,4.4*dt),-1,1)
      chase.step({...m,speed:m.speed||0,steering},dt,reduced)
      let x=chase.x,z=chase.z,yaw=chase.look,blend=1
      if(m.transfer){
        // Glide toward the server's handoff pose. Fill the time between
        // snapshots locally so a half-second transfer never steps at 10 Hz.
        this.remaining=Math.min(m.transfer,(this.remaining??Infinity)-dt)
        const u=clamp(1-2*this.remaining,0,1),progress=u*u*(3-2*u)
        blend=m.bike?1-progress:progress
        const end=m.bike?f.relay.stations[+(m.x>0)]:m.park
        const finalYaw=-H*(m.bike?bearing(end.x-m.x,end.z-m.z):bearing(-end.x,-end.z))
        yaw+=angle(finalYaw-yaw)*progress
        x+=(m.bike?-Math.sin(finalYaw):end.x-m.x)*progress
        z+=(m.bike?-Math.cos(finalYaw):end.z-m.z)*progress
      }else this.remaining=undefined
      this.wasMounted=m.bike
      const sn=Math.sin(yaw),cs=Math.cos(yaw)
      const back=5.31+.63*chase.throttle
      const safe=entry(f,x,z,sn*back,cs*back,.27)*back
      const boundary=Math.min((32-Math.sign(sn)*x)/Math.max(.001,Math.abs(sn)),(32-Math.sign(cs)*z)/Math.max(.001,Math.abs(cs)))
      const desired=Math.max(.18,Math.min(safe,boundary-.3))
      // Radius collapses immediately on obstruction and recovers softly.
      this.boom=this.boom==null?desired:Math.min(desired,this.boom+(desired-this.boom)*damp(9,dt))
      const boom=this.boom*blend
      const lift=1.62+.72*clamp((3-boom)/3,0,1)+.12*chase.throttle
      c.position.set(x+sn*boom,1.55+lift*blend,z+cs*boom)
      axis.set(x-sn*9,1.55-.43*blend,z-cs*9)
      c.up.set(0,1,0);c.lookAt(axis)
      if(!reduced)c.rotateZ(-chase.roll*blend)
      c.fov=62+blend*(1.8+chase.throttle*(reduced?2:9))
      c.updateProjectionMatrix();c.updateMatrixWorld()
    }else{
      chase.fresh=true;this.boom=this.remaining=undefined
    }
    let total=0
    for(const p of f.players){
      if(p.dead||(!p.bike&&!p.park))continue
      const index=p.id===m.id?0:++total
      const slot=this.bikes[index]??(this.bikes[index]=bikeSlot(this.root,index===0,this.keep))
      const at=p.bike?p:p.park
      const gap=Math.hypot(at.x-c.position.x,at.z-c.position.z)
      slot.holder.visible=(gap>(p.bike?.92:1.26)||c.position.y>2.95)&&(!index||!obscured(f.clouds,m,at))
      if(slot.holder.visible)placeBike(slot,p,dt,t,chase,f.cosmetics)
    }
    if(this.bikes[0]&&(m.dead||!m.bike&&!m.park))this.bikes[0].holder.visible=false
    for(let j=total+1;j<this.bikes.length;j++)this.bikes[j].holder.visible=false
  }
}
