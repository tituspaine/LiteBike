import * as T from 'three'
import {terrain} from './terrain.js'
import {routes} from './ground-routes.js'
import {stationSkin} from './station-skin.js'
const PI=Math.PI,V=T.Vector3
const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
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
  const uniforms={mode:{value:0},clock:{value:0},studio:{value:0},low:{value:false},grain:{value:surface()}}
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
      uniform bool low;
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
        if(low)return .67*noise(p)+.33*noise(p*2.23);
        return .48*noise(p)+.24*noise(p*2.23)+.15*noise(p*4.78)+.08*noise(p*12.)+.05*noise(p*24.);
      }
      void main(){
        vec3 r=normalize(ray);
        vec3 glow=mode<.5?vec3(.16,.42,.73):mode<1.5?vec3(.08,.6,.72):vec3(.95,.27,.114);
        vec2 uv=vec2(atan(r.x,-r.z),asin(r.y));
        float skyDust=surface(vec2(r.x+r.z*.7,r.y*2.-r.z*.53)*3.);
        vec3 col=vec3(.012,.025,.071)+glow*skyDust*.137;
        col+=glow*(.17+.31*skyDust)*exp(-abs(r.y)*4.);
        col+=vec3(.83,.91,1.)*(star(uv,56.)*.77+(low?0.:star(uv+7.,137.)*.47));
        // The galaxy band is defined on the sphere, so it also joins up
        // when looking directly above the arena or through the longitude seam.
        vec3 pole=normalize(vec3(.49,-.72,.57));
        float haze=dot(r,pole)+.31*(skyDust-.5);
        float strip=exp(-abs(haze)*15.);
        if(strip>.012){
          vec3 nebula=mix(vec3(.22,.38,.99),vec3(.9,.38,.58),smoothstep(-.4,.4,r.x));
          float knots=low?skyDust:surface(vec2(r.z-r.x,r.y+r.z)*16.);
          col+=nebula*(strip*strip+.48*strip)*(.32*knots+.166*skyDust);
          col+=vec3(.67,.74,.95)*strip*(knots*.166+star(uv+1.87,89.));
        }
        vec3 center=normalize(vec3(-.41,.44,-1.));
        if(r.z>0.)center=normalize(vec3(-.26,.26,1.));
        if(studio>.5)center=normalize(vec3(.085,.06,1.));
        if(studio<.5&&mode>.5&&mode<1.5)center=normalize(vec3(.64,.48,r.z>0.?1.:-1.));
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
            if(mode>.5&&mode<1.5){
              // Ice shelves and broken glaciers, cooler at the terminator.
              float ice=surface(a*vec2(8.,6.)+vec2(rough,cover)*1.73);
              vec3 shelf=mix(vec3(.07,.23,.36),vec3(.71,.96,1.),smoothstep(.38,.66,ice));
              land=mix(shelf,vec3(.88,.97,1.),smoothstep(.62,.81,cover+abs(q.y)*.27));
            }
            if(mode>1.5){
              // Copper storm belts and a warm hurricane eye.
              float storm=length((q-vec2(-.33,-.11))*vec2(.68,1.2));
              float sweep=cos(36.*storm+rough*11.)*.12*(1.-smoothstep(.11,.24,storm));
              vec3 gas=mix(vec3(.53,.13,.044),vec3(.98,.63,.305),smoothstep(.35,.65,cover+sweep));
              land=mix(gas,vec3(.98,.93,.76),smoothstep(.5,.82,cover+.21*rough));
            }
            float rim=pow(1.-n.z,3.);
            col=vec3(.025,.048,.1)+land*(.087+shine*.98);
            col+=tint*(rim*.67+pow(d,9.)*.29)+vec3(1.,.95,.88)*pow(d,80.)*(.53+.65*shine);
          }
          vec2 tilted=vec2(.96*q.x+.28*q.y,-.28*q.x+.96*q.y);
          float ring=length(tilted*vec2(1.,4.7));
          if((mode<.5||mode>1.5)&&ring>1.33&&ring<1.97&&(tilted.y<0.||d>=1.)){
            float bands=.53+.34*sin(ring*94.)+.19*sin(ring*233.);
            col=mix(col,vec3(.83,.85,.9),bands*.46);
          }
        }
        // A smaller relay moon sits above the east-facing spawn.
        if(studio<.5&&r.x>.5){
          vec3 orbit=normalize(vec3(1.,.36,.115));
          vec3 tangent=normalize(cross(vec3(0.,1.,0.),orbit));
          vec2 cr=vec2(dot(r,tangent),dot(r,cross(orbit,tangent)))/.154;
          float d2=length(cr);
          if(d2<1.){
            float h=sqrt(1.-d2*d2);
            vec3 moonN=vec3(cr,h);
            float ice=surface(cr*3.+7.);
            col=(vec3(.46,.43,.46)+glow*.44)*(.46+ice)*(.15+max(0.,dot(moonN,vec3(.72,.55,.39))));
            col+=vec3(.75,.86,1.)*pow(d2,22.)*.31;
          }else col+=glow*exp((1.-d2)*11.)*.21;
        }
        vec3 source=normalize(vec3(.7,.33,-.91));
        float s=length(r-source);
        // Roll off the glare so the limb of a sunlit planet stays visible.
        col+=vec3(1.,.77,.49)*(.028/(.035+s*s)+1.-smoothstep(.033,.037,s));
        vec3 shoulder=max(col-.74,vec3(0.));
        col=min(col,vec3(.74))+.26*shoulder/(.26+shoulder);
        if(studio>.5)col*=.64;
        gl_FragColor=vec4(col,1.);
      }`})
  const sphere=new T.Mesh(new T.SphereGeometry(6,24,12),m)
  sphere.frustumCulled=false;sphere.renderOrder=50
  scene.add(sphere)
  return (map,t,dock,low=false)=>{uniforms.low.value=low;uniforms.mode.value=map;uniforms.clock.value=reduced?0:t;uniforms.studio.value=dock?1:0}
}
// Ground shadows are baked once from the exact collision rectangles, not
// redrawn with an extra depth pass every frame.
function deckPaint(plan,name,range,site){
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
  // Readable lane cues on the approach. A short line points to the inner
  // breach and a second bypasses it along the shielded perimeter.
  g.save()
  for(let s=0;s<2;s++){
    g.rotate(PI)
    g.fillStyle='#f2f3da';g.textAlign='center';g.font='bold 1.2px sans-serif'
    if(range){
      g.fillText('BALLISTICS',0,13,8)
      for(let j=-25;j<=25;j+=5){
        g.fillRect(j,-2.2,.1,4.4)
        g.fillText(Math.abs(j)+' M',j,3.1,3)
      }
    }else{
      g.fillText('01   /   FAST',0,23.68,6)
      for(const side of [-1,1]){
        g.save();g.translate(12*side,26);g.rotate(side*.5*PI)
        g.fillText('02   /   OUTER',0,0,8)
        for(let k=-1;k<2;k++){
          const y=-2+k*.48
          g.strokeStyle='#e7eee4';g.lineWidth=.22
          g.beginPath();g.moveTo(-1,y);g.lineTo(0,y-.35);g.lineTo(1,y);g.stroke()
        }
        g.restore()
      }
    }
  }
  g.restore()
  if(site){
    for(const b of [...site.ramps,...site.decks]){
      const x=b.x-b.w/2,z=b.z-b.d/2
      g.fillStyle='#04122768'
      g.fillRect(x-.06,z+.02,b.w,b.d)
      for(let j=0;j<5;j++){
        g.fillStyle='#03162c19'
        g.fillRect(x-.14*j,z+.11*j,b.w+.13*j,b.d+.055*j)
      }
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
function asteroids(group,map){
  const rnd=random(4187+map),stone=new T.IcosahedronGeometry(1,1)
  const vertices=stone.attributes.position,v=new V()
  for(let i=0;i<vertices.count;i++){
    v.fromBufferAttribute(vertices,i)
    const radius=.82+.16*Math.cos(5*v.x+4*v.z)+.13*Math.sin(v.z*7.1+v.y*4.8)
    vertices.setXYZ(i,v.x*radius,v.y*radius,v.z*radius)
  }
  stone.computeVertexNormals()
  const material=new T.ShaderMaterial({
    vertexShader:`
      varying vec3 rock;
      void main(){
        vec4 at=modelMatrix*instanceMatrix*vec4(position,1.);
        vec3 n=normalize(mat3(modelMatrix*instanceMatrix)*normal);
        float light=dot(n,vec3(.62,.58,-.53));
        float rim=pow(max(0.,1.-abs(dot(n,normalize(cameraPosition-at.xyz)))),3.);
        rock=instanceColor*(.24+max(0.,light)*.71)+vec3(.075,.095,.14)*rim;
        gl_Position=projectionMatrix*viewMatrix*at;
      }`,
    fragmentShader:`
      varying vec3 rock;
      void main(){gl_FragColor=vec4(rock,1.);}`
  })
  const field=new T.InstancedMesh(stone,material,164),pose=new T.Object3D(),tint=new T.Color()
  for(let j=0;j<164;j++){
    const a=rnd()*2*PI,orbit=109+rnd()*123
    const lon=map===1?-.37:.23
    const elevation=(.33+lon*Math.sin(a+.39)+(rnd()-.5)*.22)
    const r=(.004+Math.pow(rnd(),4)*.034)*orbit
    pose.position.set(orbit*Math.cos(a),Math.max(16,elevation*orbit),orbit*Math.sin(a))
    pose.scale.set(r,r*(.49+rnd()*.78),r*(.74+rnd()*.42))
    pose.rotation.set(a,rnd()*PI,rnd()*PI)
    pose.updateMatrix()
    field.setMatrixAt(j,pose.matrix)
    tint.set(map===2?0xdf9966:map===1?0xa5d7f8:0x9795a1).convertLinearToSRGB().multiplyScalar(.31+.48*rnd())
    field.setColorAt(j,tint)
  }
  group.add(field)
  return (low,t)=>{field.count=low?32:164;field.rotation.y=t*.0037}
}
function deck(plan,name,range,site,grain,map){
  return new T.Mesh(new T.PlaneGeometry(64,64).rotateX(-PI/2),new T.ShaderMaterial({
    uniforms:{stamp:{value:deckPaint(plan,name,range,site)},grain:{value:grain},climate:{value:map}},
    vertexShader:`
      varying vec3 p;
      void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:`
      uniform sampler2D stamp,grain;
      uniform float climate;
      varying vec3 p;
      void main(){
        vec3 eye=normalize(cameraPosition-p);
        vec3 c=texture2D(stamp,p.xz/64.+.5).rgb;
        vec3 wear=texture2D(grain,p.xz*.213).rgb;
        vec3 rough=texture2D(grain,p.xz*.014).rgb;
        float n=wear.x;
        float grime=rough.r;
        vec2 plate=fract(p.xz*.25);
        float lip=min(min(plate.x,plate.y),1.-max(plate.x,plate.y));
        float seam=1.-smoothstep(.0,.033,lip);
        vec2 smudge=p.xz*vec2(.042,.004);
        float streak=texture2D(grain,smudge).b;
        float track=smoothstep(.51,.88,.62*streak+.38*rough.z);
        float spec=pow(max(0.,dot(eye,normalize(vec3(-.7,.36,.91)))),27.);
        float edge=pow(1.-eye.y,4.);
        vec3 key=climate<.5?vec3(.94,.77,.58):climate<1.5?vec3(.62,.91,1.):vec3(1.,.48,.19);
        vec3 tint=climate<.5?vec3(.69,.83,.96):climate<1.5?vec3(.66,1.,1.14):vec3(.99,.62,.49);
        float occlusion=smoothstep(.23,.5,c.g);
        vec3 pigment=c*(.44*tint+.43*key)*(.74+.22*n+.15*grime-.17*seam-.26*track);
        vec3 reflection=mix(tint,key,smoothstep(-.2,.65,eye.z));
        float gloss=smoothstep(.45,.75,rough.y*.43+.57*streak);
        float wet=climate>1.5?.16:climate>.5?.46:.29;
        c=pigment+reflection*edge*(.041+wet*gloss)*(.3+.7*occlusion);
        c+=spec*key*(.41+.56*grime)*occlusion;
        float x=abs(p.x),z=abs(p.z);
        float light=climate<.5?abs(z-9.)+max(0.,x-16.):climate<1.5?abs(length(p.xz)-5.):abs(length(p.xz)-3.);
        c+=mix(tint,key,.27)*(.056+.13*gloss)/(1.+light*light);
        gl_FragColor=vec4(c,1.);
      }`}))
}
function hullMaterial(map,accent,glow,grain){
  const uniforms={grain:{value:grain},skin:{value:stationSkin(map,accent,glow)},
    climate:{value:map},low:{value:false},rig:{value:new T.Vector3()}}
  return new T.ShaderMaterial({uniforms,
    vertexShader:`
      varying vec3 p,n,base,local;
      attribute float moduleID;
      uniform vec3 rig;
      varying vec3 face;
      void main(){
        vec4 at=instanceMatrix*vec4(position,1.);
        p=at.xyz;n=normalize(mat3(instanceMatrix)*normal);
        base=instanceColor;local=position;
        // The overhead crane travels along its beam. Antennas and reactor
        // rings rotate about the hub. No transform buffer is re-uploaded.
        if(moduleID==5.)p.x+=sign(p.z)*rig.x;
        if(moduleID==6.){
          mat2 spin=mat2(rig.y,-rig.z,rig.z,rig.y);
          p.xz=spin*p.xz;n.xz=spin*n.xz;
        }
        at.xyz=p;
        float panel=abs(moduleID)>4.?-1.:abs(moduleID)-1.;
        face=vec3((vec2(mod(panel,2.),floor(panel*.5))+.5+
          vec2(position.x*sign(moduleID),-position.y)*.989)*.5,panel);
        gl_Position=projectionMatrix*viewMatrix*at;
      }`,
    fragmentShader:`
      varying vec3 p,n,base,local;
      varying vec3 face;
      uniform float climate;
      uniform bool low;
      uniform sampler2D grain,skin;
      void main(){
        vec3 view=cameraPosition-p;
        vec3 dir=normalize(view);
        vec3 light=normalize(vec3(.7,.7,-.91));
        vec2 uv=vec2(p.x+p.z,p.y+p.z*abs(n.y));
        vec2 cell=fract(uv*vec2(.54,.84));
        vec2 rim=abs(cell-.5);
        vec3 flecks=texture2D(grain,uv*.113).rgb;
        vec3 broad=texture2D(grain,uv*.009).rgb;
        float dust=flecks.r;
        float scuff=broad.r;
        vec2 panel=abs(mix(local.xy,vec2(local.z,local.y),abs(n.x)));
        panel.y=mix(panel.y,abs(local.z),abs(n.y));
        float wear=smoothstep(.47,.502,max(panel.x,panel.y));
        float runoff=low?.32:texture2D(grain,uv*vec2(.026,.002)).g;
        float stain=smoothstep(.56,.93,runoff*.61+broad.b*.39);
        float trim=(1.-smoothstep(.48,.495,max(rim.x,rim.y)));
        float spec=pow(max(0.,dot(dir,reflect(-light,n))),22.);
        float edge=pow(1.-abs(dot(dir,n)),4.);
        float sun=max(0.,dot(n,light));
        vec3 pigment=face.z>-.5?texture2D(skin,face.xy).rgb:base;
        vec3 ambient=climate<.5?vec3(.49,.61,.76):climate<1.5?vec3(.49,.67,.85):vec3(.66,.54,.57);
        vec3 key=climate<.5?vec3(.92,.78,.57):climate<1.5?vec3(.7,.87,1.):vec3(1.13,.66,.4);
        vec3 col=pigment*(ambient+key*sun)*(.79+.1*trim+.093*dust+.141*scuff);
        if(face.z>-.5)col+=pigment*smoothstep(.71,.93,pigment.b)*.26;
        float rimlight=clamp(1.-abs(p.y-2.8)*.64,0.,1.);
        col+=ambient*rimlight*rimlight*.037;
        col=mix(col,vec3(.38,.32,.29),stain*.28);
        col+=vec3(.052,.059,.072)*wear*flecks.g;
        col+=vec3(.12,.15,.21)*(edge+.23*scuff);
        col+=key*spec*.49;
        col*=.57+.43*smoothstep(0.,.77,p.y);
        if(base.r>1.||base.g>1.) col=base;
        vec3 haze=mix(vec3(.23,.34,.49),ambient,.21);
        gl_FragColor=vec4(mix(col,haze,smoothstep(10.,110.,length(view))*.83),1.);
      }`})
}
export function orbital(plan,map,range=false,elevated=false){
  const group=new T.Group(),parts=[],moving=[]
  const [accent,glow,alloy,steel,name]=decks[map]||decks[0]
  const black=0x111924,paper=0xebeeef,rnd=random(7+map)
  const M=new T.Matrix4(),dim=new V(),rgb=new T.Color()
  const forms=[],tints=[],modules=[]
  let joint=0
  function box(x,y,z,w,h,d,c,a=0,b=0,id=0){
    modules.push(id||joint)
    M.makeRotationY(a)
    if(b)M.multiply(new T.Matrix4().makeRotationZ(b))
    M.scale(dim.set(w,h,d)).setPosition(x,y,z)
    forms.push(M.clone())
    if(c===glow)rgb.set(c).convertLinearToSRGB().multiplyScalar(1.26)
    else if(c===-1)rgb.setRGB(1.42,.5,.13)
    else rgb.set(c).convertLinearToSRGB()
    tints.push(rgb.clone())
  }
  const site=elevated?terrain(map):null
  const belt=asteroids(group,map)
  const grain=surface()
  group.add(deck(plan,range?'RANGE':name,range,site,grain,map))
  if(site)routes(group,site,plan,box,accent,glow,grain,map)
  const glazing=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec3 at,axis;
      varying vec2 point;
      void main(){
        point=uv;
        axis=normal;
        at=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(at,1.);
      }`,
    fragmentShader:`
      varying vec3 at,axis;
      varying vec2 point;
      void main(){
        vec3 dir=normalize(at-cameraPosition);
        vec3 refl=reflect(dir,axis);
        float edge=pow(1.-abs(dot(dir,axis)),3.);
        vec2 border=abs(point-.5);
        float frost=smoothstep(.396,.5,max(border.x,border.y));
        float band=abs(refl.y+.22*refl.x-.29);
        float light=.014/(.014+band);
        float glint=1.-smoothstep(.006,.016,abs(band-.079));
        vec3 c=mix(vec3(.047,.56,.71),vec3(.76,.98,1.),min(1.,light+.31*glint+frost*.39));
        gl_FragColor=vec4(c,.155+.29*edge+.31*frost+.25*light+.12*glint);
      }`
  })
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
      if(h>4&&!site){
        box(x,h+.17,z,w*.72,.34,d*.72,black)
        for(let j=0;j<6;j++)box(x+w*(j-2.5)*.09,h+.42,z,.12,.25,d*.53,steel)
        box(x+.5,h+1.01,z,.086,2.15,.086,steel)
        box(x+.5,h+2.1,z,.12,.1,.12,-1)
      }
    }
    for(const flip of low?[!long]:[false,true]){
      const a=flip?PI/2:0,l=flip?d:w,depth=flip?w:d
      for(const s of [-1,1]){
        const plate=(u,y,v,W,H,D,c,b=0,id=0)=>box(
          x+(flip?s*(depth/2+v):u),y,z+(flip?-u:s*(depth/2+v)),W,H,D,c,a,b,id*s)
        if(low){
          for(const k of [-1,1])plate(k*(l/2-.08),h/2,.005,.15,h,.03,steel)
          for(const y of [.13,h-.135])plate(0,y,.01,l,.265,.06,black)
          if(glass){
            plate(0,h-.27,.025,l,.054,.09,glow)
            for(let u=-l/2+.19;u<l/2;u+=.4)plate(u,h*.43,.02,.17,.035,.016,paper)
          }else{
            const count=Math.max(1,Math.round(l/2.9)),width=(l-.27)/count
            for(let j=0;j<count;j++){
              const X=(j+.5-count*.5)*width
              plate(X,h*.5,.029,width-.036,h-.48,.072,steel,0,4)
              plate(X-width*.5,h*.5,.04,.062,h-.44,.11,black)
            }
          }
          continue
        }
        const count=Math.max(1,Math.floor(l/2.6))
        for(let j=0;j<count;j++){
          const L=(l-.72)/count,u=(j+.5-count*.5)*L
          // Plates face the lane on both sides. Mirror UVs with the wall
          // normal so the text reads correctly from either approach.
          const tile=(i+(flip?1:0)+j+map)%3
          plate(u,h*.52,.024,L-.041,h*.68,.084,steel,0,1+tile)
          plate(u,h*.868,.038,L-.032,.13,.108,black)
          plate(u,h*.87,.094,L*.72,.043,.014,tile===0?-1:glow)
          for(const k of [-1,1])plate(u+k*(L*.5-.051),h*.52,.032,.089,h*.71,.128,steel)
        }
      }
    }
    if(glass){
      const pane=new T.Mesh(new T.BoxGeometry(w,h,d),glazing)
      pane.position.set(x,h/2,z);group.add(pane);parts.push({i,pane})
    }
    if(low)moving.push({i,min,max:forms.length,hidden:false})
  }
  plan.forEach(([x,z,w,d,h,type],i)=>sector(x,z,w,d,h,i,type))
  // A silhouette unique to each sector hangs above midfield. Everything is
  // overhead or outside the map, leaving the collision and sight lines intact.
  if(map===0){
    // Twin shipyard cranes, striped hoist rails, suspended tug and cargo cage.
    for(const side of [-1,1]){
      box(0,9.4,side*9,37,.55,1.14,steel)
      box(0,10.93,side*9,36,.52,1.27,accent)
      box(0,9.06,side*9,34,.088,.29,glow)
      for(let j=-8;j<=8;j++)box(2*j,10.19,side*9,.31,2.41,.83,alloy,0,j%2?.93:-.93)
      for(const sign of [-1,1]){
        if(!site)box(sign*17,7.65,side*9,1.2,4.3,1.93,steel)
        box(sign*17,10,side*9,1.7,.38,2.34,-1)
      }
      joint=5
      box(0,9.21,side*9,4.28,.61,1.53,steel)
      for(const sign of [-1,1]){
        box(sign*1.59,8.15,side*9,.045,3.26,.045,alloy)
        box(sign*1.68,6,side*9,.18,1.82,2.96,accent)
        box(sign*1.72,9.12,side*9,.8,.59,1.87,accent)
        box(sign*1.72,9.08,side*9,.54,.16,1.98,-1)
      }
      box(0,6,side*9,4.5,1.64,2.72,black)
      box(0,6,side*9,4.49,1.27,2.8,alloy)
      for(let j=-6;j<=6;j++)box(j*.224,6,side*9,.113,1.29,2.88,steel)
      box(0,5.14,side*9,3.7,.086,2.7,glow)
      joint=0
    }
  }else if(map===1){
    // A cold blue microwave array at the center and two thermal sail banks.
    for(const side of [-1,1]){
      box(0,9.25,side*8,38,.36,.42,black)
      box(0,9.21,side*8,38,.114,.49,glow)
      for(const sign of [-1,1]){
        if(!site)box(13*sign,6.75,side*8,.55,4.58,.55,steel)
        for(let i=0;i<7;i++){
          const x=sign*(8.3+i*1.47)
          box(x,12,side*8,1.39,5.16,.22,0x294168)
          for(let j=0;j<3;j++)box(x,10.34+j*1.6,side*8,1.24,.078,.264,glow)
        }
      }
    }
    joint=6
    for(let i=0;i<18;i++){
      const a=i*PI/9
      const sn=Math.sin(a),cs=Math.cos(a)
      box(5*sn,7.7,5*cs,1.63,.26,.76,alloy,a)
      box(4.95*sn,7.47,4.95*cs,1.49,.154,.46,glow,a)
      box(3*sn,8.5,3*cs,.2,.33,3.8,steel,a)
    }
    joint=0
    for(const s of [-1,1]){
      box(s*2.37,8.56,0,1.77,.17,1.74,black)
      box(s*2.37,8.62,0,1.63,.47,1.31,alloy)
      for(let j=0;j<6;j++)box(s*2.37,8.1,j*.22-.56,1.15,.61,.087,steel)
    }
    box(0,7.15,0,2.2,3.1,2.2,steel)
    box(0,5.8,0,2.3,.62,2.3,glow)
  }else{
    // A radiant reactor crown suspended from the original four cooling fins.
    for(const side of [-1,1])for(const sign of [-1,1]){
      if(!site)box(9*sign,7.69,side*11,.82,3.25,1.23,steel)
      const lift=site?2.1:0
      box(sign*4.5,8.84+lift,side*5.5,1.17,1.26,14.72,black,.686*side*sign)
      box(sign*4.5,8.16+lift,side*5.5,.35,.14,14.72,-1,.686*side*sign)
    }
    joint=6
    for(let i=0;i<24;i++){
      const a=i*PI/12,cs=Math.cos(a),sn=Math.sin(a)
      box(4*sn,6.71,4*cs,.91,3.42,.95,i%3?steel:accent,a)
      box(4*sn,5.26,4*cs,.93,.49,1.01,-1,a)
      box(4*sn,5.24,4*cs,.083,.57,1.15,black,a)
      box(4*sn,7.66,4*cs,.69,.65,1.11,alloy,a)
      box(4*sn,6.57,4*cs,.148,1.12,1.19,-1,a)
      box(2.83*sn,6.1,2.83*cs,.64,3,.44,-1,a)
      box(2.83*sn,4.69,2.83*cs,.75,.53,.56,black,a)
    }
  }
  joint=0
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
  }
  const reducedCount=forms.length
  // Consolidate just the distant modules at the end of the same instance
  // buffer. On slow devices cull this range, preserving all gameplay cover.
  for(let i=0;i<4;i++){
    const a=i*PI/2,cs=Math.cos(a),sn=Math.sin(a)
    const wall=(u,y,v,w,h,d,c)=>box(u*cs+v*sn,y,v*cs-u*sn,w,h,d,c,a)
    for(let j=0;j<23;j++){
      const x=rnd()*158-79,h=2+rnd()**3*25,z=71+27*rnd()
      wall(x,h*.5-3,z,4+rnd()*10,h+6,7,steel)
      wall(x,h*.52,z-3.6,2.4,h*.63,.42,black)
      wall(x,h*.58,z-3.85,.19,h*.41,.24,glow)
      wall(x,h+.35,z,4,.75,4,accent)
      wall(x,h+1.68,z,.09,3.2,.09,steel)
    }
  }
  const hull=new T.InstancedMesh(new T.BoxGeometry(),hullMaterial(map,accent,glow,grain),forms.length)
  hull.geometry.setAttribute('moduleID',new T.InstancedBufferAttribute(new Float32Array(modules),1))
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
    const clock=reduced?0:t
    belt(f.lowDetail,clock)
    hull.material.uniforms.rig.value.set(2.66*Math.sin(clock*.23),Math.cos(clock*.26),Math.sin(clock*.26))
    hull.material.uniforms.low.value=!!f.lowDetail
    hull.count=f.lowDetail?reducedCount:forms.length
    for(const {i,pane} of parts)pane.visible=!f.broken?.includes(i)
    for(const p of moving){
      const hide=!!f.broken?.includes(p.i)
      if(hide===p.hidden)continue
      p.hidden=hide
      for(let i=p.min;i<p.max;i++)hull.setMatrixAt(i,hide?gone:forms[i])
      hull.instanceMatrix.addUpdateRange(16*p.min,16*(p.max-p.min))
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
