import {selectRider} from './target.js'
import {Chase} from './dynamics.js'
import {bearing,wrap,dx as vx,dz as vz} from './heading.js'
import * as T from 'three'
import {effects,riderTag} from './effects.js'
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
// Canvas names cannot read the WebGL depth buffer. Suppress the tag and
// its light together when hard cover or another trail cuts the sightline.
function coveredRider(f,m,p){
  const dx=p.x-m.x,dz=p.z-m.z,sx=m.x+p.x,sz=m.z+p.z
  const ax=Math.abs(dx),az=Math.abs(dz)
  // Separating axes of a segment and an axis-aligned building footprint.
  for(const [x,z,w,h] of f.obstacles||[]){
    const X=sx-2*x,Z=sz-2*z
    if(Math.abs(X)<=w+ax&&Math.abs(Z)<=h+az&&Math.abs(X*dz-Z*dx)<=w*az+h*ax)return true
  }
  for(const b of f.blocks||[]){
    // Project onto the temporary barrier's normal and tangent. These
    // barriers can be diagonal and are 0.77m thick with squared caps.
    const u=b.x2-b.x,v=b.z2-b.z,l=Math.hypot(u,v)||1
    const X=sx-b.x-b.x2,Z=sz-b.z-b.z2
    if(Math.abs(X*u+Z*v)>l*(l+.77)+Math.abs(dx*u+dz*v))continue
    if(Math.abs(X*v-Z*u)>.77*l+Math.abs(dx*v-dz*u))continue
    if(Math.abs(X*dz-Z*dx)<=Math.abs(u*dz-v*dx)+.77*(ax+az)*1.42)return true
  }
  const minX=Math.min(m.x,p.x),maxX=Math.max(m.x,p.x)
  const minZ=Math.min(m.z,p.z),maxZ=Math.max(m.z,p.z)
  for(let i=f.trails.length-1;i>=0;i--){
    const l=f.trails[i]
    if(l.x<minX&&l.x2<minX||l.x>maxX&&l.x2>maxX||
      l.z<minZ&&l.z2<minZ||l.z>maxZ&&l.z2>maxZ)continue
    const u=l.x2-l.x,v=l.z2-l.z,X=l.x-m.x,Z=l.z-m.z
    const det=dx*v-dz*u
    if(!det)continue
    const along=(X*v-Z*u)/det
    if(along<=0||along>=1)continue
    const cross=(X*dz-Z*dx)/det
    if(cross>=0&&cross<=1)return true
  }
  return false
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
        uniform vec2 player;
        void main(){
          vec2 delta=segment.zw-segment.xy;
          vec2 axis=normalize(delta);
          vec2 perp=vec2(-axis.y,axis.x);
          float halfWidth=${glow?'2.0':'mix(.115,.31,overhead)'};
          world=mix(segment.xy,segment.zw,position.x) + perp*position.z*halfWidth
            + axis*(position.x-.5)*.052;
          float h=1.88;
          ${glow?'':`
          if(paint.a>.5&&overhead<.5){
            // Taper both side edges and the cap together at the tail.
            // Adjacent curved segments use the same endpoint height.
            vec2 rel=mix(segment.xy,segment.zw,position.x)-player;
            vec2 rear=cameraPosition.xz-player;
            rear/=max(.001,length(rear));
            float aft=dot(rear,rel);
            float inset=abs(dot(rel,vec2(-rear.y,rear.x)));
            float proximity=1.-smoothstep(.48,1.95,inset);
            h-=1.38*proximity*smoothstep(.1,1.75,aft);
          }`}
          vec4 mv=viewMatrix*vec4(world.x,.027+position.y*h,world.y,1.);
          v=vec4(world.x+world.y,position.y,position.z,-mv.z);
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
          float direct=own*(1.-overhead);
          float nearBike=smoothstep(1.93,3.97,distance(world,player));
          float flux=direct*(1.-smoothstep(.015,.115,across));
          gl_FragColor=vec4(c+vec3(.18*flux),
            (reflection*glow*glow+.68*flux)*(1.-smoothstep(26.,99.,dist))*mix(1.,nearBike,direct));
          `:`
          float proximity=1.-smoothstep(20.,82.,dist);
          // Continuous glass with a travelling light band. Anchor it to
          // world space to avoid a jump at every small steering correction.
          float rim=min(y,1.-y);
          float edge=1.-smoothstep(.012,.041,rim);
          float strand=1.-smoothstep(.003,.014,abs(y-.86));
          float core=1.-smoothstep(.0,.32,rim);
          float sweep=sin(u*.41-clock*3.1);
          float pulse=smoothstep(.62,1.,sweep);
          float grid=1.-smoothstep(.015,.042,abs(fract(u*.26)-.5));
          float danger=smoothstep(.35,.48,fract(u*.84-y*.87))*step(.15,y)*step(y,.24);
          vec3 body=c*(.39+.25*y+core*core*.46+grid*.13+pulse*.16);
          body+=c*(.33*strand+.22*danger*(1.-own))*proximity;
          body+=vec3(1.,.98,.93)*(.42*edge+.24*strand+.25*pulse*core);
          if(y>.999){
            float inner=1.-smoothstep(.18,.68,across);
            body=c*(.93+.16*pulse)+vec3(.54+.23*own)*inner;
          }
          body=mix(body,vec3(.15,.10,.27),smoothstep(62.,300.,dist)*.57);
          // Reveal the rider if an existing barrier sweeps between it and
          // the chase camera during a corner. Forward hazards stay solid.
          vec2 back=cameraPosition.xz-player;
          back/=max(.001,length(back));
          vec2 rel=world-player;
          float aft=dot(back,rel);
          float behind=smoothstep(.1,1.7,aft);
          float sight=1.-smoothstep(.60,1.75,abs(dot(rel,vec2(-back.y,back.x))));
          float fade=(1.-overhead)*behind*sight;
          gl_FragColor=vec4(body,(.76+.20*edge)*mix(1.,mix(.09,.64,own),fade));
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
  return (f,t,overhead,camera)=>{
    wall.visible=light.visible=!!f
    if(!f)return
    uniforms.clock.value=reduced?0:t
    uniforms.overhead.value=overhead?1:0
    uniforms.player.value.set(f.me.x,f.me.z)
    // Clip the entire chord against the left/right camera planes. Reject
    // only when both ends lie outside the same plane. Keep a two metre
    // allowance for the bloom, side caps and body roll at either end.
    const a=camera.matrixWorldInverse.elements
    const nx=a[2],nz=a[10],back=2.3-a[14]+2*Math.abs(a[6])
    const sx=camera.projectionMatrix.elements[0]
    const lx=nx+sx*a[0],lz=nz+sx*a[8],rx=nx-sx*a[0],rz=nz-sx*a[8]
    const margin=2.2*Math.sqrt(1+sx*sx)-a[14]
    const left=margin-sx*a[12]+2*Math.abs(a[6]+sx*a[4])
    const right=margin+sx*a[12]+2*Math.abs(a[6]-sx*a[4])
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
      if(!overhead&&(
        (x*nx+z*nz>back&&x2*nx+z2*nz>back)||
        (x*lx+z*lz>left&&x2*lx+z2*lz>left)||
        (x*rx+z*rz>right&&x2*rx+z2*rz>right)))continue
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
    bike.userData.sky(this.world.skyTexture)
    this.cycle=new T.Group()
    this.cycle.add(bike,shadow());scene.add(this.cycle)
    this.world.reflect(bike)
    this.walls=fences(scene);this.effects=effects(scene,COLORS)
    this.pool=[];this.boost=0;this.quality='Auto';this.limit=cheap?1.28:1.55
    this.chase=new Chase()
    this.previewUntil=0;this.hitUntil=0;this.near=[];this.prepToken=0
    this.track=false;this.tactical=false;this.small=cheap
    this.ceiling=cheap?1.52:1.65
    this.table=new Turntable(reduced);this.showing=true
    this.labels=[];this.resize()
  }
  inLobby(showing){
    if(this.showing===showing)return
    this.showing=showing
    if(showing)ctx.clearRect(0,0,this.w,this.h)
    this.prepToken++;this.previewUntil=this.hitUntil=0;this.chase.fresh=true
    if(!showing){
      this.bike.userData.showroom?.(false)
      this.bike.userData.race(true)
    }else{
      this.bike.userData.race(false)
      this.bike.userData.showroom?.(true)
      this.world.reflect(this.bike)
    }
    this.resize()
  }
  resize(){
    const w=this.w=innerWidth,h=this.h=innerHeight
    this.renderer.userData??={}
    this.renderer.userData.compact=this.quality==='Low'||this.limit<1
    this.camera.aspect=w/h
    // The turntable gets its own pixel budget. Entering a race immediately
    // restores the adaptive limit, including the last automatic reduction.
    const ratio=this.showing?
      Math.min(Math.max(cheap?1.85:1.35,devicePixelRatio),cheap?(this.quality==='Low'?1.5:this.table.inspect?2.75:2):2,
        Math.sqrt((cheap?(this.table.inspect?2250000:1450000):4000000)/(w*h))):
      Math.min(devicePixelRatio,this.limit,Math.sqrt((cheap?1400000:3000000)/(w*h)))
    this.expanded=this.table.inspect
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
    this.quality=q;this.limit=q==='High'?(cheap?1.78:2):q==='Low'?.88:cheap?1.28:1.55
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
    if(this.expanded!==large)this.resize()
    table.step(time*1000)
    cycle.position.set(0,0,0);cycle.rotation.set(0,table.yaw,0);bike.rotation.set(0,0,0);bike.position.y=0
    bike.userData.breathe(reduced?0:Math.sin(time*2.15))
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
      this.chase.fresh=true;this.boost=0
    }
  }
  // A touch stick is relative to the camera. For a mouse, project the
  // pointer through the camera onto the plane of the weapon muzzle.
  pick(m,x,y){return selectRider(m,this.near,x,y)}
  aimAt(m,x,y,d){
    if(d!=null)return wrap((this.tactical?0:-this.angle*2/PI)+d)
    const c=this.camera
    tmp.set(2*x/this.w-1,1-2*y/this.h,.5).unproject(c).sub(c.position).normalize()
    const length=Math.min(500,(c.position.y-1.15)/Math.max(.001,-tmp.y))
    return bearing(c.position.x+tmp.x*length-m.x,c.position.z+tmp.z*length-m.z)
  }
  prep(f,t){
    const token=++this.prepToken
    const warm=()=>{
      if(token!==this.prepToken||this.showing||this.track||this.renderer.getContext().isContextLost())return
      const c=this.camera
      c.position.set(0,3.8,7);c.lookAt(0,.96,-5);c.fov=59
      c.updateProjectionMatrix();c.updateMatrixWorld()
      // Compile the common opponent program before another bike enters
      // view for the first time. All five rider meshes share geometry.
      if(!this.pool.length){
        const other=makeBike(COLORS[1],false)
        other.visible=false;this.pool.push(other);this.scene.add(other)
      }
      this.world.update(c,t,f.size,false)
      this.objectives(f,t)
      this.renderer.compileAsync?.(this.scene,c).catch(()=>{})
    }
    if(window.requestIdleCallback)window.requestIdleCallback(warm,{timeout:950})
    else setTimeout(warm,155)
  }
  trigger(m,bearing,t){
    if(!m||m.dead||m.shield>0)return
    this.previewUntil=t+.38
    if(!reduced)this.chase.kick=m.weapon===1?.12:m.weapon===2?.095:.052
    this.effects.ignite?.(m,bearing??m.dir,t)
  }
  race(f,dt,t){
    const m=f.me,{camera:c,cycle,bike,w,h,chase}=this
    const inactive=!!(m.dead||m.out)
    const hold=inactive&&this.track
    if(!this.track||this.knockedOut)chase.fresh=true
    this.track=true
    this.knockedOut=inactive
    cycle.visible=!inactive
    for(const event of f.events){
      if(event.type==='shot'&&event.id===m.id){
        const hit=event.rays.find(ray=>ray[4])
        if(hit){this.hitUntil=t+.21;this.hitX=hit[2];this.hitZ=hit[3]}
        if(!reduced&&t>this.previewUntil)chase.kick=event.weapon===1?.12:.055
      }else if(event.type==='crash'&&event.id===m.id){
        this.previewUntil=0
      }
    }
    if(!hold){
      chase.step(m,dt,reduced)
      this.angle=chase.look
      this.boost=chase.throttle
      const x=chase.x,z=chase.z
      cycle.position.set(x,0,z);cycle.rotation.y=chase.bodyYaw
      const roll=chase.bank
      bike.rotation.z=roll
      // Weight transfer moves the sprung body and rider. The tire contact
      // stays still, even when the front suspension settles after a boost.
      bike.rotation.x=0
      bike.position.y=.035*Math.abs(roll)
      bike.userData.motion(chase.fork,chase.shock,chase.kick,reduced)
      bike.userData.update?.(dt,m.speed,t,roll,this.boost)
      const rush=f.speed>45?1:0
      const wide=cap((w/h-1.6)*1.5,0,1)
      const back=6.98-.32*wide+this.boost*.82+rush*.69
      c.up.set(0,1,0)
      if(this.tactical){
        c.position.set(x,62,z+.001);c.lookAt(x,0,z)
        c.fov=74
      }else{
        const sn=Math.sin(this.angle),cs=Math.cos(this.angle)
        const height=3.42-.24*wide+rush*.9+this.boost*.31
        c.position.set(x+sn*back+cs*chase.shift,height+chase.fork*.36+chase.kick,z+cs*back-sn*chase.shift)
        c.lookAt(x-5.45*sn-cs*chase.shift*.48,.83,z-5.45*cs+sn*chase.shift*.48)
        if(!reduced)c.rotateZ(-chase.roll)
        c.fov=(w<h?76:56-2.5*wide+rush*6)+this.boost*(reduced?2:8)
      }
    }else this.boost=0
    if(m.out&&!f.result){
      c.up.set(0,1,0)
      c.position.set(0,f.size*1.47/Math.min(1,c.aspect),.001)
      c.lookAt(0,0,0);c.fov=74
    }
    c.updateProjectionMatrix();c.updateMatrixWorld()
    this.walls(f,t,this.tactical||m.out,c)
    let j=0
    const near=this.near;near.length=0
    this.labels.length=0
    const compact=cheap||h<540||w<950
    for(const p of f.players){
      if(p===m||p.dead||p.out)continue
      const d=(p.x-m.x)**2+(p.z-m.z)**2
      if(!m.out&&d>230**2)continue
      tmp.set(p.x,2.65,p.z).project(c)
      if(tmp.z>1||tmp.z<0||Math.abs(tmp.x)>1.5||Math.abs(tmp.y)>1.3)continue
      const ally=!!m.team&&p.team===m.team
      const covered=d<=120**2&&!this.tactical&&!m.out&&coveredRider(f,m,p)
      const tagX=(tmp.x+1)*w/2,tagY=(1-tmp.y)*h/2-(this.tactical?20:0)
      tmp.set(p.x,1.1,p.z).project(c)
      near.push({p,d,ally,covered,x:tagX,y:tagY,bodyX:(tmp.x+1)*w/2,bodyY:(1-tmp.y)*h/2})
    }
    near.sort((a,b)=>a.d-b.d)
    ctx.textAlign='center';ctx.font=compact?'bold 10px Ox, sans-serif':'bold 12px Ox, sans-serif';ctx.textBaseline='middle'
    for (const {p,d,ally,covered,x,y} of near){
      let b=this.pool[j]
      if(!b){b=makeBike(COLORS[p.color],false);this.pool[j]=b;this.scene.add(b)}
      b.userData.configure?.(p.model,p.kit)
      b.visible=true;b.position.set(p.x,0,p.z);b.rotation.set(0,-p.dir*PI/2,reduced?0:-.4*(p.steering||0),'YXZ')
      b.userData.update?.(dt,p.speed,t,p.steering?-.4*p.steering:0,p.boost>0?1:0)
      if(b.userData.paint!==p.color){b.userData.paint=p.color;b.userData.tint(COLORS[p.color])}
      j++
      // Small badges track bikes. Names are reserved for close riders
      // and never obscure another label, the player's bike or instruments.
      if(d>100**2||m.out||covered)continue
      const rival=p.id===f.rival?.id
      const short=this.hideNames||compact&&(!rival&&d>28**2||this.labels.length>=2)
      const label=(rival?'RIVAL  ':'')+p.name
      const width=short?12:Math.ceil(ctx.measureText(label).width)+14
      const margin=Math.max(13,w*.018)
      const ceiling=(h<430?Math.max(45,h*.16):Math.max(64,h*.13))+(short?0:7)
      const left=x-width/2,right=x+width/2
      if(left<margin||right>w-margin||y<ceiling||y>h*.66||Math.abs(x-w*.5)<w*.105&&y>h*.44)continue
      if(!compact&&left<w*.22&&y<h*.46)continue
      if(compact&&left<w*.2&&y<Math.max(95,h*.28))continue
      if(Math.abs(x-w*.5)<w*.17&&y<(short?72:90))continue
      if(this.labels.some(box=>Math.abs(box.y-y)<25&&box.right+5>left&&box.left-5<right))continue
      this.labels.push({left,right,y})
      riderTag(ctx,ally,COLORS[p.color],Math.round(x),Math.round(y),short?'':label,width,compact)
    }
    for(;j<this.pool.length;j++)this.pool[j].visible=false
    // A narrow hit cross is only drawn for a confirmed server hit.
    if(this.hitUntil>t){
      const alpha=Math.min(1,(this.hitUntil-t)*8)
      tmp.set(this.hitX,1.15,this.hitZ).project(c)
      const visible=tmp.z>0&&tmp.z<1&&Math.abs(tmp.x)<.92&&Math.abs(tmp.y)<.8
      ctx.save()
      if(visible)ctx.translate((1+tmp.x)*.5*w,(1-tmp.y)*.5*h)
      else{
        const angle=bearing(this.hitX-m.x,this.hitZ-m.z)*PI/2+(this.tactical?0:this.angle)
        ctx.translate(w*.5+Math.sin(angle)*h*.19,h*(.676-.166*Math.cos(angle)))
      }
      ctx.strokeStyle='rgba(255,236,178,'+alpha+')';ctx.lineWidth=2
      ctx.beginPath()
      for(let k=0;k<4;k++){
        const o=1+(1-alpha)*6
        ctx.moveTo(4+o,4+o);ctx.lineTo(10+o,10+o);ctx.rotate(PI/2)
      }
      ctx.stroke();ctx.restore()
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
      ctx.strokeStyle='rgba(212,235,255,'+this.boost*.31+')';ctx.lineWidth=1.25
      ctx.beginPath()
      for(let i=0;i<22;i++){
        const a=8.36*i,r=(i*.31+t*2.24)%1*.26+.386,x=Math.cos(a)*w,y=Math.sin(a)*h
        ctx.moveTo(w/2+x*r,h/2+y*r);ctx.lineTo(w/2+x*(r+.09),h/2+y*(r+.09))
      }
      ctx.stroke()
    }
  }
  draw(f,dt,t){
    if(f?.me||this.track)ctx.clearRect(0,0,this.w,this.h)
    if(f?.me)this.race(f,dt,t);else this.dock(t)
    if(!f?.me)this.bike.userData.update?.(dt,0,t)
    this.objectives(f,t);this.effects(f,t,this.previewUntil,this.chase,reduced,this.near,this.tactical||this.renderer.userData.compact)
    if(!f?.me)this.camera.updateMatrixWorld()
    this.world.update(this.camera,t,f?.size||256,!f?.me)
    this.renderer.render(this.scene,this.camera)
  }
}
