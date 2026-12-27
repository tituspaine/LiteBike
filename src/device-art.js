// World-space silhouettes stay tied to the simulated projectiles. The
// batches below cover all six players and never create meshes per throw.
import * as T from 'three'
const PI=Math.PI,V=T.Vector3
const Y=new V(0,1,0)

function batch(parent,geometry,limit){
  const mesh=new T.InstancedMesh(geometry,new T.MeshBasicMaterial({toneMapped:false}),limit)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.count=0;mesh.frustumCulled=false
  parent.add(mesh)
  const m=new T.Matrix4(),scale=new V(),p=new V(),color=new T.Color()
  return {reset(){mesh.count=0},add(b,x,y,z,w,h,d,rgb,angle=0){
    if(mesh.count>=limit)return
    m.makeRotationY(angle).scale(scale.set(w,h,d)).setPosition(p.set(x,y,z)).premultiply(b.matrix)
    mesh.setMatrixAt(mesh.count,m)
    mesh.setColorAt(mesh.count++,color.set(rgb))
  },flush(){
    mesh.visible=mesh.count>0
    if(mesh.visible)mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
  }}
}

function gadgets(parent){
  const ribs=batch(parent,new T.BoxGeometry(),18*10)
  const drums=batch(parent,new T.CylinderGeometry(1,1,1,12),18*6)
  const balls=batch(parent,new T.SphereGeometry(1,12,8),18)
  const pose=new T.Object3D(),normal=new V(),items=new Map()
  const dark=0x142031,steel=0x92a7be,black=0x06111e
  return (f,t,dt)=>{
    ribs.reset();drums.reset();balls.reset()
    for(const d of f.devices||[]){
      let a=items.get(d.id)
      if(!a||a.left!==d.left){
        a={left:d.left,age:0};items.set(d.id,a)
      }else a.age=Math.min(.061,a.age+dt)
      a.t=t
      const u=d.stuck?0:a.age
      pose.position.set(d.x+u*d.vx,d.y+u*d.vy,d.z+u*d.vz)
      if(d.stuck)pose.quaternion.setFromUnitVectors(Y,normal.set(d.nx,d.ny,d.nz).normalize())
      else pose.rotation.set(t*6.3,d.id+t*4.1,t*1.7)
      pose.updateMatrix()
      const friendly=d.owner===f.me.id||d.team&&d.team===f.me.team
      const blink=Math.sin(t*(d.left<.7?37:13))>.29
      const glow=friendly?0x6cffff:0xff503e
      const tube=(y,r,h,col)=>drums.add(pose,0,y,0,r,h,r,col)
      if(d.kind==='mine'){
        tube(-.057,.181,.067,black);tube(-.023,.161,.053,steel)
        tube(.004,.14,.044,dark);tube(.031,.129,.019,d.armed?glow:0xcf8438)
        tube(.058,.099,.031,black);tube(.077,.038,.019,blink?0xfffbe0:glow)
        for(let i=0;i<6;i++){
          const angle=i*PI/3
          ribs.add(pose,.156*Math.sin(angle),-.011,.156*Math.cos(angle),.066,.098,.095,dark,angle)
        }
      }else{
        if(d.kind==='smoke'){
          tube(0,.091,.253,steel);tube(0,.096,.146,dark)
          for(const s of [-1,1])tube(s*.062,.098,.017,0x55d6ff)
        }else{
          balls.add(pose,0,0,0,.099,.125,.099,black)
          for(let i=0;i<8;i++){
            const a=i*PI/4
            ribs.add(pose,.08*Math.sin(a),0,.08*Math.cos(a),.046,.156,.049,0x814835,a)
          }
          tube(0,.112,.031,blink?0xffae47:glow)
          tube(.09,.079,.026,steel)
        }
        tube(.139,.04,.041,black)
        ribs.add(pose,.061,.161,0,.168,.029,.044,glow)
        ribs.add(pose,.13,.091,0,.031,.149,.044,steel)
      }
    }
    for(const [id,a] of items)if(a.t!==t)items.delete(id)
    ribs.flush();drums.flush();balls.flush()
  }
}

// Mipmapped density tile. All clouds and blast plumes share this one small
// texture. Computing it once avoids per-pixel loops over 3D noise on phones.
function vapour(){
  const n=256,data=new Uint8Array(n*n),field=new Float32Array(n*n)
  let seed=21891
  for(let k=0;k<field.length;k++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    field[k]=seed/4294967296
  }
  const mix=(a,b,u)=>a+(b-a)*u,fade=x=>x*x*(3-2*x)
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    let v=0,w=.37
    for(let k=4;k<=128;k*=2){
      const x=i*k/n,y=j*k/n,X=Math.floor(x),Y=Math.floor(y)
      const a=X,b=(X+1)%k,c=n*Y,d=n*((Y+1)%k)
      const sx=fade(x-X),sy=fade(y-Y)
      v+=w*mix(mix(field[a+c],field[b+c],sx),mix(field[a+d],field[b+d],sx),sy)
      w*=.672
    }
    data[i+j*n]=Math.min(255,Math.max(0,Math.round((v-.16)*364)))
  }
  const tex=new T.DataTexture(data,n,n,T.RedFormat)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}

