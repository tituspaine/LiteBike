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
export function arenaIntro(renderer){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(36,1,.1,55)
  scene.background=new T.Color('#0b0a16')
  scene.fog=new T.FogExp2('#181935',.05)
  const key=new T.DirectionalLight(0xffecdc,4.2),rim=new T.DirectionalLight(0x91dcff,3.8)
  key.position.set(-4,6,-3);rim.position.set(0,2,4)
  scene.add(key,rim,new T.HemisphereLight(0xd6e5ff,0x7b7099,2.05))
  const box=new T.BoxGeometry(), rig=new T.Group(),steel=[],lit=[],bars=[]
  scene.add(rig)
  const m4=new T.Matrix4()
  const slab=(list,x,y,z,w,h,d)=>list.push(m4.makeScale(w,h,d).setPosition(x,y,z).clone())
  slab(steel,0,-.07,4,16,.13,32)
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
      slab(lit,s*3.235,1.9,z,.044,3.76,.12)
      slab(bars,s*3.235,1.6,z+.7,.041,.15,.86)
      if(s===1){
        slab(steel,0,4.06,z,7,.26,.53)
        slab(lit,0,3.91,z,6.65,.042,.12)
      }
    }
  }
  const chrome=new T.MeshStandardMaterial({color:0x343548,metalness:.52,roughness:.31})
  const lamps=new T.MeshBasicMaterial({toneMapped:false})
  for(const [data,mat] of [[steel,chrome],[lit,lamps],[bars,new T.MeshBasicMaterial({color:0x8184a5})]]){
    const mesh=new T.InstancedMesh(box,mat,data.length)
    data.forEach((m,i)=>mesh.setMatrixAt(i,m))
    scene.add(mesh)
  }
  const bike=makeBike('#fff',false),rider=performer()
  rig.add(bike,rider.group)
  const cloud=plume(),spriteMat=new T.SpriteMaterial({map:cloud,transparent:true,opacity:.45,depthWrite:false,blending:T.AdditiveBlending})
  const smoke=Array.from({length:9},()=>new T.Sprite(spriteMat))
  const backLight=new T.Sprite(spriteMat.clone())
  const sparks=new T.Mesh(box,new T.MeshBasicMaterial({color:'#fff',toneMapped:false}))
  const black=new T.Mesh(new T.PlaneGeometry(2.6,5.5),new T.MeshBasicMaterial({map:cloud,transparent:true,color:0,depthWrite:false}))
  black.rotation.x=-Math.PI/2;black.position.y=.026
  rig.add(black,backLight,sparks,...smoke)
  const shadow=new T.Mesh(new T.PlaneGeometry(1.4,1.68),black.material.clone())
  shadow.rotation.x=-Math.PI/2
  rig.add(shadow)
  const v4=new T.Vector4(),point=new T.Vector3()
  // Fit the projected silhouettes into the band between the nameplate
  // and equipment caption. The film offset also handles narrow FFA lanes.
  function compose(aspect,a,side,shift,rev){
    const ride=fade(2.55,3.31,a),step=Math.min(1,a/1.7)
    const px=side*mix(1,.88,step)*(1-ride),pz=mix(3.8,.39,step)
    const mount=Math.sin(Math.PI*fade(2.38,3.29,a))
    shadow.position.set(px,.022,pz)
    shadow.visible=ride<1;shadow.material.opacity=.92*(1-ride)
    const sweep=Math.min(.98,Math.max(.16,aspect*1.07-.15))
    const angle=side*(.046+sweep*(.91*shift+.09*rev))
    const depth=10.6-1.05*shift
    camera.position.set(Math.sin(angle)*depth,1.03+1.22*shift,rig.position.z-Math.cos(angle)*depth)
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
      include(px+d*.43,1.49,pz)
      include(px+d*.27,2.205-.31*ride+.21*mount,pz-.77*ride)
    }
    include(side*mix(1.17,.41,fade(2.91,3.35,a)),.12,pz)
    const height=Math.max((x1-x0)/(.91*aspect),(y1-y0)/.517)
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
    renderer.setScissorTest(true)
    try{
      rows.forEach((p,i)=>{
        const x=i*width
        renderer.setScissor(x,0,width+1,h);renderer.setViewport(x,0,width+1,h)
        const a=reduced?3.59:Math.max(0,t-i*.072),mount=a>=3.38
        const tone=colors[p.color]
        lamps.color.set(tone)
        rim.color.set(tone)
        bike.userData.configure(p.model===3&&!mount?0:p.model,p.kit)
        bike.userData.tint(tone)
        bike.userData.mounted(mount)
        bike.userData.update(reduced?0:.033,mount?26:0)
        rider.group.visible=!mount
        if(!mount)rider.pose(a,tone,side)
        const rev=fade(3.32,3.55,a),launch=fade(4.08,4.52,a)
        const shift=fade(.6,3.53,a)
        rig.position.z=-launch*2.7
        const burst=mount&&a>3.66&&a<3.86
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
