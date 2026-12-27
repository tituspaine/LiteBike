// Walkways and climbable roofs share the simulation's actual surface planes.
// All ramp faces, deck edges, roof plates and overhead signs use one atlas.
import * as T from 'three'
import {SLAB} from './terrain.js'

function atlas(name,accent,glow){
  const a=document.createElement('canvas')
  a.width=a.height=1024
  const g=a.getContext('2d'),steel='#283847',bright='#daeafa'
  function panel(x,y,w,h,color){
    g.fillStyle=color;g.fillRect(x,y,w,h)
  }
  function surface(x,y,tint){
    g.setTransform(1,0,0,1,x,y)
    const grad=g.createLinearGradient(0,0,495,540)
    grad.addColorStop(0,tint);grad.addColorStop(.45,'#526271');grad.addColorStop(1,'#354656')
    panel(0,0,512,512,grad)
  }
  function stripe(x,y,w,h){
    panel(x,y,w,h,'#111e2b')
    g.fillStyle=accent
    for(let i=0;i<w-29;i+=36){
      g.beginPath();g.moveTo(x+i+11,y);g.lineTo(x+i+27,y);g.lineTo(x+i+16,y+h);g.lineTo(x+i,y+h);g.fill()
    }
  }
  function bolt(x,y){
    panel(x,y,7,7,'#14202c');panel(x+1,y+2,5,4,'#8796ac');panel(x+1,y,4,1,bright)
  }
  function chevron(y){
    g.lineWidth=12;g.strokeStyle=glow;g.lineJoin='bevel'
    g.beginPath();g.moveTo(135,y+14);g.lineTo(256,y-17);g.lineTo(377,y+14);g.stroke()
  }
  // Embossed tread, grip strips, inset arrows and uplink label.
  surface(0,0,'#8091a0')
  for(let j=0;j<40;j++){
    const y=j*13
    panel(0,y,512,2,'#2e4050');panel(0,y+2,512,1,'#91a7bf')
    for(const x of [76,429])bolt(x,y+4)
    for(const x of [92,375]){
      panel(x,y+3,43,8,'#1b2632');panel(x+1,y+8,41,3,'#94a2ac')
    }
  }
  for(const x of [0,457]){
    panel(x,0,55,512,steel);panel(x+5,0,45,512,'#151f28');panel(x+16,0,23,512,accent)
    for(let j=0;j<12;j++)panel(x+19,j*43+1,17,36,glow)
  }
  for(const x of [145,357]){
    panel(x,0,10,512,'#152736');panel(x+6,0,4,512,'#798b99')
  }
  for(let y=133;y<500;y+=104)chevron(y)
  panel(56,17,400,63,'#101f32');panel(56,18,400,4,glow)
  g.font='bold 45px sans-serif';g.textAlign='center';g.fillStyle=bright
  g.fillText(name==='Spine'?'BURROW  /  SPINE':name.toUpperCase(),256,67,368)
  // Wedge sides.
  surface(512,0,'#73899f')
  for(let j=0;j<6;j++){
    panel(j*86,0,11,512,steel);panel(j*86+1,0,3,512,'#94a3b0')
    for(let k=0;k<6;k++)bolt(j*86+2,k*83+25)
    for(let k=0;k<7;k++)panel(j*86+21,296+k*9,53,4,'#273442')
  }
  stripe(0,438,512,19)
  panel(0,478,512,34,steel);panel(0,476,512,3,accent)
  g.strokeStyle='#182636';g.lineWidth=21;g.beginPath();g.moveTo(0,510);g.lineTo(510,0);g.stroke()
  g.strokeStyle=glow;g.lineWidth=6;g.stroke()
  // Landing pad panels, hatches and warning bands.
  surface(0,512,'#97abb9')
  for(let i=0;i<4;i++)for(let j=0;j<5;j++){
    const x=i*128,y=j*102
    panel(x,y,127,2,'#19242f');panel(x,y,2,101,'#1e344b')
    panel(x+2,y+2,125,1,'#aec3d1')
    for(const u of [8,112])for(const v of [8,87])bolt(x+u,y+v)
    if((i+j)%3===0)for(let k=0;k<6;k++)panel(x+31,y+29+k*8,66,4,'#243445')
  }
  for(const y of [2,491])stripe(1,y,510,18)
  for(const x of [1,497]){
    panel(x,0,14,512,steel);panel(x+5,0,4,512,glow)
  }
  panel(160,228,192,50,steel)
  g.fillStyle=bright;g.font='bold 29px sans-serif'
  g.fillText(name.toUpperCase(),256,264,173)
  // Bridge fascia with alternating lit direction strips.
  surface(512,512,'#3a5265')
  panel(0,0,512,512,'#142337')
  panel(0,10,512,30,accent);panel(0,460,512,15,glow)
  for(let i=0;i<8;i++){
    panel(i*64+1,50,61,350,steel)
    panel(i*64+3,53,56,27,'#8aa2b4')
    panel(i*64+7,200,48,93,'#071423');panel(i*64+12,220,38,46,glow)
  }
  const tex=new T.CanvasTexture(a)
  tex.flipY=false;tex.anisotropy=4
  return tex
}
export function routes(group,site,plan,box,accent,glow,grain,map){
  const pos=[],uv=[],colors=[],indices=[]
  function quad(a,b,c,d,tx,ty,shade=1){
    const k=pos.length/3
    pos.push(...a,...b,...c,...d)
    indices.push(k,k+1,k+2,k,k+2,k+3)
    const x=tx*.5,y=ty*.5
    uv.push(x+.003,y+.003,x+.497,y+.003,x+.497,y+.497,x+.003,y+.497)
    for(let n=0;n<4;n++)colors.push(shade,shade,shade)
  }
  const sign='#'+new T.Color(accent).getHexString(),lamp='#'+new T.Color(glow).getHexString()
  const texture=atlas(site.decks[0].name,sign,lamp)
  function top(x,y,z,w,d,c=1){
    const a=x-w/2,b=x+w/2,l=z-d/2,r=z+d/2
    quad([a,y,l],[b,y,l],[b,y,r],[a,y,r],0,1,c)
  }
  function frame(x,y,z,w,d){
    const a=x-w/2,b=x+w/2,l=z-d/2,r=z+d/2,bottom=y-SLAB
    top(x,y,z,w,d)
    top(x,bottom,z,w,d,.49)
    for(const [x1,z1,x2,z2] of [[a,l,b,l],[b,l,b,r],[b,r,a,r],[a,r,a,l]]){
      quad([x1,y,z1],[x2,y,z2],[x2,bottom,z2],[x1,bottom,z1],1,1)
    }
    const wide=w>d
    for(const s of [-1,1]){
      const X=x+(wide?0:s*(w/2-.28)),Z=z+(wide?s*(d/2-.28):0)
      box(X,bottom+.014,Z,wide?w-.09:.22,.062,wide?.22:d-.09,0x0f2431)
      for(let i=-1;i<=1;i++)box(X+(wide?i*w*.32:0),bottom-.012,Z+(wide?0:i*d*.32),
        wide?w*.22:.097,.028,wide?.097:d*.22,glow)
    }
  }
  for(const [x,z,w,d,y,type] of plan)if(type==='solid')top(x,y+.007,z,w-.094,d-.094)
  for(const b of site.decks)frame(b.x,b.y,b.z,b.w,b.d)
  for(const b of site.ramps){
    const {x,z,w,d,y,dir}=b,s=dir[0]==='+'?1:-1
    const along=dir[1]==='x'
    const L=(along?w:d)/2,W=(along?d:w)/2
    const v=(u,h,l)=>[x+(along?s*l:-s*u),h,z+(along?s*u:s*l)]
    const low=(b.base||0)+.009
    quad(v(-W,y,L),v(W,y,L),v(W,low,-L),v(-W,low,-L),0,0)
    quad(v(-W,y,L),v(W,y,L),v(W,.001,L),v(-W,.001,L),1,0,.72)
    if(b.base)quad(v(-W,low,-L),v(W,low,-L),v(W,.001,-L),v(-W,.001,-L),1,0,.72)
    for(const side of [-1,1]){
      const a=v(W*side,low,-L),c=v(W*side,y,L),k=v(W*side,low,L)
      if(b.base)quad(a,k,v(W*side,.001,L),v(W*side,.001,-L),1,0,.68)
      const n=pos.length/3
      pos.push(...a,...c,...k)
      uv.push(.503,.497,.997,.003,.997,.497)
      for(let i=0;i<3;i++)colors.push(.76,.82,.88)
      indices.push(n,n+1,n+2)
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.setIndex(indices)
  const skin=new T.ShaderMaterial({
    uniforms:{atlas:{value:texture},grain:{value:grain},climate:{value:map}},vertexColors:true,side:T.DoubleSide,
    vertexShader:`
      varying vec3 world,tint;
      varying vec2 coord;
      void main(){
        world=position;tint=color;coord=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D atlas,grain;
      uniform float climate;
      varying vec3 world,tint;
      varying vec2 coord;
      void main(){
        vec3 base=texture2D(atlas,coord).rgb;
        vec3 dr=cameraPosition-world;
        vec3 N=normalize(cross(dFdx(world),dFdy(world)));
        vec3 highlight=reflect(normalize(vec3(-.7,-.66,.91)),N);
        float polish=pow(max(0.,dot(normalize(dr),highlight)),35.);
        vec2 plane=world.xz+world.y*vec2(.71,-.95);
        float wear=texture2D(grain,plane*.038).x;
        float oil=texture2D(grain,plane*vec2(.018,.006)).g;
        vec3 key=climate<.5?vec3(.94,.77,.58):climate<1.5?vec3(.62,.91,1.):vec3(1.,.48,.19);
        vec3 ambience=climate<.5?vec3(.74,.86,.96):climate<1.5?vec3(.66,1.,1.14):vec3(.99,.76,.69);
        float grazing=pow(1.-abs(dot(N,normalize(dr))),3.);
        vec3 result=base*tint*ambience*(.82+.18*wear+.21*oil);
        result+=key*polish*.49+ambience*grazing*.25*oil;
        result+=base*smoothstep(.73,.99,max(base.g,base.r))*.14;
        gl_FragColor=vec4(mix(result,vec3(.26,.39,.56),smoothstep(18.,129.,length(dr))*.86),1.);
      }`
  })
  group.add(new T.Mesh(geometry,skin))
}
