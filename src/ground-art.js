// Orbital arenas use the racing renderer's existing WebGL context.
import * as T from 'three'
import {performer} from './performer.js'
import {covers,equipped} from './ground.js'
import {orbital,sky} from './ground-deck.js'
import {arsenal,finish} from './ground-kit.js'
import {RelayArt,aimRide} from './relay-art.js'
import {hasTerrain} from './terrain.js'
import {obscured} from './ordnance.js'
import {deviceArt} from './device-art.js'
import {markers} from './ground-markers.js'

const PI=Math.PI,V=T.Vector3
const red=0xff1938,white=0xeeffff,orange=0xff7026
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
const ease=(a,b,rate,dt)=>a+(b-a)*(1-Math.exp(-rate*dt))
const forward=new V(0,0,1),tmp=new V(),end=new V(),dir=new V(),size=new T.Vector2()
function discard(root,keep){
  root.traverse(o=>{
    if(o.isInstancedMesh)o.dispose()
    if(o.geometry&&!keep?.has(o.geometry))o.geometry.dispose()
    if(o.material&&!keep?.has(o.material)){
      for(const u of Object.values(o.material.uniforms||{}))if(u.value?.isTexture)u.value.dispose()
      o.material.map?.dispose();o.material.dispose()
    }
  })
  root.clear()
}
function suit(scene,kit,keep,personal){
  const a=performer(),mount=new T.Group()
  a.group.traverse(o=>{if(o.geometry)keep.add(o.geometry)})
  a.group.add(mount);scene.add(a.group)
  a.group.scale.setScalar(.943)
  let phase=0,velocity=0,rider,slide=0,sprint=0,reload=0,far=false
  const shell=new T.Mesh(kit[0].body,personal||kit[0].material)
  mount.add(shell)
  return {group:a.group,mount,pose(p,color,t,dt,kick,hero=false,style,distance=0){
    const item=kit[p.weapon]||kit[0]
    if(rider!==p.id){
      rider=p.id;slide=+(p.slide>0);sprint=+!!p.sprint;velocity=reload=0
      far=false
    }
    far=distance>(far?6.5:8)
    shell.geometry=far?item.distant:item.body
    slide=ease(slide,+(p.slide>0),37,dt)
    sprint=ease(sprint,+!!p.sprint,17,dt)
    const jump=T.MathUtils.smoothstep((p.y||0)-(p.floor||0),.023,.77)
    const speed=Math.min(1,(p.speed||0)/5)*(1-slide)*(1-jump)
    velocity=ease(velocity,speed,slide>.01||jump?24:14,dt)
    phase+=dt*(6+velocity*(7.4+3.6*sprint))
    const step=Math.cos(phase*2)*velocity,breath=Math.sin(2.1*t)*.008
    const pitch=p.pitch||0
    reload=ease(reload,+(p.reload>0),16,dt)
    mount.position.set(hero?.22:.13,1.537+breath+pitch*.24-.033*step-(hero?.074:0),-.408+.05*kick)
    mount.rotation.set(pitch+kick*.109-(hero?.192:0)+.33*reload,hero?.96:.04,(hero?.15:0)-.87*reload,'YXZ')
    const salute=style?.pose?(reduced?1:T.MathUtils.smoothstep(Math.cos(t*.82),-.18,.51)):0
    if(salute){
      mount.position.x+=.127*salute;mount.position.y-=.22*salute
      mount.rotation.x-=.417*salute;mount.rotation.y-=.54*salute
    }
    mount.position.y-=.76*slide+.16*sprint+.038*jump
    mount.position.z+=.295*slide-.038*sprint
    mount.rotation.z+=.29*slide-.31*sprint
    mount.rotation.y+=.14*sprint
    a.groundPose(color,phase,velocity,t,pitch,mount,item.support+(.145-item.support)*reload,p.side||0,hero,!!style?.suit,salute,slide,sprint,jump)
    this.group.position.set(p.x,p.y||0,p.z)
    this.group.rotation.y=hero?-.37+Math.sin(t*.38)*.1:-PI*.5*p.dir
  }}
}
export class GroundArt {
  constructor(renderer){
    this.renderer=renderer
    this.camera=new T.PerspectiveCamera(62,1,.044,520)
    this.camera.aimRide=aimRide
    this.personal=finish();this.resetPose()
    this.scene=new T.Scene()
    this.skies=sky(this.scene)
    this.keep=new Set()
    this.keep.add(this.personal)
    this.kit=arsenal()
    for(const k of this.kit){this.keep.add(k.body);this.keep.add(k.distant);this.keep.add(k.material)}
    this.actors=[]
    this.fp=new T.Scene();this.lens=new T.PerspectiveCamera(59,1,.015,12)
    this.mount=new T.Group();this.fp.add(this.mount)
    this.guns=this.kit.map(k=>{const g=new T.Mesh(k.full,this.personal);g.visible=false;this.mount.add(g);return g})
    this.kick=this.gait=this.ads=this.lower=this.toss=0
    this.slide=this.run=this.air=this.land=0
    this.pilot=suit(this.scene,this.kit,this.keep,this.personal)
    this.fx=bursts(this.scene)
    this.flash=puff(this.fp)
    this.stage=-1
  }
  resetPose(){
    const u=this.personal.uniforms
    u.cartridge.value.set(0,0,0);u.wrist.value.identity()
    u.flash.value=u.bolt.value=0
    u.fill.value.setRGB(1,1,1)
    this.head=null;this.swayX=this.swayY=0
  }
  view(){
    this.renderer.getSize(size)
    this.camera.aspect=this.lens.aspect=size.x/size.y
    return this.camera
  }
  outfit(style){
    const color=style?.clan&&Number.isInteger(style.color)?style.color:style?.suit?0x61fcfa:orange
    this.personal.uniforms.engraved.value=!!style?.engraving
    this.personal.uniforms.finishColor.value.set(color).convertLinearToSRGB()
    return color
  }
  dock(t,weapon=0,cosmetics){
    this.relay?.hide()
    if(reduced)t=0
    const c=this.view(),wide=c.aspect>1
    for(const a of this.actors)a.group.visible=false
    if(this.deck)this.deck.group.visible=false
    this.fx.clear()
    this.devices?.clear()
    this.pilot.group.visible=true;this.resetPose()
    this.pilot.pose({x:0,z:0,weapon},this.outfit(cosmetics),t,.016,0,true,cosmetics)
    c.position.set(-.4,1.26,-2.32);c.lookAt(0,wide?1.355:1.175,0)
    c.fov=wide?34:58;c.updateProjectionMatrix()
    c.projectionMatrix.elements[8]=wide?-.4:0
    c.projectionMatrix.elements[9]=wide?0:-.265
    this.skies(0,t,true);this.renderer.render(this.scene,c)
  }
  draw(f,dt,t){
    const c=this.view(),m=f.me,r=this.renderer
    this.pilot.group.visible=false
    this.outfit(f.cosmetics)
    const range=f.mode==='range',elevated=!f.relay&&hasTerrain(f.mode)
    if(this.stage!==f.map||this.range!==range||this.elevated!==elevated){
      if(this.deck){this.scene.remove(this.deck.group);discard(this.deck.group)}
      this.range=range
      this.elevated=elevated
      this.deck=orbital(covers(f.map),f.map,range,elevated)
      this.scene.add(this.deck.group)
      this.stage=f.map;this.fx.clear();this.devices?.clear()
    }
    this.deck.group.visible=true
    this.deck.update(f,t)
    this.skies(f.map,t,false,!!f.lowDetail)
    this.kick*=Math.exp(-dt*17)
    const foot=!m.bike&&!m.dead&&!m.transfer
    const aiming=foot&&!!f.zoom
    this.ads=foot&&!reduced?ease(this.ads,+aiming,aiming?34:25,dt):+aiming
    const ads=this.ads,zoomed=f.zoom&&m.weapon===3,idx=m.weapon||0,item=this.kit[idx]
    // The projectile starts at the simulation eye. Blend the small vertical
    // step into a slide over ~85 ms, then match that eye exactly.
    this.slide=foot&&!reduced?ease(this.slide,+(m.slide>0),aiming?70:36,dt):+(m.slide>0)
    this.run=foot&&!reduced?ease(this.run,+!!m.sprint,16,dt):0
    const airborne=(m.y||0)-(m.floor||0)>.025
    if(this.air<-.25&&!airborne&&foot)this.land=Math.min(1,-this.air)
    this.air=foot&&!reduced?(m.vy||0)/7.8:0
    this.land=foot&&!reduced?this.land*Math.exp(-dt*12):0
    const run=this.run*(1-ads),glide=reduced?0:this.slide*(1-ads)
    const move=reduced?0:(f.moving||0)*(1-this.slide)*(airborne?0:1)
    this.gait+=dt*move*(12+4*run)
    const bob=Math.sin(this.gait),rise=Math.cos(this.gait*2)
    const eye=m.eye??(1.55+(m.y||0)-(m.slide>0?.77:0))
    c.position.set(m.x,m.dead?.53+(m.floor||0):eye+.77*(+(m.slide>0)-this.slide),m.z)
    c.rotation.set(f.pitch||0,-m.dir*PI*.5,0,'YXZ')
    c.fov=62-ads*(idx===3?44:22)+run*5.1+glide*6.5
    c.updateProjectionMatrix();c.updateMatrixWorld()
    if(f.relay){
      this.relay??=new RelayArt(this.scene,this.keep)
      this.relay.update(f,c,dt,t)
    }else this.relay?.hide()
    this.fx.step(f,t,c)
    this.toss*=Math.exp(-dt*9)
    if(f.devices?.length||f.clouds?.length||f.events?.some(e=>e.type==='explode')){
      this.devices??=deviceArt(this.scene)
      if(!reduced&&f.events?.some(e=>e.type==='throw'&&e.id===m.id))this.toss=1
    }
    this.devices?.step(f,t,c,dt)
    let count=0
    for(const p of f.players){
      if(p.id===m.id||p.dead)continue
      if(obscured(f.clouds,m,p))continue
      const same=m.team&&m.team===p.team
      const recoil=this.fx.recoil(p.id,t)
      this.fx.marker(p,same,recoil,elevated?f.map:null)
      if(p.bike)continue
      const a=this.actors[count]??(this.actors[count]=suit(this.scene,this.kit,this.keep))
      count++
      a.group.visible=true
      const distance=Math.hypot(p.x-c.position.x,p.z-c.position.z)
      a.pose(p,same?white:red,t,dt,recoil,false,null,distance*(f.lowDetail?1.6:1)*(aiming?idx===3?.25:.61:1))
    }
    for(;count<this.actors.length;count++)this.actors[count].group.visible=false
    this.kick=Math.max(this.kick,this.fx.recoil(m.id,t))
    r.render(this.scene,c)
    if(m.dead||zoomed||m.bike||m.transfer>0){this.head=null;return}
    // Separate near-field pass prevents walls clipping through the receiver.
    // Dip on swap, bring the magwell into view and seat the new cell.
    if(idx!==this.selected){
      this.selected=idx
      this.lower=reduced?0:1
    }
    // Bridge the spaces between authoritative reload snapshots. A weapon
    // switch, death or cancellation must immediately cancel the motion.
    const remaining=m.reload||0
    if(remaining&&this.head===m.id&&this.cell===idx&&remaining<=this.packetLoad){
      this.clockLoad=Math.min(remaining,Math.max(0,remaining-.1,this.clockLoad-dt))
    }else this.clockLoad=remaining
    this.cell=idx;this.packetLoad=remaining
    const cycle=1-Math.min(1,this.clockLoad/equipped(idx,m.mod).reload)
    this.lower*=Math.exp(-dt*11)
    const hip=1-ads,smooth=T.MathUtils.smoothstep
    // Ease the wrist off the barrel, release the cell, seat it, then tap
    // the charging handle. Timings follow the actual magazine modifier.
    const load=reduced?0:smooth(cycle,0,.21)*(1-smooth(cycle,.76,1))
    const grip=smooth(cycle,.07,.29)*(1-smooth(cycle,.69,.88))
    const seat=smooth(cycle,.3,.49)*(1-smooth(cycle,.51,.697))
    const latch=smooth(cycle,.694,.744)*(1-smooth(cycle,.744,.827))
    const u=this.personal.uniforms
    const swap=seat*load
    u.cartridge.value.set(0,-swap*.274,swap*(idx===4?.067:-.032))
    const hand=grip*load
    const reach=(idx===4?.047:-.154)+item.support
    const wrist=u.wrist.value.makeRotationZ(.67*hand)
    const at=tmp.set(-.04,-.055,-item.support).applyMatrix4(wrist)
    wrist.setPosition(-.04+.035*hand-at.x,-.055-(idx===4?.135:.098)*hand+u.cartridge.value.y-at.y,
      -item.support+reach*hand+u.cartridge.value.z-at.z)
    const drop=idx===3?.051:0
    const impulse=this.kick*(reduced?.18:1)
    u.bolt.value=.044*Math.max(impulse,latch*load)
    u.flash.value=impulse*.64
    if(f.map===2)u.fill.value.setRGB(1.15,.94,.81)
    else if(f.map===1)u.fill.value.setRGB(.81,1.,1.14)
    else u.fill.value.setRGB(1,1,1)
    // Lag the weapon alone when looking around. Screen targeting and
    // the optical axis of the sight must stay locked to the control input.
    const yaw=m.dir*PI*.5,pitch=f.pitch||0
    if(this.head===m.id&&!reduced&&dt>0&&dt<.11){
      const diff=yaw-this.look
      const x=Math.atan2(Math.sin(diff),Math.cos(diff))/dt
      this.swayX=ease(this.swayX,T.MathUtils.clamp(x*.006,-.026,.026),16,dt)
      this.swayY=ease(this.swayY,T.MathUtils.clamp((pitch-this.pitch)/dt*.006,-.021,.021),16,dt)
    }else this.swayX=this.swayY=0
    this.head=m.id;this.look=yaw;this.pitch=pitch
    const inertia=hip*(1-load)

    for(let i=0;i<this.guns.length;i++)this.guns[i].visible=i===idx
    const sway=move*hip*(1+.64*run)
    const dip=.042*run+.019*glide+.043*hip*this.land+.157*this.toss
    this.mount.position.set(.174*hip+.012*bob*sway+.021*load-.028*run-inertia*this.swayX,
      -.184+ads*(idx===4?.109:.072)-drop*hip+.009*rise*sway+(reduced?0:.004*Math.sin(2*t)*hip)+.019*impulse+.077*load-.012*swap-.117*this.lower-dip-inertia*this.swayY,
      -.31-.044*ads+.036*impulse-.078*load+.021*latch*load+.042*run)
    this.mount.rotation.set(.035*hip+(idx===2?.12:.05)*impulse+.084*load-.32*this.lower-.063*hip*this.air-.08*run,
      .175*hip+.25*load+.346*run,-.028*hip+.017*bob*sway-1.31*load-.092*swap-.227*run+.285*glide-.48*this.toss+inertia*this.swayX*2.3,'YXZ')
    this.lens.updateProjectionMatrix()
    this.flash.visible=impulse>.15
    if(this.flash.visible){
      this.flash.position.set(0,.008,-item.length).applyQuaternion(this.mount.quaternion).add(this.mount.position)
      this.flash.scale.setScalar(.34*impulse)
      this.flash.material.opacity=Math.min(1,impulse*1.5)
    }
    const auto=r.autoClear
    try{r.autoClear=false;r.clearDepth();r.render(this.fp,this.lens)}finally{r.autoClear=auto}
  }
  dispose(){
    discard(this.scene,this.keep);discard(this.fp,this.keep)
    for(const k of this.kit){k.body.dispose();k.distant.dispose()}
    this.kit[0].material.dispose();this.personal.dispose()
  }
}

