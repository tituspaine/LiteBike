// Split-screen pit cameras share one WebGL context, lighting rig and rider.
// All movement is clocked against the server's opening sequence.
import * as T from 'three'
import {makeBike} from './bike.js'
import {performer} from './performer.js'
const mix=T.MathUtils.lerp,fade=(a,b,t)=>T.MathUtils.smoothstep(t,a,b)
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
function plume(){
  const c=document.createElement('canvas');c.width=c.height=128
  const g=c.getContext('2d'),r=g.createRadialGradient(64,64,0,64,64,63)
  r.addColorStop(0,'#fff');r.addColorStop(.36,'#ffffffa0');r.addColorStop(1,'#fff0')
  g.fillStyle=r;g.fillRect(0,0,128,128)
  return new T.CanvasTexture(c)
}
// Analytic reflections from the paired work lights and floor strips. One
// pass for every viewport, no extra render target or screen-space blur.
function runway(){
  const material=new T.ShaderMaterial({
    uniforms:{color:{value:new T.Color()},axle:{value:0}},
    vertexShader:`
      varying vec3 P;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        P=p.xyz;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      uniform vec3 color;
      uniform float axle;
      varying vec3 P;
      float noise(vec2 p){
        vec3 q=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
        q+=dot(q,q.yzx+19.19);
        return fract((q.x+q.y)*q.z);
      }
      float strip(float d,float width){return width*width/(width*width+d*d);}
      void main(){
        vec2 p=P.xz;
        vec3 v=normalize(cameraPosition-P);
        float grain=noise(floor(p*440.));
        float wet=noise(floor(p*vec2(29.,195.)));
        float u=abs(p.x);
        float z=p.y-axle;
        float streak=strip(u-1.68,.09)+strip(u-2.38,.18);
        vec2 ray=p-(v.xz/max(.13,v.y))*.87;
        float lamp=strip(mod(ray.y+1.3,2.6)-1.3,.26)*strip(abs(ray.x)-2.3,.88);
        float edge=strip(abs(ray.x)-3.2,.47);
        float head=strip(z+2.38,.63)*strip(u,.59);
        float tail=strip(z-1.8,.7)*strip(u,.58);
        float floorlight=.19*streak+.22*edge+.18*lamp+.14*tail;
        vec3 base=vec3(.011,.014,.031)*(.49+.56*grain+.48*wet);
        base+=color*floorlight*(.61+.33*wet+.25*grain);
        base+=vec3(.3,.61,.92)*(head*.21+lamp*.115);
        base+=vec3(.087,.006,.01)*tail;
        base*=.54+.46*smoothstep(.16,.81,u+.55*max(0.,abs(z)-1.5));
        base=mix(base,vec3(.014,.019,.035),smoothstep(12.,26.,length(cameraPosition-P)));
        gl_FragColor=vec4(base,1.);
        #include <colorspace_fragment>
      }`
  })
  const deck=new T.Mesh(new T.PlaneGeometry(21,35),material)
  deck.rotation.x=-Math.PI/2;deck.position.set(0,-.004,4)
  return deck
}

