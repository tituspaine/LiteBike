// Orbital arenas use the racing renderer's existing WebGL context.
import * as T from 'three'
import {performer} from './performer.js'
import {covers,equipped} from './ground.js'
import {orbital,sky} from './ground-deck.js'
import {arsenal} from './ground-kit.js'

const PI=Math.PI,V=T.Vector3
const red=0xff1938,white=0xeeffff,orange=0xff7026
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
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
function suit(scene,kit,keep){
  const a=performer(),mount=new T.Group()
  a.group.traverse(o=>{if(o.geometry)keep.add(o.geometry)})
  a.group.add(mount);scene.add(a.group)
  a.group.scale.setScalar(.943)
  let phase=0,velocity=0,last=-1
  return {group:a.group,mount,pose(p,color,t,dt,kick,hero=false){
    const item=kit[p.weapon]||kit[0]
    if(last!==p.weapon){
      mount.clear()
      mount.add(new T.Mesh(item.body,item.material))
      last=p.weapon
    }
    const speed=Math.min(1,(p.speed||0)/5)
    velocity+=(speed-velocity)*(1-Math.exp(-dt*14))
    phase+=dt*(6+velocity*7.4)
    const step=Math.cos(phase*2)*velocity,breath=Math.sin(2.1*t)*.008
    const pitch=p.pitch||0,reload=p.reload>0
    mount.position.set(hero?.22:.13,1.537+breath+pitch*.24-.033*step-(hero?.074:0),-.408+.05*kick)
    mount.rotation.set(pitch+kick*.109-(hero?.192:0)+(reload?.43:0),hero?.96:.04,(hero?.15:0)+(reload?.64:0),'YXZ')
    a.groundPose(color,phase,velocity,t,pitch,mount,item.support,p.side||0,hero)
    this.group.position.set(p.x,0,p.z)
    this.group.rotation.y=hero?-.37+Math.sin(t*.38)*.1:-PI*.5*p.dir
  }}
}
export class GroundArt {
  constructor(renderer){
    this.renderer=renderer
    this.camera=new T.PerspectiveCamera(62,1,.044,520)
    this.scene=new T.Scene()
    this.skies=sky(this.scene)
    this.keep=new Set()
    this.kit=arsenal()
    for(const k of this.kit){this.keep.add(k.body);this.keep.add(k.material)}
    this.actors=[]
    this.fp=new T.Scene();this.lens=new T.PerspectiveCamera(59,1,.015,12)
    this.mount=new T.Group();this.fp.add(this.mount)
    this.guns=this.kit.map(k=>{const g=new T.Mesh(k.full,k.material);g.visible=false;this.mount.add(g);return g})
    this.kick=this.gait=this.ads=this.lower=0
    this.pilot=suit(this.scene,this.kit,this.keep)
    this.fx=bursts(this.scene)
    this.flash=puff(this.fp)
    this.stage=-1
  }
  view(){
    this.renderer.getSize(size)
    this.camera.aspect=this.lens.aspect=size.x/size.y
    return this.camera
  }
  dock(t,weapon=0){
    if(reduced)t=0
    const c=this.view(),wide=c.aspect>1
    for(const a of this.actors)a.group.visible=false
    if(this.deck)this.deck.group.visible=false
    this.fx.clear()
    this.pilot.group.visible=true
    this.pilot.pose({x:0,z:0,weapon},orange,t,.016,0,true)
    c.position.set(-.4,1.26,-2.32);c.lookAt(0,wide?1.355:1.175,0)
    c.fov=wide?34:58;c.updateProjectionMatrix()
    c.projectionMatrix.elements[8]=wide?-.4:0
    c.projectionMatrix.elements[9]=wide?0:-.265
    this.skies(0,t,true);this.renderer.render(this.scene,c)
  }
  draw(f,dt,t){
    const c=this.view(),m=f.me,r=this.renderer
    this.pilot.group.visible=false
    if(this.stage!==f.map){
      if(this.deck){this.scene.remove(this.deck.group);discard(this.deck.group)}
      this.deck=orbital(covers(f.map),f.map)
      this.scene.add(this.deck.group)
      this.stage=f.map;this.fx.clear()
    }
    this.deck.group.visible=true
    this.deck.update(f,t)
    this.skies(f.map,t,false)
    this.kick*=Math.exp(-dt*17)
    this.ads+=(Number(!!f.zoom)-this.ads)*(1-Math.exp(-dt*21))
    const ads=this.ads,zoomed=f.zoom&&m.weapon===3,idx=m.weapon||0,item=this.kit[idx]
    const move=reduced?0:f.moving||0
    this.gait+=dt*move*12
    const bob=Math.sin(this.gait),rise=Math.cos(this.gait*2)
    c.position.set(m.x,m.dead?.53:1.55,m.z)
    c.rotation.set(f.pitch||0,-m.dir*PI*.5,0,'YXZ')
    c.fov=62-ads*(idx===3?44:22)
    c.updateProjectionMatrix();c.updateMatrixWorld()
    this.fx.step(f,t,c)
    let count=0
    for(const p of f.players){
      if(p.id===m.id||p.dead)continue
      const a=this.actors[count]??(this.actors[count]=suit(this.scene,this.kit,this.keep))
      count++
      a.group.visible=true
      const same=m.team&&m.team===p.team
      const recoil=this.fx.recoil(p.id,t)
      a.pose(p,same?white:red,t,dt,recoil)
      this.fx.marker(p,same,recoil)
    }
    for(;count<this.actors.length;count++)this.actors[count].group.visible=false
    this.kick=Math.max(this.kick,this.fx.recoil(m.id,t))
    r.render(this.scene,c)
    if(m.dead||zoomed)return
    // Separate near-field pass prevents walls clipping through the receiver.
    // Dip on swap, bring the magwell into view and seat the new cell.
    if(idx!==this.selected){
      this.selected=idx
      this.lower=reduced?0:1
    }
    const cycle=1-Math.min(1,(m.reload||0)/equipped(idx,m.mod).reload)
    this.lower*=Math.exp(-dt*11)
    const hip=1-ads,load=m.reload>0?Math.min(1,cycle*7,m.reload*4):0
    const seat=load*Math.sin(PI*cycle*3)
    const drop=idx===3?.051:0
    const impulse=this.kick*(reduced?.18:1)
    for(let i=0;i<this.guns.length;i++)this.guns[i].visible=i===idx
    const sway=move*hip
    this.mount.position.set((.174+.012*bob*move)*hip-.053*load,
      -.184+ads*(idx===4?.109:.072)-drop*hip+.009*rise*sway+.004*Math.sin(2*t)*hip+.019*impulse-.096*load-.021*seat-.117*this.lower,-.31-.044*ads+.044*impulse+.015*seat)
    this.mount.rotation.set(.035*hip+.05*impulse+.31*load-.32*this.lower,.175*hip+.11*load,-.028*hip+.017*bob*sway+.86*load+.092*seat,'YXZ')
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
    for(const k of this.kit)k.body.dispose()
    this.kit[0].material.dispose()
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
function bursts(scene){
  const scars=impacts(scene)
  const shots=new Map(),traces=[],chips=[]
  const material=new T.MeshBasicMaterial({toneMapped:false})
  const batch=new T.InstancedMesh(new T.BoxGeometry(),material,270)
  const mat=new T.Matrix4(),q=new T.Quaternion(),scale=new V(),color=new T.Color()
  batch.frustumCulled=false
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(batch)
  const stamps=[]
  for(let j=0;j<5;j++){
    const stamp=new T.Group();scene.add(stamp)
    const marker=new T.Mesh(new T.OctahedronGeometry(.108),
      new T.MeshBasicMaterial({toneMapped:false}))
    marker.position.y=2.19;stamp.add(marker)
    const friendly=new T.Mesh(new T.SphereGeometry(.092,10,6),marker.material)
    friendly.position.y=2.19;stamp.add(friendly)
    const foot=new T.Mesh(new T.RingGeometry(.439,.493,24),marker.material)
    foot.rotation.x=-PI/2;foot.position.y=.014;stamp.add(foot)
    const shadow=new T.Mesh(new T.CircleGeometry(.5,16),new T.MeshBasicMaterial({color:0x080b14,transparent:true,opacity:.6}))
    shadow.rotation.x=-PI/2;shadow.position.y=.01;stamp.add(shadow)
    const flash=puff(stamp)
    stamps.push({stamp,marker,flash,friendly})
  }
  let n=0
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
    batch.count=n=traces.length=chips.length=0;shots.clear();scars.clear()
    for(const s of stamps)s.stamp.visible=false
  }
  clear()
  return {clear,recoil:(id,t)=>Math.max(0,1-(t-(shots.get(id)??-5))*8),marker(p,ally,recoil){
    if(n===stamps.length)return
    const {stamp,marker,flash,friendly}=stamps[n++]
    stamp.position.set(p.x,0,p.z);stamp.rotation.y=-p.dir*PI*.5;stamp.visible=true
    marker.visible=!ally;friendly.visible=!!ally
    marker.material.color.set(ally?white:red)
    marker.scale.setScalar(p.shield>0?1.4:1)
    flash.visible=recoil>.15
    if(flash.visible){flash.scale.setScalar(.98*recoil);flash.position.set(.1,1.49,-1)}
  },step(f,t,camera){
    for(const s of stamps)s.stamp.visible=false
    batch.count=n=0
    for(const e of f.events||[]){
      if(e.type==='ko'){
        const down=f.players.find(p=>p.id===e.victim)
        if(down)debris(down.x,1.06,down.z,32,0xbdeeff,t)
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
    scars.update(f,t)
    while(chips.length&&chips[0].t<t-.56)chips.shift()
    while(traces.length&&traces[0].t<t-.13)traces.shift()
    for(const e of traces){
      const age=(t-e.t)/.13,own=e.id===f.me.id
      if(own)tmp.set(f.zoom?0:.09,-.11,-.85).applyQuaternion(camera.quaternion).add(camera.position)
      else tmp.set(e.x,1.46,e.z)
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
