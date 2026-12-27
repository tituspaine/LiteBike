import * as T from 'three'
import {objectives} from './objective.js'
import {makeBike} from './bike.js'
import {makeWorld} from './world.js'

export const COLORS=['#c2ff36','#27f1ff','#578aff','#b879ff','#ff419c','#ff833b']
const PI=Math.PI, tau=PI*2, cap=T.MathUtils.clamp, V=T.Vector3
const paints=COLORS.map(c=>new T.Color(c).convertLinearToSRGB())
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
const cheap=matchMedia('(pointer:coarse)').matches
const layer=document.querySelector('#overlay'), ctx=layer.getContext('2d')
function fit(c,canvas,w,h,scale) {
  canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);c.setTransform(scale,0,0,scale,0,0)
}
// The whole visible trail field uses two dynamic buffers, one draw for glass
// and one for the light it casts on the floor. No objects per corner.
function ribbons(scene,ground){
  const n=4096, pos=new Float32Array(n*12), attrib=new Float32Array(n*16), index=new Uint16Array(n*6), local=new Float32Array(n*8)
  for(let i=0;i<n;i++){
    const j=i*4; index.set([j,j+1,j+2,j+2,j+1,j+3],i*6)
    local.set([0,0,1,0,0,1,1,1],8*i)
  }
  const geometry=new T.BufferGeometry(), p=new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage), a=new T.BufferAttribute(attrib,4).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position',p);geometry.setAttribute('paint',a);geometry.setAttribute('uv',new T.BufferAttribute(local,2));geometry.setIndex(new T.BufferAttribute(index,1))
  const mat=new T.ShaderMaterial({uniforms:{clock:{value:0}},depthWrite:false,side:T.DoubleSide,transparent:true,blending:T.AdditiveBlending,
    vertexShader:`attribute vec4 paint;varying vec4 tint;varying vec3 v;
    void main(){vec4 mv=modelViewMatrix*vec4(position,1.);
    v=vec3(uv.y,position.x+position.z,-mv.z);tint=paint;gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`uniform float clock;varying vec4 tint;varying vec3 v;
    void main(){float f=tint.a*(1.-smoothstep(80.,290.,v.z));
    ${ground?`float t=1.-abs(v.x*2.-1.); gl_FragColor=vec4(tint.rgb,f*.58*t*t*t);`:`
    float rim=pow(abs(v.x*2.-1.),9.);
    float scan=.055*step(.6,sin(v.x*103.));float spark=pow(max(0.,sin(v.y*.53-clock*7.)),18.);
    vec3 col=tint.rgb*(.52+.32*v.x+.28*spark+scan)+rim*.65;
    gl_FragColor=vec4(col,f*(.61+rim*.39));`}
    }`})
  mat.forceSinglePass=true
  const mesh=new T.Mesh(geometry,mat);mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh)
  function fill(frame,clock) {
    mesh.visible=!!frame
    if (!frame) return
    mat.uniforms.clock.value=clock
    let count=0
    for(const r of frame.trails){
      const {x,z,life}=r
      let {x2,z2}=r
      // Start the visible energy wall at the rear emitter. The simulation
      // still tests every cell of the trail, even those beneath the bike.
      if(r.id===frame.me.id && x2===frame.me.x && z2===frame.me.z){
        if(Math.abs(x2-x)+Math.abs(z2-z)<=1.9)continue
        x2-=Math.sign(x2-x)*1.9;z2-=Math.sign(z2-z)*1.9
      }
      if(Math.abs((x+x2)/2-frame.me.x)>290+Math.abs(x-x2)/2|| Math.abs((z+z2)/2-frame.me.z)>290+Math.abs(z-z2)/2) continue
      if(count===n)break
      const i=count*12,j=count*16, dx=ground&&z!==z2?2.1:0,dz=ground&&x!==x2?2.1:0,h=ground?.022:1.65
      pos.set([x-dx,.022,z-dz,x2-dx,.022,z2-dz,x+dx,h,z+dz,x2+dx,h,z2+dz],i)
      const c=paints[r.color];for(let k=j;k<j+16;k+=4){attrib[k]=c.r;attrib[k+1]=c.g;attrib[k+2]=c.b;attrib[k+3]=life}
      count++
    }
    geometry.setDrawRange(0,count*6);p.clearUpdateRanges();a.clearUpdateRanges()
    if(count){p.addUpdateRange(0,count*12);a.addUpdateRange(0,count*16);p.needsUpdate=a.needsUpdate=true}
  }
  return fill
}
function shadow(){
  const c=document.createElement('canvas');c.width=c.height=128
  const g=c.getContext('2d'),rad=g.createRadialGradient(64,64,0,64,64,64)
  rad.addColorStop(0,'#000000ed');rad.addColorStop(.57,'#0000009c');rad.addColorStop(1,'#0000')
  g.fillStyle=rad;g.fillRect(0,0,128,128)
  const mesh=new T.Mesh(new T.PlaneGeometry(2.9,5.8),new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false}))
  mesh.rotation.x=-PI/2;mesh.position.y=.018
  return mesh
}
const tmp=new V()
export class Display{
  constructor(root,color){
    const renderer=this.renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'})
    root.appendChild(renderer.domElement)
    renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1
    renderer.shadowMap.enabled=!cheap;renderer.shadowMap.type=T.PCFShadowMap
    const scene=this.scene=new T.Scene()
    this.camera=new T.PerspectiveCamera(32,1,.09,2000)
    this.world=makeWorld(scene,renderer);this.objectives=objectives(scene)
    const bike=this.bike=makeBike(COLORS[color])
    this.cycle=new T.Group()
    this.cycle.add(bike,shadow());scene.add(this.cycle)
    this.world.reflect(bike)
    this.walls=ribbons(scene,false);this.glow=ribbons(scene,true)
    this.pool=[];this.debris=[];this.boost=0;this.shake=0;this.quality='Auto';this.limit=cheap?1.45:1.55
    this.track=false;this.tactical=false;this.resize()
  }
  resize(){
    const w=this.w=innerWidth,h=this.h=innerHeight
    this.camera.aspect=w/h
    const ratio=Math.min(devicePixelRatio,this.limit,Math.sqrt((cheap?1400000:3000000)/(w*h)))
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(w,h,false)
    fit(ctx,layer,w,h,Math.min(devicePixelRatio,1.6))
  }
  setQuality(q){
    this.quality=q;this.limit=q==='High'?2:q==='Low'?.8:(cheap?1.45:1.55)
    this.renderer.shadowMap.enabled=q==='High'||q==='Auto'&&!cheap;this.resize()
  }
  tint(color){this.bike.userData.tint(COLORS[color])}
  dock(time){
    const {camera:c,cycle,bike}=this,ratio=this.w/this.h,mobile=ratio<=1
    const shift=mobile?0:(reduced?0:Math.sin(time*.24)*.13)
    cycle.position.set(0,0,0);cycle.rotation.set(0,0,0);bike.rotation.set(0,0,0)
    if(mobile){
      c.position.set(-7.4,2.15,-3.9)
      c.fov=2*Math.atan(.277/ratio)*180/PI
      c.fov=Math.max(c.fov,37)
    }else{
      c.position.set(-6.48+shift,2.1,-3.8-shift)
      c.fov=Math.max(25,2*Math.atan(.493/ratio)*180/PI)
    }
    c.up.set(0,1,0);c.lookAt(0,.94,0);c.updateProjectionMatrix()
    c.projectionMatrix.elements[8]=mobile?0:-.395
    c.projectionMatrix.elements[9]=mobile?-.226:.088
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
    if(this.track){
      this.track=false;this.walls(null);this.glow(null)
      for(const b of this.pool)b.visible=false
      this.debris.length=0;this.boost=0;this.shake=0
    }
  }
  race(f,dt,t){
    const {me:m}=f,{camera:c,cycle,bike,w,h}=this
    const dir=-m.dir*PI/2, jump=!this.track||this.deaths!==m.deaths||Math.hypot(cycle.position.x-m.x,cycle.position.z-m.z)>32
    this.track=true;this.deaths=m.deaths
    if(jump){this.angle=dir;this.shake=0}
    let delta=Math.atan2(Math.sin(dir-this.angle),Math.cos(dir-this.angle))
    this.angle+=delta*(1-Math.exp(-dt*(reduced?80:19)))
    this.boost+=((m.boost>0?1:0)-this.boost)*(1-Math.exp(-dt*10))
    this.shake*=Math.exp(-dt*8)
    cycle.position.set(m.x,0,m.z);cycle.rotation.y=dir
    bike.rotation.z=reduced?0:cap(delta*.27,-.42,.42)
    bike.userData.update?.(dt,m.speed,t)
    const rush=m.speed/(m.boost>0?2:1)>45?1:0, back=7.9+this.boost*1.65+rush*.9
    c.up.set(0,1,0)
    if(this.tactical){
      c.position.set(m.x,62,m.z+.001);c.lookAt(m.x,0,m.z)
      c.fov=74
    }else{
      const s=Math.sin(this.angle),u=Math.cos(this.angle)
      c.position.set(m.x+s*back,4.6+rush*1.45+this.shake*Math.random(),m.z+u*back)
      c.lookAt(m.x-3.9*s,.82,m.z-3.9*u)
      if(!reduced)c.rotateZ(-delta*.047)
      c.fov=(w<h?78:61+rush*8)+this.boost*(reduced?2:10)
    }
    c.updateProjectionMatrix();c.updateMatrixWorld()
    this.walls(f,t);this.glow(f,t)
    let j=0
    const near=[]
    for(const p of f.players){
      if(p===m)continue
      const d=(p.x-m.x)**2+(p.z-m.z)**2
      if(d>230**2)continue
      tmp.set(p.x,2.65,p.z).project(c)
      if(tmp.z>1||tmp.z<0||Math.abs(tmp.x)>1.5||Math.abs(tmp.y)>1.3)continue
      near.push({p,d,x:(tmp.x+1)*w/2,y:(1-tmp.y)*h/2})
    }
    near.sort((a,b)=>a.d-b.d)
    ctx.textAlign='center';ctx.font='bold 12px Ox, sans-serif';ctx.textBaseline='middle'
    for (const {p,d,x,y} of near){
      if(j>=(cheap?14:24))break
      let b=this.pool[j]
      if(!b){b=makeBike(COLORS[p.color],false);this.pool[j]=b;this.scene.add(b)}
      b.userData.configure?.(p.model,p.kit)
      b.visible=true;b.position.set(p.x,0,p.z);b.rotation.y=-p.dir*PI/2
      if(b.userData.paint!==p.color){b.userData.paint=p.color;b.userData.tint(COLORS[p.color])}
      j++
      if(d>115**2||j>6)continue
      const label=(p.id===f.rival?.id?'RIVAL · ':p.team?p.team===m.team?'ALLY · ':'FOE · ':'')+p.name+(p.bot?' · AI':'')
      const width=ctx.measureText(label).width+14
      ctx.fillStyle='#0c0b1ccc';ctx.fillRect(x-width/2,y-11,width,20);ctx.fillStyle=COLORS[p.color];ctx.fillRect(x-width/2,y+8,width,2)
      ctx.fillStyle='#fff';ctx.fillText(label,x,y)
    }
    for(;j<this.pool.length;j++)this.pool[j].visible=false
    for(const e of f.events){
      if(e.type!=='crash')continue
      if(e.id===m.id){if(!reduced)this.shake=.42;continue}
      if(Math.hypot(e.x-m.x,e.z-m.z)>100||this.debris.length>120||reduced)continue
      for(let k=0;k<24;k++)this.debris.push({x:e.x,y:1.3,z:e.z,vx:(Math.random()-.5)*20,vy:Math.random()*12,vz:(Math.random()-.5)*20,life:.65,c:COLORS[e.color]})
    }
    ctx.lineWidth=2
    for(let i=this.debris.length-1;i>=0;i--){
      const a=this.debris[i];a.life-=dt
      if(a.life<=0){this.debris.splice(i,1);continue}
      tmp.set(a.x,a.y,a.z).project(c)
      a.x+=a.vx*dt;a.z+=a.vz*dt;a.y+=a.vy*dt;a.vy-=25*dt
      if(tmp.z>1||tmp.z<0)continue
      ctx.beginPath();ctx.moveTo((1+tmp.x)*w/2,(1-tmp.y)*h/2);tmp.set(a.x,a.y,a.z).project(c)
      ctx.lineTo((1+tmp.x)*w/2,(1-tmp.y)*h/2);ctx.strokeStyle=a.c;ctx.stroke()
    }
    if(this.boost>.12&&!reduced){
      ctx.strokeStyle='rgba(220,247,255,'+this.boost*.4+')';ctx.lineWidth=1.25
      for(let i=0;i<48;i++){
        const a=8.36*i, r=(i*.31+t*2.2)%1*.32+.32, x=Math.cos(a)*w,y=Math.sin(a)*h
        ctx.beginPath();ctx.moveTo(w/2+x*r,h/2+y*r);ctx.lineTo(w/2+x*(r+.08),h/2+y*(r+.08));ctx.stroke()
      }
    }
  }
  draw(f,dt,t){
    ctx.clearRect(0,0,this.w,this.h)
    if(f?.me)this.race(f,dt,t);else this.dock(t)
    if(!f?.me)this.bike.userData.update?.(dt,0,t)
    this.objectives(f,t)
    this.camera.updateMatrixWorld()
    this.world.update(this.camera,t,f?.size||256,!f?.me)
    this.renderer.render(this.scene,this.camera)
  }
}