function flare(){
  const a=document.createElement('canvas');a.width=a.height=128
  const g=a.getContext('2d'),r=g.createRadialGradient(64,64,0,64,64,64)
  for(const [i,c] of [[0,'#ffffff'],[.1,'#fff9df'],[.21,'#ffa641db'],[.5,'#f9522253'],[1,'#f7270000']])r.addColorStop(i,c)
  g.fillStyle=r;g.fillRect(0,0,128,128)
  return new T.CanvasTexture(a)
}
function puff(scene){
  const obj=new T.Sprite(new T.SpriteMaterial({map:flare(),blending:T.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false}))
  scene.add(obj);obj.visible=false;return obj
}
// Two instanced batches hold the last 28 wall strikes. Each entry is
// attached to a map piece so breaking it also removes all of its marks.
function impacts(scene){
  const capacity=28,marks=[],pose=new T.Object3D()
  function decal(glass){
    const a=document.createElement('canvas')
    a.width=a.height=128
    const g=a.getContext('2d')
    g.translate(64,64)
    const spot=g.createRadialGradient(0,0,0,0,0,glass?20:60)
    spot.addColorStop(0,'#07090fff')
    spot.addColorStop(.25,'#16161aff')
    spot.addColorStop(.31,glass?'#ffffff':'#ffbf75')
    spot.addColorStop(.4,glass?'#b7eeffd9':'#5c301f')
    spot.addColorStop(.57,glass?'#dbf6ff91':'#100e16c7')
    spot.addColorStop(1,'#10141a00')
    g.fillStyle=spot;g.fillRect(-64,-64,128,128)
    g.strokeStyle=glass?'#daffffec':'#271e1dca'
    for(let i=0;i<12;i++){
      const len=glass?39+19*Math.sin(i*5):36+14*Math.sin(i*3.6)
      g.rotate(.524+.17*Math.sin(i*12))
      g.beginPath();g.moveTo(8,0);g.lineTo(18,-3);g.lineTo(len*.71,2);g.lineTo(len,-2)
      if(glass){g.moveTo(18,-3);g.lineTo(23,-10);g.lineTo(32,-15)}
      g.lineWidth=glass?1.7:3;g.stroke()
    }
    const texture=new T.CanvasTexture(a)
    texture.colorSpace=T.SRGBColorSpace
    const mesh=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({
      map:texture,transparent:true,depthWrite:false,toneMapped:false,side:glass?T.DoubleSide:T.FrontSide
    }),capacity)
    mesh.material.forceSinglePass=true
    mesh.name=glass?'Glass cracks':'Hull scars'
    mesh.frustumCulled=false;mesh.renderOrder=2
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.count=0;scene.add(mesh);return mesh
  }
  const soot=decal(false),fracture=decal(true)
  function clear(){marks.length=soot.count=fracture.count=0}
  function hit(e,i,plan,t){
    if(i.broke||!plan[i.i])return
    const [x,z,w,d,h,surface]=plan[i.i]
    const ex=Math.abs(Math.abs(i.x-x)-w*.5),ez=Math.abs(Math.abs(i.z-z)-d*.5)
    const side=ex<ez||ex===ez&&Math.abs(e.x-i.x)>Math.abs(e.z-i.z)
    const glass=surface==='glass'
    const y=i.y??1.45
    const edge=side?d*.5-Math.abs(i.z-z):w*.5-Math.abs(i.x-x)
    const diameter=Math.min(glass?.88:e.weapon===3?.42:.29,2*edge,2*y,2*(h-y))
    if(diameter<.029)return
    const sign=(side?e.x<x:e.z<z)?-1:1
    const offset=sign*(glass?.004:surface==='panel'?.098:.118)
    pose.position.set(i.x+(side?offset:0),y,i.z+(side?0:offset))
    pose.rotation.set(0,side?sign*PI*.5:sign<0?PI:0,17*i.x+7*i.z+3*t,'YXZ')
    pose.scale.setScalar(diameter);pose.updateMatrix()
    if(marks.length===capacity)marks.shift()
    marks.push({panel:i.i,until:t+(glass?12:7),mesh:glass?fracture:soot,matrix:pose.matrix.clone()})
  }
  return {clear,hit,update(f,t){
    if(f.phase==='ready'){clear();return}
    soot.count=fracture.count=0
    for(let n=marks.length-1;n>=0;n--){
      const a=marks[n]
      if(t>a.until||f.broken?.includes(a.panel))marks.splice(n,1)
      else a.mesh.setMatrixAt(a.mesh.count++,a.matrix)
    }
    if(soot.count)soot.instanceMatrix.needsUpdate=true
    if(fracture.count)fracture.instanceMatrix.needsUpdate=true
  }}
}
// A single instanced draw for the lifetime of a breach. Shards leave the
// actual pane along the runner's path and spin to the ground under gravity.
function glassSpray(scene){
  const parts=[],limit=92,face=new T.BufferGeometry()
  face.setAttribute('position',new T.Float32BufferAttribute([-.44,-.54,0,.17,.74,0,.34,-.16,0],3))
  const material=new T.MeshBasicMaterial({side:T.DoubleSide,transparent:true,
    opacity:.73,depthWrite:false,toneMapped:false,forceSinglePass:true})
  const shard=new T.InstancedMesh(face,material,limit)
  shard.instanceMatrix.setUsage(T.DynamicDrawUsage)
  shard.frustumCulled=false;shard.visible=false;scene.add(shard)
  const pos=new T.Object3D(),color=new T.Color()
  return {clear(){parts.length=0;shard.visible=false},burst(f,e,t){
    const pane=covers(f.map)[e.i]
    if(!pane)return
    const [x,z,w,d,h]=pane,vertical=w<d
    const runner=f.players.find(p=>p.id===e.id)
    const aim=(runner?.dir||0)*PI*.5
    const dx=Math.sin(aim),dz=-Math.cos(aim)
    const rand=Math.random,count=f.lowDetail||reduced?16:44
    for(let i=0;i<count;i++){
      const near=i%3!==0
      const v=near?11+8*rand():2+9*rand(),scatter=(rand()-.5)*11
      if(parts.length===limit)parts.shift()
      const px=near?Math.max(x-w*.5,Math.min(x+w*.5,e.x+rand()*1.4-.7)):x+(rand()-.5)*w
      const pz=near?Math.max(z-d*.5,Math.min(z+d*.5,e.z+rand()*1.4-.7)):z+(rand()-.5)*d
      parts.push({x:vertical?x:px,z:vertical?pz:z,
        y:near?1.04+rand()*.85:.16+rand()*(h-.18),vx:dx*v-dz*scatter,vz:dz*v+dx*scatter,
        vy:rand()*6-2,size:.064+rand()*.141,spin:rand()*6,at:t})
    }
  },step(t){
    shard.count=0
    for(let i=parts.length-1;i>=0;i--){
      const p=parts[i],u=t-p.at,y=p.y+u*p.vy-10.8*u*u
      if(y<0||u>.73){parts.splice(i,1);continue}
      pos.position.set(p.x+u*p.vx,y,p.z+u*p.vz)
      const a=p.spin+u*14
      pos.rotation.set(a,a*.53,p.spin-u*9)
      pos.scale.setScalar(p.size*Math.min(1,(.73-u)*7))
      pos.updateMatrix()
      const brightness=.68+.3*Math.cos(a*2)
      shard.setMatrixAt(shard.count,pos.matrix)
      shard.setColorAt(shard.count++,color.setRGB(brightness*.57,brightness,.98))
    }
    shard.visible=shard.count>0
    if(shard.visible)shard.instanceMatrix.needsUpdate=shard.instanceColor.needsUpdate=true
  }}
}
function bursts(scene){
  const scars=impacts(scene)
  const shards=glassSpray(scene)
  const shots=new Map(),traces=[],chips=[]
  const material=new T.MeshBasicMaterial({toneMapped:false})
  const batch=new T.InstancedMesh(new T.BoxGeometry(),material,270)
  const mat=new T.Matrix4(),q=new T.Quaternion(),scale=new V(),color=new T.Color()
  batch.frustumCulled=false
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(batch)
  const stamps=markers(scene)
  function beam(a,b,r,c){
    if(batch.count>=270)return
    dir.subVectors(b,a)
    scale.set(r,r,dir.length())
    q.setFromUnitVectors(forward,dir.normalize())
    mat.compose(a.lerp(b,.5),q,scale)
    batch.setMatrixAt(batch.count,mat);batch.setColorAt(batch.count++,color.set(c))
  }
  function debris(x,y,z,count,c,now){
    for(let i=0;i<count;i++){
      const a=Math.random()*2*PI,b=Math.random()*4+1
      if(chips.length>=154)chips.shift()
      chips.push({x,y,z,vx:Math.cos(a)*b,vy:Math.random()*5,vz:Math.sin(a)*b,c,t:now})
    }
  }
  function clear(){
    batch.count=traces.length=chips.length=0;shots.clear();scars.clear();shards.clear()
    stamps.clear()
  }
  clear()
  return {clear,recoil:(id,t)=>Math.max(0,1-(t-(shots.get(id)??-5))*8),marker:stamps.add,step(f,t,camera){
    stamps.clear()
    batch.count=0
    for(const e of f.events||[]){
      if(e.type==='ko'){
        const down=f.players.find(p=>p.id===e.victim)
        if(down)debris(down.x,(down.eye??1.55)-.49,down.z,32,0xbdeeff,t)
      }
      if(e.type==='breach'){
        if(covers(f.map)[e.i]?.[5]==='glass')shards.burst(f,e,t)
        else debris(e.x,1.44,e.z,28,0xf2ac82,t)
      }
      if(e.type==='explode'&&e.kind!=='smoke'){
        debris(e.x,e.y,e.z,f.lowDetail?21:54,0xff9944,t)
        debris(e.x,e.y,e.z,15,0xffea9d,t)
      }
      if(e.type!=='shot')continue
      if(!e.previewed)shots.set(e.id,t)
      traces.push({...e,t})
      if(traces.length>32)traces.shift()
      for(const i of e.impacts||[]){
        debris(i.x,i.y??1.44,i.z,i.broke?30:7,i.broke?0x87faff:0xffca63,t)
        scars.hit(e,i,covers(f.map),t)
      }
      if(e.hit)debris(e.x2,e.y2??1.44,e.z2,7,0xff7042,t)
    }
    scars.update(f,t);shards.step(t)
    while(chips.length&&chips[0].t<t-.56)chips.shift()
    while(traces.length&&traces[0].t<t-.13)traces.shift()
    for(const e of traces){
      const age=(t-e.t)/.13,own=e.id===f.me.id
      if(own&&!f.me.bike)tmp.set(f.zoom?0:.09,-.11,-.85).applyQuaternion(camera.quaternion).add(camera.position)
      else tmp.set(e.x,(e.y??1.55)-.09,e.z)
      end.set(e.x2,e.y2??1.44,e.z2)
      tmp.lerp(end,age*.85)
      beam(tmp,end,(1-age)*(e.weapon===3?.05:.021),own?0xffdb8f:0xff7249)
    }
    for(const p of chips){
      const d=t-p.t
      tmp.set(p.x+p.vx*d,p.y+p.vy*d-9*d*d,p.z+p.vz*d)
      end.set(tmp.x+p.vx*.022,tmp.y+(p.vy-18*d)*.022,tmp.z+p.vz*.022)
      beam(tmp,end,.041*(1-d/.56),p.c)
    }
    batch.instanceMatrix.needsUpdate=true
    if(batch.instanceColor)batch.instanceColor.needsUpdate=true
  }}
}