export function arenaIntro(renderer,environment){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(36,1,.1,55)
  if(environment){
    scene.environment=environment
    scene.environmentIntensity=1.31
  }
  scene.background=new T.Color('#10132a')
  scene.fog=new T.Fog('#161a38',10.3,25.5)
  const key=new T.DirectionalLight(0xe5f4ff,2.7),rim=new T.DirectionalLight(0x91dcff,3.6)
  key.position.set(-4,6,-3);rim.position.set(0,2,4)
  const kick=new T.DirectionalLight(0xffad91,2.21)
  kick.position.set(-5,2,2);scene.add(kick)
  const flare=new T.PointLight(0xffffff,2,3.4,2)
  scene.add(flare)
  scene.add(key,rim,new T.HemisphereLight(0xbdccff,0x724567,.94))
  const box=new T.BoxGeometry(), rig=new T.Group(),steel=[],lit=[],bars=[],work=[],louvers=[]
  scene.add(rig)
  const m4=new T.Matrix4()
  const slab=(list,x,y,z,w,h,d)=>list.push(m4.makeScale(w,h,d).setPosition(x,y,z).clone())
  const deck=runway()
  scene.add(deck)
  for(const s of [-1,1]){
    // End the door frame behind the parked bike so the flank camera
    // has a clear view, and carry the lane markers through to the exit.
    slab(steel,s*3.64,1.9,11.18,.27,4.9,18)
    for(let k=-3;k<=6;k++){
      const z=k*2.6
      slab(lit,s*2.38,.004,z,.083,.012,2.42)
      for(let i=0;i<3;i++)slab(bars,s*(2.68+.16*i),.01,z,.08,.01,.63)
      if(s===1)slab(bars,0,.002,z,6,.008,.029)
      if(k<=0)continue
      slab(steel,s*3.4,1.9,z,.27,4.15,.5)
      slab(steel,s*3.39,.475,z+1.26,.21,.95,1.87)
      slab(louvers,s*3.281,.48,z+1.26,.018,.56,1.76)
      slab(work,s*3.287,.881,z+1.26,.035,.032,1.31)
      slab(work,s*3.20,2.21,z,.045,.53,.16)
      slab(steel,s*2.8,3.49,z,.29,1.53,.53)
      steel.at(-1).premultiply(new T.Matrix4().makeRotationZ(s*Math.PI/4)).setPosition(s*2.8,3.49,z)
      slab(work,s*2.743,3.335,z,.045,1.19,.18)
      work.at(-1).premultiply(new T.Matrix4().makeRotationZ(s*Math.PI/4)).setPosition(s*2.743,3.335,z)
      for(let i=0;i<5;i++){
        slab(bars,s*3.267,.264+.105*i,z+1.25,.017,.026,1.44)
        slab(louvers,s*3.471,1.34+i*.391,z+1.28,.072,.32,1.94)
      }
      slab(lit,s*3.235,1.9,z,.044,3.76,.12)
      slab(bars,s*3.235,1.6,z+.7,.041,.15,.86)
      if(s===1){
        slab(steel,0,4.06,z,7,.26,.53)
        slab(lit,0,3.91,z,6.65,.042,.12)
      }
    }
  }
  for(const sign of [-1,1]){
    slab(lit,sign*1.68,.002,3,.025,.007,26)
    slab(work,sign*1.809,.003,3,.015,.009,26)
    for(let i=-10;i<15;i++){
      slab(louvers,sign*1.994,.001,i,.237,.009,.96)
      for(let j=0;j<3;j++)slab(bars,sign*1.994,.008,i+.15*j,.135,.006,.042)
      slab(louvers,sign*.745,.001,i,.002,.008,.943)
      if(i%3===0)slab(work,sign*1.48,.003,i,.238,.009,.039)
    }
  }
  // A backlit vent at the service entrance and a rolling shutter opposite
  // the camera. Mirror that wall when the next team enters from the other side.
  slab(steel,0,1.95,18.33,7.3,4.1,.23)
  for(let i=0;i<13;i++)slab(i%3===0?work:lit,0,.23+i*.269,18.17,5.58,.038,.062)
  const flank=new T.Group(),doors=[],panels=[],running=[],fluoro=[]
  scene.add(flank)
  for(let j=0;j<7;j++){
    const z=1-j*2.6
    slab(doors,-3.76,2.74,z,.38,5.61,2.61)
    slab(panels,-3.47,2.75,z,.32,5.61,.37)
    slab(doors,-3.321,2.781,z,.048,4.77,.197)
    slab(running,-3.255,2.93,z,.041,1.79,.046)
    slab(fluoro,-3.253,1.832,z,.037,.127,.048)
    slab(fluoro,-3.512,.091,z-1.31,.047,.026,2.19)
    slab(running,-3.512,2.506,z-1.31,.047,.064,2.19)
    for(let i=0;i<9;i++)slab(panels,-3.555,.28+i*.231,z-1.31,.056,.17,2.181)
    for(let i=0;i<4;i++)slab(fluoro,-3.506,2.236,z-.47-i*.132,.052,.056,.062)
  }
  const chrome=new T.MeshStandardMaterial({color:0x242738,metalness:.74,roughness:.28})
  const lamps=new T.MeshBasicMaterial({toneMapped:false})
  for(const [data,mat] of [[steel,chrome],[lit,lamps],[bars,new T.MeshStandardMaterial({color:0x8184a5,metalness:.74,roughness:.29})],
    [louvers,new T.MeshStandardMaterial({color:0x10111f,metalness:.6,roughness:.37})],
    [work,new T.MeshBasicMaterial({color:0xf4f7ff,toneMapped:false})]]){
    const mesh=new T.InstancedMesh(box,mat,data.length)
    data.forEach((m,i)=>mesh.setMatrixAt(i,m))
    scene.add(mesh)
  }
  for(const [data,mat] of [[doors,chrome],[panels,new T.MeshStandardMaterial({color:0x151830,metalness:.48,roughness:.38})],
    [running,lamps],[fluoro,new T.MeshBasicMaterial({color:0xbacfff,toneMapped:false})]]){
    const mesh=new T.InstancedMesh(box,mat,data.length)
    data.forEach((m,i)=>mesh.setMatrixAt(i,m))
    flank.add(mesh)
  }
  const hero=makeBike('#fff',true,false),small=makeBike('#fff',false),rider=performer()
  small.userData.mounted(false)
  rig.add(hero,small,rider.group)
  const cloud=plume(),spriteMat=new T.SpriteMaterial({map:cloud,transparent:true,opacity:.45,depthWrite:false,blending:T.AdditiveBlending})
  const smoke=Array.from({length:6},()=>new T.Sprite(spriteMat))
  const backLight=new T.Sprite(spriteMat.clone())
  const sparks=new T.Mesh(box,new T.MeshBasicMaterial({color:'#fff',toneMapped:false}))
  const black=new T.Mesh(new T.PlaneGeometry(2.6,5.5),new T.MeshBasicMaterial({map:cloud,transparent:true,color:0,depthWrite:false}))
  black.rotation.x=-Math.PI/2;black.position.y=.026
  rig.add(black,backLight,sparks,...smoke)
  const footprints=rider.boots.map(()=>{
    const pad=new T.Mesh(new T.PlaneGeometry(.92,1.1),black.material.clone())
    pad.rotation.x=-Math.PI/2
    rig.add(pad)
    return pad
  })
  const halo=new T.Sprite(spriteMat.clone())
  const pool=new T.Mesh(new T.PlaneGeometry(5.8,6.5),new T.MeshBasicMaterial({
    map:cloud,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.4,toneMapped:false
  }))
  pool.rotation.x=-Math.PI/2;pool.position.set(0,.017,1.81)
  const shaft=new T.Mesh(new T.PlaneGeometry(5.34,5.34),pool.material.clone())
  shaft.position.set(0,1.7,6.58)
  shaft.rotation.y=Math.PI
  const shafts=new T.InstancedMesh(new T.PlaneGeometry(1,1),pool.material.clone(),24)
  const streaks=new T.InstancedMesh(new T.PlaneGeometry(1,1),pool.material.clone(),24)
  let b=0
  for(const s of [-1,1])for(let i=1;i<=6;i++)for(const y of [.75,2.38]){
    const p=[s*3.16,y,i*2.6-.19]
    const mat=m4.makeRotationY(Math.PI+s*.38).scale(new T.Vector3(1.41,2.81,1)).setPosition(...p)
    shafts.setMatrixAt(b,mat)
    streaks.setMatrixAt(b++,m4.makeRotationY(Math.PI+s*.39).scale(new T.Vector3(2.36,.081,1)).setPosition(...p))
  }
  shafts.material.opacity=.41;streaks.material.opacity=.63
  scene.add(shafts,streaks)
  rig.add(halo,pool);scene.add(shaft)
  const v4=new T.Vector4(),point=new T.Vector3()
  // Fit the projected silhouettes into the band between the nameplate
  // and equipment caption. The film offset also handles narrow FFA lanes.
  function compose(aspect,a,side,shift,rev){
    const ride=fade(3.056,3.27,a)
    const px=rider.root.x,pz=rider.root.z
    // A short insert follows the illuminated zipper up to the visor.
    if(!reduced&&a>=1.553&&a<2.245){
      const focus=fade(1.553,2.245,a)
      const z=2.98-.43*focus
      camera.position.set(side*(1.82-1.213*focus),1.24+.33*focus,-z)
      camera.lookAt(side*.87,1.633+.094*focus,.283)
      camera.aspect=aspect
      camera.fov=2*Math.atan(Math.max(1.05-.113*focus,.539/aspect)/(z+.269))*180/Math.PI
      camera.updateProjectionMatrix()
      camera.projectionMatrix.elements[9]=.137
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      return
    }
    const sweep=Math.min(1.21,Math.max(.205,aspect*1.33-.13))
    const angle=side*(.065+sweep*(.26*fade(.06,1.628,a)+.67*fade(2.03,3.16,a)-.28*fade(3.1,4.24,a)))
    const depth=10.4-1.39*shift-1.36*rev
    camera.position.set(Math.sin(angle)*depth, .677+.54*shift+1.09*Math.sin(Math.PI*fade(2.1,3.78,a)),rig.position.z-Math.cos(angle)*depth)
    camera.lookAt(0,.95,rig.position.z)
    camera.updateMatrixWorld()
    let x0=1,x1=-1,y0=1,y1=-1
    function include(x,y,z){
      point.set(x,y,z+rig.position.z).applyMatrix4(camera.matrixWorldInverse)
      const u=-point.x/point.z,v=-point.y/point.z
      x0=Math.min(x0,u);x1=Math.max(x1,u)
      y0=Math.min(y0,v);y1=Math.max(y1,v)
    }
    for(const d of [-1,1]){
      // Wheel profile, fenders and cowling.
      for(const z of [-1.38,1.38]){
        include(d*.24,-.015,z)
        include(d*.264,.61,z*1.52)
        include(d*.39,1.34,z)
      }
      include(d*.64,1.38,-1.92)
      include(d*.72,1.38,1.96)
      include(d*.87,.91,-.81)
      include(px+d*.558,1.49,pz)
      include(px+d*.27,2.267-.336*ride,pz-.775*ride)
    }
    include(side*mix(1.17,.41,fade(2.13,2.54,a)),.12,pz)
    const height=Math.max((x1-x0)/(.905*aspect),(y1-y0)/.513)
    camera.aspect=aspect
    camera.fov=2*Math.atan(height*.5)*180/Math.PI
    camera.updateProjectionMatrix()
    // Three's perspective division subtracts the projection offsets.
    camera.projectionMatrix.elements[8]=(x0+x1)/(height*aspect)
    camera.projectionMatrix.elements[9]=(y0+y1)/height+.12
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  }
  return (rows,t,other,colors)=>{
    const vp=renderer.getViewport(v4),w=vp.z,h=vp.w
    if(!rows.length)return
    const width=w/rows.length,side=other?-1:1
    const bike=rows.length>3?small:hero
    hero.visible=bike===hero;small.visible=!hero.visible
    key.position.x=side*4;flank.scale.x=side;kick.position.x=-side*5
    renderer.setScissorTest(true)
    try{
      rows.forEach((p,i)=>{
        const x=i*width
        renderer.setScissor(x,0,width+1,h);renderer.setViewport(x,0,width+1,h)
        const a=reduced?3.59:Math.max(0,t-i*.049),mount=a>=3.275
        const tone=colors[p.color]
        lamps.color.set(tone)
        rim.color.set(tone)
        bike.userData.configure(p.model===3&&!mount?0:p.model,p.kit)
        bike.userData.tint(tone)
        if(p.model===3&&mount)bike.userData.canopy?.(fade(3.275,3.43,a))
        const rev=fade(3.32,3.55,a),launch=fade(4.08,4.52,a)
        const shift=fade(.6,3.53,a)
        rig.position.z=-launch*3.8
        deck.material.uniforms.color.value.set(tone)
        deck.material.uniforms.axle.value=rig.position.z
        shafts.material.color.set(tone);streaks.material.color.set(tone)
        rider.pose(a,tone,side)
        const pop=Math.sin(Math.PI*fade(3.095,3.373,a))
        bike.scale.y=1-.023*pop
        bike.userData.pitSpin?.(launch*3.8+Math.max(0,a-3.45)*4.62,a)
        for(let j=0;j<2;j++){
          const p=rider.boots[j].position
          footprints[j].position.set(p.x,.026,p.z-.02)
          footprints[j].material.opacity=Math.max(0,1.19-2.57*p.y)
        }
        const pull=a>1.65&&a<2.25?Math.sin(Math.PI*fade(1.65,2.25,a)):0
        halo.position.copy(rider.slider.position);halo.position.z-=.112
        halo.scale.setScalar(.52*pull);halo.visible=pull>.005
        halo.material.color.set(tone);halo.material.opacity=.71*pull
        pool.material.color.set(tone);shaft.material.color.set(tone)
        pool.material.opacity=.06+.09*rev
        shaft.material.opacity=.53-.32*shift
        flare.color.set(tone)
        flare.position.set(halo.position.x,halo.position.y,halo.position.z-.26)
        flare.intensity=pull*.26
        const burst=mount&&a>3.66&&a<3.86
        if(!pull){
          flare.position.set(0,.5,1.66+rig.position.z)
          flare.intensity=1.15+rev*5.3+(burst?5:0)
        }
        kick.intensity=1.73+(burst?2.6:0)
        sparks.visible=burst
        if(burst){sparks.scale.set(.046,.046,10);sparks.position.set(.2,1.21,-6.8);sparks.material.color.set(tone)}
        backLight.position.set(.2,1.21,-1.82)
        backLight.scale.setScalar(burst?2:.67);backLight.material.opacity=burst?.94:.52
        backLight.material.color.set(burst?tone:'#c8f5ff')
        spriteMat.opacity=rev*.36
        smoke.forEach((q,j)=>{
          const k=(a*1.26+j/9)%1
          q.position.set(Math.sin(26*j)*(.28+k),.2+k*.8,1.75+k*1.25)
          q.scale.setScalar(.54+k*1.31)
          q.visible=rev>0
        })
        compose(width/h,a,side,shift,rev)
        renderer.render(scene,camera)
      })
    }finally{
      renderer.setScissorTest(false);renderer.setViewport(vp)
    }
  }
}
