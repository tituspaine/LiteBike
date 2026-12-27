import * as T from 'three'

// Short-lived rider barricades. Static architecture lives in district.js.
// The sensor stripes are rendered in metres so scaled models don't stretch.
export function effects(scene,colors){
  const box=new T.BoxGeometry()
  const wallShader=new T.ShaderMaterial({
    uniforms:{clock:{value:0}},
    vertexShader:`
      varying vec3 p,n,paint,size;
      void main(){
        vec4 w=instanceMatrix*vec4(position,1.);
        size=vec3(length(instanceMatrix[0].xyz),instanceMatrix[1].y,length(instanceMatrix[2].xyz));
        p=position*size;paint=instanceColor;n=normal;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:`
      varying vec3 p,n,paint,size;
      uniform float clock;
      void main(){
        vec3 edge=size*.5-abs(p)+abs(n)*999.;
        float rim=min(edge.x,min(edge.y,edge.z));
        float y=p.y+size.y*.5;
        float x=p.z+p.x;
        float flash=.5+.5*sin(clock*4.+x*1.21);
        float pane=step(.951,fract(x*.42));
        float bars=step(.65,fract(x*.83-y*.73))*step(.39,y)*step(y,1.02);
        float grid=step(.86,fract(y*4.))*.06;
        vec3 base=vec3(.062,.08,.132)+paint*(.077+grid+.11*pane+.7*bars);
        if(size.y<2.7)base+=paint*(.26+.16*flash+.38*step(.87,fract(x*.27+clock*.28)));
        if(n.y>.5)base=paint*.36+vec3(.16);
        float trim=1.-smoothstep(.06,.14,rim);
        gl_FragColor=vec4(base+paint*(trim+.44*exp(-rim*3.))+.3*trim,1.);
      }`
  })
  const walls=new T.InstancedMesh(box,wallShader,48)
  const beam=new T.InstancedMesh(box,new T.MeshBasicMaterial({toneMapped:false,depthWrite:false,transparent:true,blending:T.AdditiveBlending}),144)
  const rich=colors.map(x=>new T.Color(x)),lamps=colors.map(x=>new T.Color(x).convertLinearToSRGB())
  for(const mesh of [walls,beam]){
    mesh.visible=false;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(mesh)
  }
  beam.renderOrder=3
  let latest=[],blocks=null
  const transform=new T.Object3D(),color=new T.Color(),white=new T.Color('#ffffff')
  return (f,t)=>{
    if(!f){beam.visible=walls.visible=false;latest.length=0;blocks=null;return}
    wallShader.uniforms.clock.value=t
    if(blocks!==f.blocks){
      blocks=f.blocks
      let i=0
      for(const b of blocks||[]){
        if(i>=48)break
        const dx=b.x2-b.x,dz=b.z2-b.z
        transform.position.set((b.x+b.x2)/2,1.18,(b.z+b.z2)/2)
        transform.rotation.set(0,Math.atan2(dx,dz),0)
        transform.scale.set(.77,2.36,Math.hypot(dx,dz)+.77)
        transform.updateMatrix()
        walls.setMatrixAt(i,transform.matrix)
        walls.setColorAt(i++,lamps[b.color])
      }
      walls.visible=i>0;walls.count=i;walls.instanceMatrix.needsUpdate=true
      if(i)walls.instanceColor.needsUpdate=true
    }
    for(const e of f.events)if(e.type==='shot')latest.push({e,at:t})
    let i=0
    for(let a=latest.length-1;a>=0;a--){
      const {e,at}=latest[a],age=(t-at)/(e.weapon===1?.3:.20)
      if(age>=1){latest.splice(a,1);continue}
      const k=1-age
      for(const [x,z,x2,z2,hit] of e.rays){
        const dx=x2-x,dz=z2-z,len=Math.hypot(dx,dz)
        if(i>=140||len<.01)continue
        transform.position.set((x+x2)/2,1.15,(z+z2)/2)
        transform.rotation.y=Math.atan2(dx,dz)
        const r=e.weapon===1?.17:e.weapon===2?.078:.12
        for(const s of [3,1,.42]){
          transform.scale.set(r*s*k,r*s*k,len)
          transform.updateMatrix()
          color.copy(s===.42?white:rich[e.color]).multiplyScalar((s===3?.25:1.75)*k)
          beam.setMatrixAt(i,transform.matrix);beam.setColorAt(i++,color)
        }
        // The beam is hitscan. A bright moving core and the ignition
        // flare read separately even when the Pulse trigger is held.
        if(i<=141){
          const advance=Math.min(1,.18+age*3.6)
          transform.position.set(x+dx*advance,1.15,z+dz*advance)
          transform.scale.set(.24*k,.24*k,Math.min(3,len*.16))
          transform.updateMatrix()
          beam.setMatrixAt(i,transform.matrix)
          beam.setColorAt(i++,white)
          if(age<.44){
            const r=(.44-age)*.41
            beam.setMatrixAt(i,transform.matrix.makeScale(r,r,r).setPosition(x,1.15,z))
            beam.setColorAt(i++,rich[e.color])
          }
        }
        if(hit&&i<144){
          const d=.38*k
          beam.setMatrixAt(i,transform.matrix.makeScale(d,d,d).setPosition(x2,1.14,z2))
          beam.setColorAt(i++,white)
        }
      }
    }
    beam.visible=i>0;beam.count=i
    if(i){beam.instanceMatrix.needsUpdate=beam.instanceColor.needsUpdate=true}
  }
}
