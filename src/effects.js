import * as T from 'three'

// The minimap and both racing views use the same friendly circle / hostile
// diamond key. Prebake the falloff so small markers don't run a blur filter
// or build a new gradient every frame on a phone.
const marks=['#ff3141','#ffffff'], falloff=[]
export function signalLight(c,ally,x,y,w,h=w){
  const id=ally?1:0
  if(!falloff[id]){
    const sprite=document.createElement('canvas')
    sprite.width=sprite.height=64
    const g=sprite.getContext('2d'),bloom=g.createRadialGradient(32,32,0,32,32,32)
    bloom.addColorStop(0,marks[id]+'eb')
    bloom.addColorStop(.38,marks[id]+'74')
    bloom.addColorStop(1,marks[id]+'00')
    g.fillStyle=bloom;g.fillRect(0,0,64,64)
    falloff[id]=sprite
  }
  c.drawImage(falloff[id],x-w*.5,y-h*.5,w,h)
}

export function riderTag(c,ally,color,x,y,text,width,compact){
  const tint=marks[ally?1:0]
  if(text){
    const left=x-width/2,top=y-(compact?21:23),h=compact?15:17
    signalLight(c,ally,x,top+h*.5,width+16,h+13)
    c.fillStyle=ally?'#060b18e8':'#230711e8';c.fillRect(left,top,width,h)
    c.fillStyle=color;c.fillRect(left,top,2,h)
    c.fillStyle=ally?'#ffffff':'#ffb5b8';c.fillText(text,x,top+h*.5+.5)
  }
  signalLight(c,ally,x,y,23)
  c.beginPath()
  if(ally)c.arc(x,y,3.5,0,Math.PI*2)
  else{c.moveTo(x,y-4.7);c.lineTo(x+4.7,y);c.lineTo(x,y+4.7);c.lineTo(x-4.7,y);c.closePath()}
  c.lineWidth=4;c.strokeStyle='#0a081ce6';c.stroke()
  c.strokeStyle=tint;c.lineWidth=2.25;c.stroke()
}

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
  const lamps=colors.map(x=>new T.Color(x).convertLinearToSRGB())
  const friendly=new T.Color(1,1,1),hostile=new T.Color(1,.025,.056)
  const amber=new T.Color(1,.46,.11),ice=new T.Color(.67,.89,1)
  walls.visible=false;walls.frustumCulled=false;walls.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(walls)

  // One buffer and one draw for the moving bolts, incandescent spall,
  // muzzle bloom, brake glow and hot air immediately behind the turbine.
  const max=384,packed=new Float32Array(max*12)
  const stream=new T.InstancedInterleavedBuffer(packed,12).setUsage(T.DynamicDrawUsage)
  const quads=new T.InstancedBufferGeometry()
  quads.setIndex([0,1,2,0,2,3])
  quads.setAttribute('position',new T.Float32BufferAttribute([0,-1,0,1,-1,0,1,1,0,0,1,0],3))
  for(const [n,offset] of [['origin',0],['endPoint',4],['ink',8]])
    quads.setAttribute(n,new T.InterleavedBufferAttribute(stream,4,offset))
  const shader=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
    vertexShader:`
      attribute vec4 origin,endPoint,ink;
      varying vec2 coord;
      varying vec4 light;
      varying float style;
      void main(){
        style=endPoint.w;
        vec4 start=viewMatrix*vec4(origin.xyz,1.);
        vec4 finish=viewMatrix*vec4(endPoint.xyz,1.);
        vec4 p=mix(start,finish,position.x);
        float size=origin.w;
        coord=vec2(position.x*2.-1.,position.y);
        if(style==1.||style==3.){
          p.xy+=size*coord;
        }else if(style==2.){
          // A pool lies flat on the road and recedes in perspective.
          p+=viewMatrix*vec4(size*coord.x,0.,size*coord.y,0.);
        }else{
          vec2 axis=(finish.xy*start.z-start.xy*finish.z);
          vec2 normal=vec2(-axis.y,axis.x)*inversesqrt(max(.00001,dot(axis,axis)));
          p.xy+=normal*position.y*max(size,-p.z*.0023);
        }
        light=ink;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 coord;
      varying vec4 light;
      varying float style;
      void main(){
        float d=abs(coord.y);
        float longFade=1.-coord.x*coord.x;
        vec3 radiance;
        if(style>.5){
          float r=dot(coord,coord);
          float fall=max(0.,1.-r);
          float center=max(0.,1.-12.*r);
          radiance=light.rgb*fall*fall*fall;
          if(style<1.5)radiance+=vec3(1.,.95,.91)*center*center;
        }else{
          float core=max(0.,1.-d*6.);
          float fringe=1.-d;
          radiance=(light.rgb*fringe*fringe*fringe + vec3(1.,.97,.92)*core)*min(1.,max(0.,longFade)*5.);
        }
        gl_FragColor=vec4(radiance*light.w,1.);
      }`
  })
  shader.forceSinglePass=true
  const bolts=new T.Mesh(quads,shader)
  bolts.frustumCulled=false;bolts.visible=false;bolts.renderOrder=4;scene.add(bolts)
  let used=0,blocks=null
  const transform=new T.Object3D()
  function streak(x,y,z,X,Y,Z,size,c,brightness,style=0){
    if(used>=packed.length)return
    packed[used++]=x;packed[used++]=y;packed[used++]=z;packed[used++]=size
    packed[used++]=X;packed[used++]=Y;packed[used++]=Z;packed[used++]=style
    packed[used++]=c.r;packed[used++]=c.g;packed[used++]=c.b;packed[used++]=brightness
  }
  function spot(x,y,z,size,col,power,kind=1){
    streak(x,y,z,x,y,z,size,col,power,kind)
  }
  const flashes=[],shots=[],wrecks=[]
  const sparks=Array.from({length:160},()=>({until:0}))
  let head=0
  function burst(x,z,t,c,count,force){
    for(let i=0;i<count;i++){
      const a=sparks[head]
      head=(head+1)%sparks.length
      const phi=Math.random()*Math.PI*2,speed=(3+Math.random()*10)*force
      a.x=x;a.z=z;a.start=t;a.duration=.125+Math.random()*.34*force
      a.until=t+a.duration;a.color=i%3===0?c:amber
      a.vx=Math.cos(phi)*speed;a.vz=Math.sin(phi)*speed;a.vy=(Math.random()*8-1)*force
    }
  }
  function ignite(m,bearing,t){
    if(!Number.isFinite(bearing))return
    flashes.push({id:m.id,color:m.color,dir:bearing*Math.PI/2,weapon:m.weapon,t})
    if(flashes.length>12)flashes.shift()
  }
  function paint(f,t,previewUntil,chase,reduced,visible,compact=false){
    if(!f){
      bolts.visible=walls.visible=false;shots.length=flashes.length=wrecks.length=0
      blocks=null
      for(const a of sparks)a.until=0
      return
    }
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
    const me=f.me
    used=0
    // Two depth-tested quads per visible bike in the existing effects
    // batch. The body occludes the halo, retaining its individual livery.
    for(const {p,ally,d,covered} of visible){
      if(covered||d>120**2)continue
      const tint=ally?friendly:hostile
      const radius=2.14+Math.min(.96,d*.00021)
      spot(p.x,.066,p.z,radius*1.55,tint,ally?.79:1.15,2)
      spot(p.x,1.01,p.z,radius,tint,ally?.62:.95,3)
    }
    for(const e of f.events){
      if(e.type==='shot'){
        shots.push({e,t})
        const [x,z,X,Z]=e.rays[0]
        if(e.id!==me.id||t>previewUntil)ignite(e,Math.atan2(X-x,z-Z)*2/Math.PI,t)
        if(!reduced)for(const [, ,tx,tz,hit] of e.rays)
          if((tx-me.x)**2+(tz-me.z)**2<90**2)burst(tx,tz,t,lamps[e.color],hit?12:4,hit?.88:.38)
      }else if(e.type==='crash'&&(e.x-me.x)**2+(e.z-me.z)**2<115**2){
        wrecks.push({e,t})
        if(!reduced)burst(e.x,e.z,t,lamps[e.color],e.id===me.id?49:34,1.25)
      }
    }
    for(let i=flashes.length-1;i>=0;i--){
      const q=flashes[i],age=(t-q.t)/.103
      if(age>1){flashes.splice(i,1);continue}
      const rider=q.id===me.id?me:f.players.find(p=>p.id===q.id)
      if(!rider||rider.dead)continue
      const dx=Math.sin(q.dir),dz=-Math.cos(q.dir),c=lamps[q.color]
      const x=(rider===me?chase.x:rider.x)+dx*1.74,z=(rider===me?chase.z:rider.z)+dz*1.74
      const power=1-Math.max(0,age)
      const radius=q.weapon===2?.84:.57
      spot(x,1.25,z,radius*power+.18,c,power)
      spot(x,.055,z,2.43,c,power*.68,2)
      streak(x,1.25,z,x+dx*1.92,1.18,z+dz*1.92,radius*.36,c,power*1.5)
    }
    for(let i=shots.length-1;i>=0;i--){
      const {e,t:start}=shots[i],lance=e.weapon===1,spread=e.weapon===2
      const age=(t-start)/(lance?.245:spread?.125:.156)
      if(age>=1){shots.splice(i,1);continue}
      const c=lamps[e.color],k=1-age
      for(const [x,z,X,Z,hit] of e.rays){
        const dx=X-x,dz=Z-z,len=Math.hypot(dx,dz)
        if(len<.05)continue
        const muzzle=Math.min(.7,1.65/len)
        const lead=lance?1:Math.min(1,.24+age*2.75)
        const tail=lance?muzzle:Math.min(1,Math.max(muzzle,lead-(spread?.28:.19)+Math.max(0,age-.5)*.39))
        const r=lance?.33:spread?.124:.19
        const tx=x+dx*lead,tz=z+dz*lead
        streak(x+dx*muzzle,1.16,z+dz*muzzle,tx,1.15,tz,r*k,c,k*(lance?1.38:.42))
        if(tail<lead&&!lance)streak(x+dx*tail,1.17,z+dz*tail,tx,1.15,tz,r*1.16,c,k*1.68)
        if(lead<1)spot(tx,1.15,tz,r*2.1,c,1.34)
        if(hit||lead===1)spot(X,1.15,Z,(hit?.95:.47)*k,c,k)
        if(lance||!spread)streak(x+dx*muzzle,.06,z+dz*muzzle,tx,.06,tz,.41,c,k*.15)
      }
    }
    for(let i=wrecks.length-1;i>=0;i--){
      const {e,t:start}=wrecks[i],age=(t-start)/.62
      if(age>=1){wrecks.splice(i,1);continue}
      const energy=(1-age)**2,c=lamps[e.color]
      spot(e.x,.05,e.z,6+4*age,c,energy*1.3,2)
      spot(e.x,1.3+age,e.z,1.56+age*3,c,energy*.68)
      if(!reduced){
        spot(e.x,1.24+age*.6,e.z,1.36+age*1.24,amber,energy*1.22)
        streak(e.x-5,1.14,e.z,e.x+5,1.14,e.z,.15,c,energy)
      }
    }
    for(const p of f.players){
      if(p.dead||p.out)continue
      const own=p===me,a=own?chase.bodyYaw:-p.dir*Math.PI/2
      const power=own?chase.throttle:p.boost>0?1:0
      const sx=Math.sin(a),sz=Math.cos(a),c=lamps[p.color]
      const rearX=(own?chase.x:p.x)+sx*1.88,rearZ=(own?chase.z:p.z)+sz*1.88
      spot(rearX,.063,rearZ,1.7+power*.86,c,.33+power*.56,2)
      if(own&&!compact){
        // Two staggered pools on the tarmac follow steering, not the
        // trailing camera. Warm rear wash stays fixed to the contact patch.
        const beam=f.map===1?.064:.156
        spot(chase.x-sx*6.3,.036,chase.z-sz*6.3,5.2,ice,beam,2)
        spot(chase.x-sx*3.4,.038,chase.z-sz*3.4,2.8,ice,beam*.75,2)
        spot(rearX,.057,rearZ,2.42,hostile,.17+.08*power,2)
        const lean=chase.bank
        if(!reduced&&p.speed>0){
          // Tire mist, powder and hot grit peel away from the wheel.
          // Analytic trajectories stay deterministic through frame skips.
          const grit=f.map===2,drift=f.map===1
          const intensity=.36+Math.abs(lean)+.4*power
          for(let i=0;i<14;i++){
            const sign=i%2===0?-1:1
            const age=(t*3.2+i*.618034)%1,fall=1-age
            const side=sign*(.184+age*(.48+.176*(i%4)))-age*lean*1.09
            const d=age*1.85-.27,h=.081+age*fall*(1+i%4*.49)
            const x=rearX+sx*d+sz*side,z=rearZ+sz*d-sx*side
            if(grit)streak(x,h,z,x+sx*.19,h-.043,z+sz*.19,.026,amber,fall*intensity*.9)
            else spot(x,h,z,.19+.61*age,ice,fall*intensity*(drift?.43:.215),3)
          }
        }
      }
      if(!own&&power<.04)continue
      // Rotate the actual exhaust sockets with the chassis. The twin-jet
      // kit sits lower and wider, especially noticeable mid-corner.
      const twin=p.kit===3,apex=p.model===4
      const span=twin?.64:apex?.484:own?.359:.323
      const high=twin?.99:apex?1.364:own?1.332:1.31
      const depth=twin?1.875:apex?1.848:own?1.625:1.566
      const bank=own?chase.bank:reduced?0:-.4*(p.steering||0)
      const sin=Math.sin(bank),cos=Math.cos(bank)
      for(let sign=-1;sign<=1;sign+=2){
        const side=span*sign*cos-high*sin
        const x=rearX+sx*(depth-1.88)+sz*side,z=rearZ+sz*(depth-1.88)-sx*side
        const y=high*cos+span*sign*sin+(own?chase.fork+.035*Math.abs(bank):0)
        spot(x,y,z,.18+power*.26,c,.48+power)
        if(power>.06){
          const l=(1.96+.23*Math.sin(t*42+sign))*power
          streak(x,y,z,x+sx*l,y-.17,z+sz*l,.21,c,1.24)
          streak(x,y,z,x+sx*l*.66,y-.12,z+sz*l*.66,.095,ice,1.34)
        }
      }
    }
    if(!reduced)for(const a of sparks){
      if(a.until<=t)continue
      const dt=t-a.start
      const x=a.x+dt*a.vx,y=1.07+dt*(a.vy-dt*13),z=a.z+dt*a.vz
      if(y<.03)continue
      streak(x,y,z,x-.025*a.vx,y-.025*(a.vy-dt*26),z-.025*a.vz,.054,a.color,(1-dt/a.duration)*1.85)
    }
    bolts.visible=used>0
    quads.instanceCount=used/12
    if(used){
      stream.clearUpdateRanges()
      stream.addUpdateRange(0,used);stream.needsUpdate=true
    }
  }
  paint.ignite=ignite
  return paint
}
