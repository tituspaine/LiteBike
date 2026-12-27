import {bearing,wrap,dx as vx,dz as vz} from './heading.js'
import * as T from 'three'
import {effects} from './effects.js'
import {objectives} from './objective.js'
import {makeBike} from './bike.js'
import {Turntable} from './showroom.js'
import {makeWorld} from './world.js'

export const COLORS=['#c2ff36','#27f1ff','#578aff','#b879ff','#ff419c','#ff833b']
const PI=Math.PI, tau=PI*2, cap=T.MathUtils.clamp, V=T.Vector3
const paints=COLORS.map(c=>new T.Color(c).convertLinearToSRGB())
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
const cheap=navigator.maxTouchPoints>1||matchMedia('(pointer:coarse)').matches
const layer=document.querySelector('#overlay'), ctx=layer.getContext('2d')
function fit(c,canvas,w,h,scale) {
  canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);c.setTransform(scale,0,0,scale,0,0)
}
// Every run of occupied cells becomes one instanced prism. The deck glow and
// fence share a single uploaded buffer, even for long rounds with many turns.
function fences(scene){
  const capacity=24576, data=new Float32Array(capacity*8)
  const runs=new T.InstancedInterleavedBuffer(data,8).setUsage(T.DynamicDrawUsage)
  const endpoints=new T.InterleavedBufferAttribute(runs,4,0)
  const color=new T.InterleavedBufferAttribute(runs,4,4)
  const uniforms={clock:{value:0},player:{value:new T.Vector2()},overhead:{value:0}}
  function build(glow){
    const geo=new T.InstancedBufferGeometry(), p=[], index=[]
    function face(a,b,c,d){
      const j=p.length/3
      p.push(...a,...b,...c,...d)
      index.push(j,j+1,j+2,j+2,j+1,j+3)
    }
    if(glow){
      face([0,0,-1],[1,0,-1],[0,0,1],[1,0,1])
    }else{
      for(const side of [-1,1])face([0,0,side],[1,0,side],[0,1,side],[1,1,side])
      face([0,1,-1],[1,1,-1],[0,1,1],[1,1,1])
      for(const end of [0,1])face([end,0,-1],[end,0,1],[end,1,-1],[end,1,1])
    }
    geo.setIndex(index)
    geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
    geo.setAttribute('segment',endpoints)
    geo.setAttribute('paint',color)
    const mat=new T.ShaderMaterial({
      uniforms,depthWrite:!glow,side:T.DoubleSide,transparent:true,
      blending:glow?T.AdditiveBlending:T.NormalBlending,
      vertexShader:`
        attribute vec4 segment,paint;
        varying vec4 tint,v;
        varying vec2 world;
        uniform float overhead;
        void main(){
          vec2 delta=segment.zw-segment.xy;
          vec2 axis=normalize(delta);
          vec2 perp=vec2(-axis.y,axis.x);
          float halfWidth=${glow?'2.0':'mix(.115,.31,overhead)'};
          world=mix(segment.xy,segment.zw,position.x) + perp*position.z*halfWidth
            + axis*(position.x-.5)*.052;
          vec4 mv=viewMatrix*vec4(world.x,.027+position.y*1.88,world.y,1.);
          v=vec4(dot(world,axis),position.y,position.z,-mv.z);
          tint=paint;
          gl_Position=projectionMatrix*mv;
        }`,
      fragmentShader:`
        uniform float clock,overhead;
        uniform vec2 player;
        varying vec4 tint,v;
        varying vec2 world;
        void main(){
          float own=tint.a;
          vec3 c=tint.rgb;
          float u=v.x;
          float y=v.y;
          float across=abs(v.z);
          float dist=v.w;
          ${glow?`
          // Bloom falls across the floor in two soft bands.
          float glow=1.-across;
          float reflection=.33+.1*sin(u*.7-clock*3.7)+.07*sin(across*100.+u*1.7);
          gl_FragColor=vec4(c,reflection*glow*glow*(1.-smoothstep(26.,99.,dist)));
          `:`
          float proximity=1.-smoothstep(20.,82.,dist);
          float dash=1.-smoothstep(.54,.60,fract(u*.48-clock*.39));
          float trim=1.-smoothstep(.024,.063,abs(y-.78));
          float glow=pow(abs(2.*y-1.),5.);
          float edge=1.-smoothstep(.02,.047,min(y,1.-y));
          float flare=pow(max(0.,sin(u*.92-clock*4.8)),14.);
          float line=.063*step(.74,fract(y*24.));
          float danger=step(.64,fract(u*.87-y*.8))*step(.22,y)*step(y,.48);
          vec3 body=c*(.43+.23*y+.39*glow+line+flare*.18);
          body+=mix(c*trim*.31+vec3(.98,.43,.18)*danger*.46,vec3(.84)*trim*dash,own)*proximity;
          body+=mix(vec3(.5,.38,.33),vec3(.66),own)*edge;
          if(y>.999) {
            float inner=1.-smoothstep(.3,.65,across);
            body=c*(.9+.13*flare)+vec3(mix(.37,.74*dash,own))*inner;
          }
          body=mix(body,vec3(.15,.10,.27),smoothstep(62.,340.,dist)*.6);
          // Reveal the rider if an existing barrier sweeps between it and
          // the chase camera during a corner. Forward hazards stay solid.
          vec2 back=cameraPosition.xz-player;
          back/=max(.001,length(back));
          vec2 rel=world-player;
          float aft=dot(back,rel);
          float behind=smoothstep(.1,1.7,aft);
          float sight=1.-smoothstep(.60,1.75,abs(dot(rel,vec2(-back.y,back.x))));
          float fade=(1.-overhead)*behind*sight;
          // Taper the wall down to the active rear emitter. Keep the wheel
          // and the line of sight clear while the camera swings into place.
          float drop=own*fade;
          float height=mix(1.,.39,drop);
          if(y>height+.002)discard;
          body+=vec3(.4)*drop*step(height-.02,y);
          gl_FragColor=vec4(body,(.87+.095*edge)*mix(1.,mix(.09,.64,own),fade));
          `}
        }`
    })
    mat.forceSinglePass=true
    const obj=new T.Mesh(geo,mat)
    obj.frustumCulled=false
    obj.visible=false
    obj.renderOrder=glow?-3:0
    scene.add(obj)
    return obj
  }
  const wall=build(false), light=build(true)
  const active=new Map()
  return (f,t,overhead)=>{
    wall.visible=light.visible=!!f
    if(!f)return
    uniforms.clock.value=reduced?0:t
    uniforms.overhead.value=overhead?1:0
    uniforms.player.value.set(f.me.x,f.me.z)
    active.clear()
    for(const b of f.players)if(!b.dead&&!b.out)active.set(b.id,1.9)
    let k=0
    // Walk from the tail backwards. A turn can consist of several short
    // chords within the bike itself. Trim one bike length across all of them.
    for(let j=f.trails.length-1;j>=0;j--){
      const r=f.trails[j]
      const {x,z}=r
      let {x2,z2}=r
      const gap=active.get(r.id)
      if(gap){
        const distance=Math.hypot(x2-x,z2-z)
        if(distance<=gap){active.set(r.id,gap-distance);continue}
        x2-=(x2-x)*gap/distance;z2-=(z2-z)*gap/distance
        active.delete(r.id)
      }
      if(x===x2&&z===z2)continue
      if(k===data.length)break
      const c=paints[r.color]
      data[k++]=x;data[k++]=z;data[k++]=x2;data[k++]=z2
      data[k++]=c.r;data[k++]=c.g;data[k++]=c.b;data[k++]=r.id===f.me.id?1:0
    }
    wall.geometry.instanceCount=light.geometry.instanceCount=k/8
    runs.clearUpdateRanges()
    if(k){runs.addUpdateRange(0,k);runs.needsUpdate=true}
  }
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
    const renderer=this.renderer=new T.WebGLRenderer({antialias:!cheap,stencil:false,alpha:false,powerPreference:'high-performance'})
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
    this.walls=fences(scene);this.effects=effects(scene,COLORS)
    this.pool=[];this.debris=[];this.boost=0;this.shake=0;this.quality='Auto';this.limit=cheap?1.55:1.65
    this.track=false;this.tactical=false;this.small=cheap
    this.ceiling=cheap?1.55:1.65
    this.table=new Turntable(reduced);this.showing=true
    this.labels=[];this.resize()
  }
  inLobby(showing){
    if(this.showing===showing)return
    this.showing=showing
    if(!showing){
      this.bike.userData.showroom?.(false)
      this.bike.userData.race(this.quality==='Low'||this.quality==='Auto'&&this.limit<1.19)
    }else{
      this.bike.userData.race(false)
      this.bike.userData.showroom?.(true)
      this.world.reflect(this.bike)
    }
    this.resize()
  }
  resize(){
    const w=this.w=innerWidth,h=this.h=innerHeight
    this.camera.aspect=w/h
    // The turntable gets its own pixel budget. Entering a race immediately
    // restores the adaptive limit, including the last automatic reduction.
    const ratio=this.showing?
      Math.min(Math.max(cheap?2.25:1.35,devicePixelRatio),cheap?3:2,Math.sqrt((cheap?2600000:4800000)/(w*h))):
      Math.min(devicePixelRatio,this.limit,Math.sqrt((cheap?1400000:3000000)/(w*h)))
    if(this.drawW!==w||this.drawH!==h||ratio!==this.ratio){
      this.renderer.setDrawingBufferSize(w,h,ratio)
      this.ratio=ratio;this.drawW=w;this.drawH=h
    }
    if(this.layerW!==w||this.layerH!==h){
      fit(ctx,layer,w,h,Math.min(devicePixelRatio,cheap?1.25:1.6))
      this.layerW=w;this.layerH=h
    }
  }
  setQuality(q){
    this.quality=q;this.limit=q==='High'?2:q==='Low'?.85:this.ceiling
    this.renderer.shadowMap.enabled=!cheap&&q!=='Low';this.resize()
  }
  tint(color){this.bike.userData.tint(COLORS[color])}
  // Snapshot the three actual podium builds once. Reuse the race context
  // and the same mesh buffers, even when the rider is in tactical view.
  portrait(canvas,entry){
    const r=this.renderer
    if(!this.studio){
      const scene=new T.Scene(),bike=makeBike('#fff',false)
      const camera=new T.OrthographicCamera(-2.35,2.35,1.175,-1.175,.1,50)
      camera.position.set(-8,2.65,-4.65);camera.lookAt(0,.98,0)
      scene.add(bike)
      this.studio={scene,bike,camera}
    }
    const {scene,bike,camera}=this.studio
    bike.userData.configure(entry.model,entry.kit)
    bike.userData.tint(COLORS[entry.color])
    const viewport=r.getViewport(new T.Vector4()),color=r.getClearColor(new T.Color()),alpha=r.getClearAlpha()
    const h=Math.floor(Math.min(320/this.ratio,this.h,this.w*.5))
    try{
      r.setViewport(0,0,h*2,h)
      r.setClearColor(0,1)
      r.render(scene,camera)
      canvas.width=Math.round(2*h*this.ratio);canvas.height=Math.round(h*this.ratio)
      const art=canvas.getContext('2d',{willReadFrequently:true})
      art.drawImage(r.domElement,0,r.domElement.height-canvas.height,canvas.width,canvas.height,0,0,canvas.width,canvas.height)
      // Strip just the black studio background. The riding context stays
      // opaque so we never pay a transparency cost during live play.
      const pixels=art.getImageData(0,0,canvas.width,canvas.height),rgba=pixels.data
      for(let i=0;i<rgba.length;i+=4)if(!(rgba[i]|rgba[i+1]|rgba[i+2]))rgba[i+3]=0
      art.putImageData(pixels,0,0)
    }finally{
      r.setViewport(viewport);r.setClearColor(color,alpha)
    }
  }
  dock(time){
    const {camera:c,cycle,bike}=this,ratio=this.w/this.h,mobile=ratio<=1
    const table=this.table,large=table.inspect
    table.step(time*1000)
    cycle.position.set(0,0,0);cycle.rotation.set(0,table.yaw,0);bike.rotation.set(0,0,0);bike.position.y=0
    const angle=.53,range=mobile?8.7:7.72,tilt=table.pitch
    const horiz=range*Math.cos(tilt)
    c.position.set(-Math.cos(angle)*horiz,.974+Math.sin(tilt)*range,-Math.sin(angle)*horiz)
    const side=Math.abs(Math.cos(angle+table.yaw))
    const vertical=Math.sin(tilt)
    const height=Math.max(1.82,1.63+vertical*(1.44-1.02*side))
    const spread=large?Math.max(2.62/ratio,height)/table.zoom:mobile?
      Math.max(2.44/ratio,2.95):Math.max((4.44+side*.54)/ratio,height*(this.h<=380?1.07:1))
    c.fov=2*Math.atan(spread/range)*180/PI
    c.up.set(0,1,0);c.lookAt(0,.974,0);c.updateProjectionMatrix()
    c.projectionMatrix.elements[8]=large||mobile?0:-.397
    c.projectionMatrix.elements[9]=large?-.035:mobile?-.234:.035
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
    if(this.track){
      this.track=false;this.walls(null);cycle.visible=true;this.knockedOut=false
      for(const b of this.pool)b.visible=false
      this.debris.length=0;this.boost=0;this.shake=0
    }
  }
  // A touch stick is relative to the camera. For a mouse, project the
  // pointer through the camera onto the plane of the weapon muzzle.
  aimAt(m,x,y,d){
    if(d!=null)return wrap((this.tactical?0:-this.angle*2/PI)+d)
    const c=this.camera
    tmp.set(2*x/this.w-1,1-2*y/this.h,.5).unproject(c).sub(c.position).normalize()
    const length=Math.min(500,(c.position.y-1.15)/Math.max(.001,-tmp.y))
    return bearing(c.position.x+tmp.x*length-m.x,c.position.z+tmp.z*length-m.z)
  }
  race(f,dt,t){
    const {me:m}=f,{camera:c,cycle,bike,w,h}=this
    this.bike.userData.race(this.quality==='Low'||this.quality==='Auto'&&this.limit<1.19)
    const inactive=!!(m.dead||m.out)
    const hold=inactive&&this.track
    const dir=-m.dir*PI/2, jump=!this.track||this.knockedOut||this.deaths!==m.deaths||Math.hypot(cycle.position.x-m.x,cycle.position.z-m.z)>32
    this.track=true;this.deaths=m.deaths
    this.knockedOut=inactive
    cycle.visible=!inactive
    if(!hold){
      if(jump){this.angle=dir;this.shake=0;this.boost=0;this.bank=0}
      let delta=Math.atan2(Math.sin(dir-this.angle),Math.cos(dir-this.angle))
      this.angle+=delta*(1-Math.exp(-dt*(reduced?100:28)))
      this.boost+=((m.boost>0?1:0)-this.boost)*(1-Math.exp(-dt*10))
      this.shake*=Math.exp(-dt*8)
      cycle.position.set(m.x,0,m.z);cycle.rotation.y=dir-Math.sin(dir-this.angle)*.43
      const bank=cap(delta*.25-.44*(m.steering||0),-.50,.50)
      this.bank+=(bank-this.bank)*(1-Math.exp(-dt*14))
      bike.rotation.z=reduced?0:this.bank
      bike.position.y=reduced?0:.072*Math.abs(this.bank)
      bike.userData.update?.(dt,m.speed,t)
      const rush=m.speed/(m.boost>0?2:1)>45?1:0
      const wide=cap((w/h-1.6)*1.6,0,1)
      const back=7.27-.48*wide+this.boost*1.14+rush*.93
      c.up.set(0,1,0)
      if(this.tactical){
        c.position.set(m.x,62,m.z+.001);c.lookAt(m.x,0,m.z)
        c.fov=74
      }else{
        const s=Math.sin(this.angle),u=Math.cos(this.angle)
        c.position.set(m.x+s*back,4.02-.45*wide+rush*1.22+this.shake*Math.random(),m.z+u*back)
        c.lookAt(m.x-4.65*s,.91,m.z-4.65*u)
        if(!reduced)c.rotateZ(-delta*.028)
        c.fov=(w<h?77:59-3*wide+rush*6)+this.boost*(reduced?2:8)
      }
    }else this.boost=0
    if(m.out&&!f.result){
      c.up.set(0,1,0)
      c.position.set(0,f.size*1.47/Math.min(1,c.aspect),.001)
      c.lookAt(0,0,0);c.fov=74
    }
    c.updateProjectionMatrix();c.updateMatrixWorld()
    this.walls(f,t,this.tactical||m.out)
    let j=0
    const near=[]
    this.labels.length=0
    const compact=cheap||h<540||w<950
    for(const p of f.players){
      if(p===m||p.dead||p.out)continue
      const d=(p.x-m.x)**2+(p.z-m.z)**2
      if(!m.out&&d>230**2)continue
      tmp.set(p.x,2.65,p.z).project(c)
      if(tmp.z>1||tmp.z<0||Math.abs(tmp.x)>1.5||Math.abs(tmp.y)>1.3)continue
      near.push({p,d,x:(tmp.x+1)*w/2,y:(1-tmp.y)*h/2-(this.tactical?20:0)})
    }
    near.sort((a,b)=>a.d-b.d)
    ctx.textAlign='center';ctx.font=compact?'bold 10px Ox, sans-serif':'bold 12px Ox, sans-serif';ctx.textBaseline='middle'
    for (const {p,d,x,y} of near){
      let b=this.pool[j]
      if(!b){b=makeBike(COLORS[p.color],false);this.pool[j]=b;this.scene.add(b)}
      b.userData.configure?.(p.model,p.kit)
      b.visible=true;b.position.set(p.x,0,p.z);b.rotation.set(0,-p.dir*PI/2,reduced?0:-.4*(p.steering||0),'YXZ')
      if(b.userData.paint!==p.color){b.userData.paint=p.color;b.userData.tint(COLORS[p.color])}
      j++
      // Small chevrons track bikes. Names are reserved for close riders
      // and never obscure another label, the player's bike or instruments.
      if(d>100**2||m.out||this.hideNames)continue
      const rival=p.id===f.rival?.id, ally=m.team&&p.team===m.team
      const short=compact&&(!rival&&d>28**2||this.labels.length>=2)
      const label=(rival?'RIVAL  ':'')+p.name
      const width=short?0:Math.ceil(ctx.measureText(label).width)+14
      const margin=Math.max(13,w*.018)
      const ceiling=h<430?Math.max(45,h*.16):Math.max(64,h*.13)
      const left=x-width/2,right=x+width/2
      if(left<margin||right>w-margin||y<ceiling||y>h*.66||Math.abs(x-w*.5)<w*.105&&y>h*.44)continue
      if(!compact&&left<w*.22&&y<h*.46)continue
      if(this.labels.some(box=>Math.abs(box.y-y)<25&&box.right+5>left&&box.left-5<right))continue
      this.labels.push({left,right,y})
      const color=COLORS[p.color]
      const dx=Math.round(x),dy=Math.round(y)
      if(!short){
        ctx.fillStyle='#070819ca';ctx.fillRect(dx-width*.5,dy-13,width,compact?15:17)
        ctx.fillStyle=color;ctx.fillRect(dx-width*.5,dy-13,2,compact?15:17)
        ctx.fillStyle='#fcfcff';ctx.fillText(label,dx,dy-(compact?5:4))
      }
      ctx.beginPath();ctx.moveTo(dx-4,dy+5);ctx.lineTo(dx,dy+8);ctx.lineTo(dx+4,dy+5)
      ctx.lineWidth=2;ctx.strokeStyle=ally?'#7cecff':m.team?'#ff758a':color;ctx.stroke()
    }
    for(;j<this.pool.length;j++)this.pool[j].visible=false
    for(const e of f.events){
      if(e.type==='shot'&&!reduced){
        if(e.id===m.id)this.shake=Math.max(this.shake,e.weapon===1?.10:.038)
        for(const [x,z,X,Z,hit] of e.rays){
          if(this.debris.length>120||(X-m.x)**2+(Z-m.z)**2>65**2)continue
          for(let k=0;k<(hit?10:3);k++){
            const q=Math.random()*tau,speed=3+Math.random()*8
            this.debris.push({x:X,y:1.15,z:Z,vx:Math.cos(q)*speed,vy:2+Math.random()*5,vz:Math.sin(q)*speed,life:.12+.14*Math.random(),c:hit?'#ffd36c':COLORS[e.color]})
          }
        }
      }
      if(e.type!=='crash')continue
      if(e.id===m.id&&!reduced)this.shake=.42
      if(Math.hypot(e.x-m.x,e.z-m.z)>100||this.debris.length>120||reduced)continue
      for(let k=0;k<(e.id===m.id?56:24);k++)this.debris.push({x:e.x,y:1.3,z:e.z,vx:(Math.random()-.5)*20,vy:Math.random()*12,vz:(Math.random()-.5)*20,life:.65,c:COLORS[e.color]})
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
    // A small sight floats on the firing plane. When aiming behind the
    // chase camera it becomes a bearing marker beside the rear wheel.
    if(f.aim!=null&&!inactive){
      const a=f.aim
      tmp.set(m.x+vx(a)*24,1.15,m.z+vz(a)*24).project(c)
      const off=tmp.z<0||tmp.z>1||Math.abs(tmp.x)>.86||Math.abs(tmp.y)>.82
      const rot=a*PI/2+(this.tactical?0:this.angle)
      const x=off?w*.5+Math.sin(rot)*h*.19:(1+tmp.x)*w/2
      const y=off?h*(.676-.166*Math.cos(rot)):(1-tmp.y)*h/2
      const r=(compact?7:10)+(1-(m.fireCharge??1))*3
      ctx.save();ctx.translate(x,y)
      ctx.strokeStyle=m.shield?'#9ca8c4':'#ffffff'
      ctx.shadowColor='#040412';ctx.shadowBlur=4;ctx.lineWidth=1.65
      if(off){
        ctx.rotate(rot);ctx.beginPath();ctx.moveTo(-6,5);ctx.lineTo(0,-4);ctx.lineTo(6,5);ctx.stroke()
      }else{
        for(let j=0;j<4;j++){
          ctx.beginPath();ctx.arc(0,0,r,.32,PI*.5-.32);ctx.stroke();ctx.rotate(PI/2)
        }
        ctx.fillStyle=COLORS[m.color];ctx.fillRect(-1.5,-1.5,3,3)
      }
      ctx.restore()
    }
    if(this.boost>.12&&!reduced&&this.quality!=='Low'){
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
    this.objectives(f,t);this.effects(f,t)
    if(!f?.me)this.camera.updateMatrixWorld()
    this.world.update(this.camera,t,f?.size||256,!f?.me)
    this.renderer.render(this.scene,this.camera)
  }
}
