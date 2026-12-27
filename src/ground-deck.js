import * as T from 'three'
const PI=Math.PI,V=T.Vector3
const decks=[
  [0xe96d22,0x45d9f3,0xa5b4bd,0x273646,'MERIDIAN'],
  [0x28b8cf,0xabf8ff,0xd1dbe4,0x324c65,'RELAY'],
  [0xb6381e,0xff9b36,0xa18d82,0x432e2b,'FORGE']
]
function random(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}
function canvas(n){
  const a=document.createElement('canvas')
  a.width=a.height=n
  return a.getContext('2d')
}
// A seamless noise octave is generated once, including mipmaps. The sky
// samples the same cloud field at different spatial scales on each planet.
function surface(){
  const rnd=random(19),a=canvas(512),d=a.createImageData(512,512)
  for(let p=0;p<d.data.length;p+=4){
    for(let i=0;i<3;i++)d.data[p+i]=rnd()*255
    d.data[p+3]=255
  }
  a.putImageData(d,0,0)
  const tex=new T.CanvasTexture(a.canvas)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  return tex
}
export function sky(scene){
  const uniforms={mode:{value:0},clock:{value:0},studio:{value:0},grain:{value:surface()}}
  const m=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms,
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z=gl_Position.w*.999997;
      }`,
    fragmentShader:`
      uniform sampler2D grain;
      uniform float mode,clock,studio;
      varying vec3 ray;
      float star(vec2 v,float k){
        vec2 q=v*k;
        vec3 cell=texture2D(grain,(floor(q)+.5)/512.,-8.).rgb;
        float d=length(fract(q)-cell.xy);
        return smoothstep(.958,1.,cell.z)*(1.-smoothstep(0.,.14,d));
      }
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        return texture2D(grain,(i+f*f*(3.-2.*f)+.5)/512.,-4.).x;
      }
      float surface(vec2 p){
        return .48*noise(p)+.24*noise(p*2.23)+.15*noise(p*4.78)+.08*noise(p*12.)+.05*noise(p*24.);
      }
      void main(){
        vec3 r=normalize(ray);
        vec3 glow=mode<.5?vec3(.16,.42,.73):mode<1.5?vec3(.08,.6,.72):vec3(.95,.27,.114);
        vec2 uv=vec2(atan(r.x,-r.z),asin(r.y));
        float skyDust=surface(vec2(r.x+r.z*.7,r.y*2.-r.z*.53)*3.);
        vec3 col=vec3(.012,.025,.071)+glow*skyDust*.137;
        col+=glow*(.17+.31*skyDust)*exp(-abs(r.y)*4.);
        col+=vec3(.83,.91,1.)*(star(uv,56.)*.77+star(uv+7.,137.)*.47);
        vec3 center=normalize(vec3(-.41,.44,-1.));
        if(r.z>0.)center=normalize(vec3(-.26,.26,1.));
        if(studio>.5)center=normalize(vec3(.085,.06,1.));
        vec3 U=normalize(cross(center,vec3(0.,1.,0.))),D=cross(U,center);
        float radius=studio>.5?.335:r.z>0.?.256:.515;
        vec2 q=vec2(dot(r,U),dot(r,D))/radius;
        float d=length(q);
        vec3 sun=normalize(vec3(.74,.63,.17));
        float angle=dot(q,sun.xy);
        if(dot(r,center)>0.){
          col+=(glow*.74+vec3(.17))*exp(-abs(d-1.)*9.)*(.65+.48*angle);
          if(d<1.){
            vec3 n=vec3(q,sqrt(1.-d*d));
            vec2 a=vec2(atan(n.x,n.z)+clock*.005,asin(q.y));
            a.y+=.19*sin(a.x*.75)+.03*sin(6.*a.x+a.y*16.);
            float rough=surface(a*4.);
            float cover=surface(a*vec2(4.7,33.)+rough*3.);
            float shine=smoothstep(-.2,.76,dot(n,sun));
            vec3 tint=mode>1.5?vec3(.9,.315,.095):glow;
            vec3 cloud=mix(tint*.54,vec3(1.,.968,.91),smoothstep(.28,.82,cover));
            vec3 ocean=mix(tint*.46,vec3(.38,.44,.41),smoothstep(.501,.545,rough));
            vec3 land=mix(ocean,cloud,mode<.5?smoothstep(.42,.72,cover):.82);
            float rim=pow(1.-n.z,3.);
            col=vec3(.025,.048,.1)+land*(.087+shine*.98);
            col+=tint*(rim*.67+pow(d,9.)*.29)+vec3(1.,.95,.88)*pow(d,80.)*(.53+.65*shine);
          }
          vec2 tilted=vec2(.96*q.x+.28*q.y,-.28*q.x+.96*q.y);
          float ring=length(tilted*vec2(1.,4.7));
          if(ring>1.33&&ring<1.97&&(tilted.y<0.||d>=1.)){
            float bands=.53+.34*sin(ring*94.)+.19*sin(ring*233.);
            col=mix(col,vec3(.83,.85,.9),bands*.46);
          }
        }
        vec3 source=normalize(vec3(.7,.33,-.91));
        float s=length(r-source);
        col+=vec3(1.,.77,.49)*(.05/(.035+s*s)+1.-smoothstep(.033,.037,s));
        if(studio>.5)col*=.64;
        gl_FragColor=vec4(col,1.);
      }`})
  const sphere=new T.Mesh(new T.SphereGeometry(6,24,12),m)
  sphere.frustumCulled=false;sphere.renderOrder=50
  scene.add(sphere)
  return (map,t,dock)=>{uniforms.mode.value=map;uniforms.clock.value=t;uniforms.studio.value=dock?1:0}
}
// Ground shadows are baked once from the exact collision rectangles, not
// redrawn with an extra depth pass every frame.
function deckPaint(plan,name){
  const g=canvas(1024),rnd=random(34)
  g.setTransform(16,0,0,16,512,512)
  g.fillStyle='#8c979d';g.fillRect(-32,-32,64,64)
  for(let i=-32;i<32;i+=4)for(let j=-32;j<32;j+=4){
    g.fillStyle='rgba(30,45,65,'+(rnd()*.18)+')';g.fillRect(i,j,4,4)
    g.fillStyle='#19232e88';g.fillRect(i,j,.069,4);g.fillRect(i,j,4,.07)
    g.fillStyle='#dee3df80';g.fillRect(i+.073,j,.053,4)
    g.strokeStyle='#33434b94';g.lineWidth=.04;g.strokeRect(i+.22,j+.23,.38,.24)
  }
  g.fillStyle='#deb04f'
  for(const side of [-1,1]){
    g.fillRect(side*3.42,-32,.143,64)
    g.fillRect(-32,side*3.42,64,.143)
    g.fillStyle='#e6e6db'
    for(let i=-32;i<32;i++){
      g.fillRect(i,side*3.15,.45,.08)
      g.fillRect(side*3.15,i,.08,.45)
    }
    g.fillStyle='#deb04f'
  }
  for(let i=0;i<4;i++){
    g.rotate(PI/2)
    g.fillStyle='#222c35';g.fillRect(-31,29.3,62,1.14)
    g.fillStyle='#deb04f'
    for(let k=-31;k<31;k++)g.fillRect(k,29.6,.17,.57)
    g.fillStyle='#e7e2d1';g.font='bold 1.18px sans-serif';g.textAlign='center'
    g.fillText(name+'  /  0'+(1+i),0,28,10)
    for(let k=10;k<24;k+=3){
      g.beginPath();g.moveTo(-.69,k);g.lineTo(0,k-.58);g.lineTo(.69,k)
      g.strokeStyle='#e7e2d1';g.lineWidth=.16;g.stroke()
    }
  }
  for(const [x,z,w,d,h,type] of plan){
    if(type!=='solid')continue
    g.fillStyle='#1326448c'
    g.beginPath()
    for(const [u,v,j] of [[-1,-1,0],[1,-1,0],[1,1,0],[1,1,1],[-1,1,1],[-1,-1,1]])
      g.lineTo(x+w*u*.5-j*h*.84,z+d*v*.5+j*h*1.17)
    g.fill()
    for(let i=0;i<7;i++){
      const a=i*.077+.06
      g.fillStyle='#0710202a';g.fillRect(x-w/2-a,z-d/2-a,w+2*a,d+2*a)
    }
  }
  const tex=new T.CanvasTexture(g.canvas)
  tex.flipY=false;tex.anisotropy=4;return tex
}
function deck(plan,name){
  return new T.Mesh(new T.PlaneGeometry(64,64).rotateX(-PI/2),new T.ShaderMaterial({
    uniforms:{stamp:{value:deckPaint(plan,name)},grain:{value:surface()}},
    vertexShader:`
      varying vec3 p;
      void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:`
      uniform sampler2D stamp,grain;
      varying vec3 p;
      void main(){
        vec3 eye=normalize(cameraPosition-p);
        vec3 c=texture2D(stamp,p.xz/64.+.5).rgb;
        float n=texture2D(grain,p.xz*.28).x;
        float grime=texture2D(grain,p.xz*.012).r;
        float spec=pow(max(0.,dot(eye,normalize(vec3(-.7,.36,.91)))),27.);
        float edge=pow(1.-eye.y,4.);
        c=c*(.71+.24*n+.13*grime)+spec*vec3(.65,.46,.26)*(.52+.44*grime);
        c+=vec3(.057,.09,.12)*edge;
        gl_FragColor=vec4(c,1.);
      }`}))
}
function hullMaterial(){
  const uniforms={grain:{value:surface()}}
  return new T.ShaderMaterial({uniforms,
    vertexShader:`
      varying vec3 p,n,base,local;
      void main(){
        vec4 at=instanceMatrix*vec4(position,1.);
        p=at.xyz;n=normalize(mat3(instanceMatrix)*normal);
        base=instanceColor;local=position;
        gl_Position=projectionMatrix*viewMatrix*at;
      }`,
    fragmentShader:`
      varying vec3 p,n,base,local;
      uniform sampler2D grain;
      void main(){
        vec3 view=cameraPosition-p;
        vec3 dir=normalize(view);
        vec3 light=normalize(vec3(.7,.7,-.91));
        vec2 uv=vec2(p.x+p.z,p.y+p.z*abs(n.y));
        vec2 cell=fract(uv*vec2(.54,.84));
        vec2 rim=abs(cell-.5);
        float dust=texture2D(grain,uv*.113).r;
        float scuff=texture2D(grain,uv*.009).r;
        float trim=(1.-smoothstep(.48,.495,max(rim.x,rim.y)));
        float spec=pow(max(0.,dot(dir,reflect(-light,n))),22.);
        float edge=pow(1.-abs(dot(dir,n)),4.);
        float sun=max(0.,dot(n,light));
        vec3 col=base*(vec3(.47,.56,.68)+vec3(1.25,1.09,.88)*sun)*(.83+.09*trim+.14*dust+.14*scuff);
        col+=vec3(.12,.15,.21)*(edge+.23*scuff);
        col+=vec3(.71,.55,.36)*spec;
        col*=.57+.43*smoothstep(0.,.77,p.y);
        if(base.r>1.||base.g>1.) col=base;
        gl_FragColor=vec4(mix(col,vec3(.26,.39,.56),smoothstep(18.,129.,length(view))*.86),1.);
      }`})
}
export function orbital(plan,map){
  const group=new T.Group(),parts=[],moving=[]
  const [accent,glow,alloy,steel,name]=decks[map]||decks[0]
  const black=0x111924,paper=0xebeeef,rnd=random(7+map)
  const M=new T.Matrix4(),dim=new V(),rgb=new T.Color()
  const forms=[],tints=[]
  function box(x,y,z,w,h,d,c,a=0,b=0){
    M.makeRotationY(a)
    if(b)M.multiply(new T.Matrix4().makeRotationZ(b))
    M.scale(dim.set(w,h,d)).setPosition(x,y,z)
    forms.push(M.clone())
    if(c===glow)rgb.setRGB(.61,1.13,1.3)
    else if(c===-1)rgb.setRGB(1.42,.5,.13)
    else rgb.set(c).convertLinearToSRGB()
    tints.push(rgb.clone())
  }
  group.add(deck(plan,name))
  function sector(x,z,w,d,h,i,type){
    const panel=type==='panel',glass=type==='glass'
    const long=w>d
    const low=panel||glass
    const base=low?black:i%3===2?accent:alloy
    const min=forms.length
    if(!glass)box(x,h/2,z,w,h,d,panel?accent:base)
    if(!low){
      box(x,h*.08,z,w+.083,h*.16,d+.083,steel)
      box(x,h-.085,z,w+.12,.17,d+.12,steel)
      box(x,h-.28,z,w+.066,.049,d+.066,black)
      for(const s of [-1,1])for(const k of [-1,1]){
        const X=x+s*(w/2-.13),Z=z+k*(d/2-.13)
        box(X,h/2,Z,.37,h+.08,.37,steel)
        box(X,h*.22,Z,.396,.34,.396,accent)
        box(X,h-.56,Z,.407,.14,.407,glow)
      }
      if(h>4){
        box(x,h+.17,z,w*.72,.34,d*.72,black)
        for(let j=0;j<6;j++)box(x+w*(j-2.5)*.09,h+.42,z,.12,.25,d*.53,steel)
        box(x+.5,h+1.01,z,.086,2.15,.086,steel)
        box(x+.5,h+2.1,z,.12,.1,.12,-1)
      }
    }
    for(const flip of low?[!long]:[false,true]){
      const a=flip?PI/2:0,l=flip?d:w,depth=flip?w:d
      for(const s of [-1,1]){
        const plate=(u,y,v,W,H,D,c,b=0)=>box(
          x+(flip?s*(depth/2+v):u),y,z+(flip?-u:s*(depth/2+v)),W,H,D,c,a,b)
        if(low){
          for(const k of [-1,1])plate(k*(l/2-.08),h/2,.005,.15,h,.03,steel)
          for(const y of [.13,h-.135])plate(0,y,.01,l,.265,.06,black)
          if(glass){
            plate(0,h-.27,.025,l,.054,.09,glow)
            for(let u=-l/2+.19;u<l/2;u+=.4)plate(u,h*.43,.02,.17,.035,.016,paper)
          }else{
            for(let j=0;j<l*.86;j++)plate(j*1.1-l*.5+.42,h/2,.03,.1,h-.45,.11,steel)
            plate(0,h*.48,.067,l,.23,.029,paper)
            for(let j=0;j<9;j++)plate((j-4)*.31,h*.48,.084,.162,.177,.026,black,-.53)
          }
          continue
        }
        const count=Math.max(1,Math.floor(l/2.6))
        for(let j=0;j<count;j++){
          const L=(l-.72)/count,u=(j+.5-count*.5)*L
          plate(u,h*.54,.008,L-.035,h*.63,.036,steel)
          plate(u,h*.54,.031,L-.159,h*.59,.041,base)
          plate(u,h*.718,.063,L-.3,h*.14,.038,black)
          for(let k=0;k<5;k++)plate(u,h*(.658+k*.029),.089,L-.37,h*.012,.023,steel)
          for(const k of [-1,1]){
            plate(u+k*(L*.5-.22),h*.44,.06,.068,h*.321,.068,steel)
            plate(u+k*(L*.5-.22),h*.438,.098,.029,h*.139,.023,black)
          }
          plate(u,h*.29,.065,L*.53,.135,.052,steel)
          plate(u-L*.105,h*.29,.098,L*.23,.055,.018,glow)
          if(i%2===0){
            plate(u,h*.536,.064,L*.6,.19,.046,i%3===2?paper:accent)
            for(let k=0;k<3;k++)plate(u+.086*(k-1),h*.536,.091,.057,.191,.021,black,-.36)
          }else{
            for(const k of [-1,1])plate(u+k*L*.18,h*.47,.069,L*.364,.107,.048,steel,-k*.45)
          }
        }
      }
    }
    if(glass){
      const pane=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshBasicMaterial({
        color:0x4ad8f1,transparent:true,opacity:.32,depthWrite:false,toneMapped:false}))
      pane.position.set(x,h/2,z);group.add(pane);parts.push({i,pane})
    }
    if(low)moving.push({i,min,max:forms.length,hidden:false})
  }
  plan.forEach(([x,z,w,d,h,type],i)=>sector(x,z,w,d,h,i,type))
  // Shoulder-height retaining rails keep the central sightlines open.
  for(let i=0;i<4;i++){
    const a=i*PI/2,cs=Math.cos(a),sn=Math.sin(a)
    const wall=(u,y,v,w,h,d,c,b=0)=>box(u*cs+v*sn,y,v*cs-u*sn,w,h,d,c,a,b)
    wall(0,.88,32.42,64.9,1.8,.81,steel)
    wall(0,1.77,32.36,64.9,.122,.72,accent)
    wall(0,1.45,32,64,.034,.06,glow)
    for(let j=-30;j<=30;j+=4){
      wall(j,.761,32,3.89,1.28,.071,alloy)
      wall(j,.716,31.95,2.96,.23,.05,steel)
      wall(j,.72,31.91,1.87,.06,.062,black)
      wall(j,.776,32.12,.35,1.65,.46,steel)
    }
    for(const s of [-1,1]){
      const u=s*21
      wall(u,5.5,39,5.4,13,7,steel)
      wall(u,11,39,6.2,2.3,7.6,alloy)
      wall(u,12.31,39,6.7,.24,7.9,accent)
      wall(u,13.6,39,.08,5,.14,steel)
      wall(u,16.12,39,.138,.14,.14,-1)
      wall(u,7.2,35.41,2.8,4.5,.3,black)
      for(let k=-1;k<=1;k++)wall(u+k*.7,7.16,35.16,.12,3.8,.2,glow)
      wall(u,11,35.14,4.77,.84,.31,steel)
      wall(u,10.73,34.91,4.6,.042,.17,glow)
      wall(s*15.2,5.9,39,1.3,14.91,3.38,alloy,s*.79)
    }
    wall(0,10.74,40,41,.77,1.25,black)
    wall(0,11.93,40,41,.34,1.33,alloy)
    for(let k=-9;k<10;k++)wall(k*2,11.39,40,.16,2,1,accent,k%2?.97:-.97)
    // Outlying orbital modules and arrays.
    for(let j=0;j<23;j++){
      const x=rnd()*158-79,h=2+rnd()**3*25,z=71+27*rnd()
      wall(x,h*.5-3,z,4+rnd()*10,h+6,7,steel)
      wall(x,h*.52,z-3.6,2.4,h*.63,.42,black)
      wall(x,h*.58,z-3.85,.19,h*.41,.24,glow)
      wall(x,h+.35,z,4,.75,4,accent)
      wall(x,h+1.68,z,.09,3.2,.09,steel)
    }
  }
  const hull=new T.InstancedMesh(new T.BoxGeometry(),hullMaterial(),forms.length)
  forms.forEach((m,i)=>{hull.setMatrixAt(i,m);hull.setColorAt(i,tints[i])})
  group.add(hull)
  const band=new T.Group();group.add(band)
  const bandMaterial=new T.MeshBasicMaterial({transparent:true,opacity:.93,toneMapped:false,side:T.DoubleSide,depthWrite:false})
  const stripe=new T.Mesh(new T.RingGeometry(.941,1,64),bandMaterial)
  stripe.rotation.x=-PI/2;band.add(stripe)
  const ticks=new T.Mesh(new T.RingGeometry(1.022,1.071,48),bandMaterial)
  ticks.rotation.x=-PI/2;band.add(ticks)
  const beacon=new T.Mesh(new T.OctahedronGeometry(.095),bandMaterial)
  beacon.position.y=.61;band.add(beacon)
  const gone=new T.Matrix4().makeScale(0,0,0)
  return {group,update(f,t){
    for(const {i,pane} of parts)pane.visible=!f.broken?.includes(i)
    for(const p of moving){
      const hide=!!f.broken?.includes(p.i)
      if(hide===p.hidden)continue
      p.hidden=hide
      for(let i=p.min;i<p.max;i++)hull.setMatrixAt(i,hide?gone:forms[i])
      hull.instanceMatrix.needsUpdate=true
    }
    band.visible=!!f.zone
    if(f.zone){
      const z=f.zone
      band.position.set(z.x,.025,z.z)
      band.scale.setScalar(z.r)
      ticks.scale.setScalar(1+Math.sin(t*3.8)*.013)
      beacon.rotation.y=t
      bandMaterial.color.set(z.contested?0xffac3d:!z.team?0x5bf8ff:z.team===f.me.team?0xedffff:0xff3246)
    }
  }}
}