function billows(parent){
  const mat=new T.ShaderMaterial({
    uniforms:{tile:{value:vapour()},time:{value:0}},depthWrite:false,transparent:true,
    vertexShader:`
      varying vec3 spot;
      varying vec3 tone;
      varying vec3 view;
      varying vec3 center;
      varying float size;
      void main(){
        center=instanceMatrix[3].xyz;
        size=instanceMatrix[0].x;
        tone=instanceColor;
        vec3 p=position;
        vec4 v=viewMatrix*vec4(center,1.);
        spot=vec3(p.xy,0.);
        view=v.xyz;
        // The near face of each cloud is depth tested against solid walls.
        v.xy+=p.xy*size;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      uniform sampler2D tile;
      uniform float time;
      uniform mat4 projectionMatrix;
      varying vec3 spot,tone,view,center;
      varying float size;
      void main(){
        vec2 uv=spot.xy;
        float r2=dot(uv,uv);
        if(r2>=1.)discard;
        vec2 p=uv*.87+center.xz*.27;
        float tex=texture2D(tile,p+vec2(.031,.081)*time).r;
        float fine=texture2D(tile,p*2.29+tex*.31-vec2(.061,.047)*time).r;
        float turbulence=tex*.59+fine*.41;
        float edge=smoothstep(.51,1.,1.27-r2+.56*turbulence);
        float face=sqrt(max(0.,1.-r2))*size;
        float depth=view.z+face*.86;
        if(depth>-.045)depth=-.045;
        vec4 projected=projectionMatrix*vec4(view.xy,depth,1.);
        gl_FragDepth=.5*projected.z/projected.w+.5;
        float heat=tone.x;
        vec3 smoke=mix(vec3(.115,.142,.18),vec3(.74,.83,.92),turbulence);
        smoke*=.81+.22*uv.y+.12*face/max(.01,size);
        vec3 flash=mix(vec3(1.,.162,.012),vec3(1.,.995,.78),smoothstep(.12,.91,turbulence+.46-r2));
        vec3 color=mix(smoke,flash,heat);
        float density=smoothstep(.23,.85,1.-r2*.82+turbulence*.46);
        gl_FragColor=vec4(color,tone.y*edge*density);
      }`
  })
  const layer=new T.InstancedMesh(new T.PlaneGeometry(2,2),mat,60)
  layer.instanceMatrix.setUsage(T.DynamicDrawUsage)
  layer.frustumCulled=false;layer.renderOrder=5
  parent.add(layer)
  const m=new T.Matrix4(),col=new T.Color()
  function puff(x,y,z,r,opacity,heat=0){
    if(layer.count>=60)return
    m.makeScale(r,r,r).setPosition(x,y,z)
    layer.setMatrixAt(layer.count,m)
    layer.setColorAt(layer.count++,col.setRGB(heat,opacity,0))
  }
  const bursts=[]
  const spot=new V()
  return {reset(){bursts.length=0},step(f,t,camera){
    layer.count=0
    mat.uniforms.time.value=t
    const low=f.lowDetail
    for(const e of f.events||[])if(e.type==='explode'&&e.kind!=='smoke'){
      if(bursts.length>=6)bursts.shift()
      bursts.push({...e,at:t})
    }
    for(let k=bursts.length-1;k>=0;k--){
      const b=bursts[k],u=(t-b.at)/.73
      if(u>=1){bursts.splice(k,1);continue}
      const r=(b.kind==='mine'?1.92:2.84)*Math.min(1,.42+u*3.7)
      const heat=Math.max(0,1.16-u*2.8)
      const count=low?2:4
      for(let j=0;j<count;j++){
        const a=b.device+j*2.21,rise=r*(.34+u+j*.083)
        puff(b.x+.31*r*Math.sin(a),b.y+rise,b.z+.31*r*Math.cos(a),r*(.65+j*.077),.87*(1-u),Math.min(1,heat))
      }
    }
    for(const smoke of f.clouds||[]){
      const {x,y,z,r,id}=smoke
      if(r<.08)continue
      spot.set(x,y,z)
      const d=spot.distanceTo(camera.position)
      if(d<r){
        // Cover the field of view even when the cloud centre is behind us.
        spot.set(0,0,-.079).applyQuaternion(camera.quaternion).add(camera.position)
        puff(spot.x,spot.y,spot.z,.21*Math.max(camera.aspect,1),1)
        break
      }
      puff(x,y,z,1.22*r,1)
      if(!low&&d>1.55*r)for(let i=0;i<4;i++){
        const a=id*3.41+i*1.57+t*.12
        puff(x+.49*r*Math.cos(a),y+.36*r*Math.sin(a*2.5),z+.45*r*Math.sin(a),.73*r,.65)
      }
    }
    layer.visible=layer.count>0
    if(layer.visible)layer.instanceMatrix.needsUpdate=layer.instanceColor.needsUpdate=true
  }}
}
export function deviceArt(scene){
  const group=new T.Group()
  scene.add(group)
  const hardware=gadgets(group),fog=billows(group)
  let until=0
  return {clear(){
    fog.reset();until=0;group.visible=false
  },step(f,t,camera,dt){
    for(const e of f.events||[])if(e.type==='explode')until=t+.78
    group.visible=t<until||!!f.devices?.length||!!f.clouds?.length
    if(group.visible){
      hardware(f,t,dt)
      fog.step(f,t,camera)
    }
  }}
}
