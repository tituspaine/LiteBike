import * as T from 'three'
import {district} from './district.js'

function canvas(width, height) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  return c.getContext('2d')
}

// Draw one seamless strip of the city at startup. Its alpha channel lets the
// sun, cloud field, orbital track and traffic move behind individual spires.
function cityTexture(low) {
  const w = 4096, h = 1024, scale = low ? 0.5 : 1
  const c = canvas(w * scale, h * scale)
  c.scale(scale, scale)
  let seed = 12787
  const rnd = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296
  const box = (x, y, w, h, color) => {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  const beacon = (x, y, color, r) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, color)
    g.addColorStop(.18, color + '82')
    g.addColorStop(1, color + '00')
    box(x-r,y-r,r*2,r*2,g)
    box(x-1,y-1,2,2,'#ffeadd')
  }
  for(let i=0; i<2; ++i) {
    c.beginPath()
    c.moveTo(0,h)
    let b = 0
    for(let x=0; x<=w; ++x) {
      const k = x * Math.PI * 2 / w
      b = b * .96 + rnd() * 5 - 2.5
      const r = Math.sin(k*7+i*5)+.4*Math.sin(k*15)+.27*Math.sin(k*30)+.1*Math.sin(k*75)
      c.lineTo(x, 868 + i*25 + r*46 + b)
    }
    c.lineTo(w,h)
    c.fillStyle = i ? '#37265663' : '#764e8699'
    c.fill()
  }

  const shades = ['#48336889','#3e3069be','#261d49','#130f2c','#100e23']
  function spire(x, base, width, height, layer, type) {
    const y = base - height, s = width, a = x+s
    const flat = shades[layer]
    const cool = rnd() < .6
    const neon = cool ? (rnd()<.58?'#76cbff':'#9b8aff') : (rnd()<.58?'#ff8298':'#ffc485')
    const shadow = layer>=3?'#0e0c23':'#311e4b'
    const side = x<2048?x+s*.7:x
    // Recessed elevator blocks, irregular crowns, radio masts and catwalks.
    box(x,y,s,height,flat)
    box(side,y,s*.3,height, layer<2?'#31234e44':'#08051e66')
    box(x + s*.18,y-s*.09,s*.74,s*.112,flat)
    if(type===1 || type===3) {
      box(x+s*.135,y-s*.38,s*.55,s*.45,flat)
      box(x+s*.17,y-s*.43,s*.24,s*.1,flat)
    }
    if(type===2){
      for(let i=0;i<5;++i)box(x+i*s*.14,y-i*s*.12,s*(1-i*.14),s*.53,flat)
    }
    const mast = x+s*(.25+rnd()*.48)
    if(layer>0 && rnd()<.85){
      const k = y-(.6+rnd())*s
      box(mast,k,Math.max(1,s*.02),y-k,flat)
      box(mast+s*.075,k+.32*s,1,y-k,flat)
      if(layer>1) beacon(mast,k,'#ff3757',6+6*rnd())
    }

    if(layer<1)return
    const dy=layer===1?6:7, step=layer===1?4:5
    for(let y0=y+5;y0<base;y0+=dy) {
      if(rnd()>.7)continue
      const alpha=.17+rnd()*.54
      c.globalAlpha=alpha
      const lamp = rnd()>.85?'#ffd4a2':neon
      if(rnd()<.19) {
        box(x+s*.09,y0,s*(.42+rnd()*.41),1.55,lamp)
      } else {
        for(let x0=x+3;x0<a-4;x0+=step)
          if(rnd()>.69)box(x0,y0,step*.55,1+rnd()*2,lamp)
      }
      c.globalAlpha=1
    }
    if(layer===1)return

    if(s>40){
      const shade = c.createLinearGradient(x,0,a,0)
      shade.addColorStop(0,'#0f0c2780')
      shade.addColorStop(.61,'#4238733a')
      shade.addColorStop(.63,'#0d0a2277')
      shade.addColorStop(1,'#45579455')
      box(x,y,s,height,shade)
      box(x+s*.62,y,.9,height,'#baa5cb55')
      box(x+s*.52,y+1,1.5,height,shadow)
    }
    const seam = x < 2048 ? a-3:x+2
    box(seam,y+1,1.7,height*(.46+rnd()*.5), x<2048?'#f8898955':'#f8898988')
    if(rnd()<.74){
      const l = height*(.12+rnd()*.69), p = y+6+rnd()*height*.15
      box(seam-5,p,11,l,neon+'14')
      box(seam-1,p,2.6,l,neon+'ef')
      box(seam+4,p+5,1,l*.8,neon+'a0')
      if(.4>rnd())beacon(seam,p,neon,11)
    }
    if(type===3) {
      for(let k=0;k<3;k++) {
        const deck=y+s*(.1+.33*k)
        box(x-s*.11,deck,s*1.23,s*.245,shadow)
        box(x-s*.11,deck+s*.18,s*1.23,2.6,neon)
        box(x-s*.11,deck+s*.12,s*1.23,s*.2,neon+'2f')
      }
    } else if(s>48){
      const p = y+height*.3
      box(x+s*.18,p,s*.2,height*.285,shadow)
      box(x+s*.21,p+4,1.8,height*.24,neon+'ef')
      for(let q=0;q<6;++q)box(x+s*.29,p+4+q*5,s*.07,1.5,neon)
    }
  }

  // Leave an opening over the center of the water for the setting sun.
  for(let k=0;k<4;++k){
    for(let x=-16;x<w;){
      const s = (9+rnd()*20)*(1+k*.65)
      let y = (38+rnd()**2*(142+k*71))*(1-.67*Math.exp(-((x-2048)**2)/46000))
      if(k===3)y*=.54
      spire(x,1026,s,y,k,Math.floor(rnd()*4))
      x+=s*(.75+rnd()*.45)
    }
    if(k===2) {
      for(const [x,s,height,type] of [
        [255,65,526,3],[744,93,610,2],[1187,86,360,0],[1550,74,526,2],[1635,39,308,1],
        [1785,56,234,0],[2257,43,254,1],[2325,64,459,3],[2423,94,695,2],[2476,71,485,0],
        [2590,87,386,1],[3100,75,515,3],[3330,92,650,2],[3705,61,413,1]
      ]) spire(x,1027,s,height,3,type)
    }
  }
  // Transit causeways sit in front of the towers.
  for(let i=0;i<2;i++) {
    const y=961+i*31
    box(0,y,w,7,'#17102d')
    box(0,y+1,w,1.5,i?'#9b84ff':'#ff9a97')
    for(let x=0;x<w;x+=128) {
      box(x,y,8,h-y,'#100d23')
      box(x+15,y+1,14+rnd()*60,2,'#c4baff')
    }
  }
  box(0,1015,w,10,'#211a3d')
  const t=new T.CanvasTexture(c.canvas)
  t.wrapS=T.RepeatWrapping
  return t
}

// Reflect a real range of radiance rather than clipping the softboxes to
// white. PMREM filters this one equirectangular map by material roughness.
function studioTexture(){
  const width=512,height=256,c=canvas(width,height)
  const g=c.createLinearGradient(0,0,0,height)
  for(const [stop,col] of [
    [0,'#99a3bc'],[.17,'#505a79'],[.32,'#242438'],[.428,'#40385c'],
    [.48,'#98645f'],[.5,'#271c34'],[.61,'#0f0f17'],[.86,'#303649'],[1,'#464c67']
  ])g.addColorStop(stop,col)
  c.fillStyle=g;c.fillRect(0,0,width,height)
  // Overhead banks, long side strips and narrow rim cards. Leave broad
  // dark areas between them to give the visor and polished alloy edges.
  const panels=[
    [0,38,512,6,'#c8d4fa'],[18,53,105,20,'#fcffff'],[128,53,5,20,'#f1f5ff'],
    [178,68,112,9,'#b3c8ff'],[318,42,95,23,'#fff5f1'],[418,42,62,23,'#f3f5ff'],
    [7,90,70,4,'#8eaaff'],[45,78,6,59,'#f3feff'],[56,78,2,59,'#bfedff'],
    [120,90,24,39,'#ffc092'],[169,76,8,64,'#919dfb'],[187,89,4,51,'#faeeff'],
    [232,78,35,17,'#b3cfff'],[296,95,29,43,'#e3efff'],[331,88,6,52,'#f6fbff'],
    [394,98,65,5,'#ffba90'],[457,78,11,65,'#a7bfff'],[475,78,3,65,'#f7fcff'],
    [4,151,173,4,'#7694ec'],[236,148,110,6,'#949bd3'],[373,151,116,2,'#a08bd3']
  ]
  for(const [x,y,w,h,color] of panels){
    c.fillStyle=color
    c.fillRect(x,y,w,h)
  }
  const rgba=c.getImageData(0,0,width,height).data
  const lut=Uint16Array.from({length:256},(_,i)=>T.DataUtils.toHalfFloat(4.25*(i/255)**2.52))
  const hdr=new Uint16Array(rgba.length)
  for(let i=0;i<hdr.length;i+=4){
    hdr[i]=lut[rgba[i]];hdr[i+1]=lut[rgba[i+1]];hdr[i+2]=lut[rgba[i+2]]
    hdr[i+3]=0x3c00
  }
  const t=new T.DataTexture(hdr,width,height,T.RGBAFormat,T.HalfFloatType)
  t.mapping=T.EquirectangularReflectionMapping
  t.colorSpace=T.LinearSRGBColorSpace
  t.minFilter=t.magFilter=T.LinearFilter
  t.flipY=true
  t.needsUpdate=true
  return t
}

function grainTexture(){
  const a=new Uint8Array(256*256)
  let n=739391
  for(let i=0;i<a.length;i++){
    n = (Math.imul(n,1664525)+1013904223)>>>0
    a[i]=n>>>24
  }
  const t=new T.DataTexture(a,256,256,T.RedFormat)
  t.wrapS=t.wrapT=T.RepeatWrapping
  t.magFilter=T.LinearFilter
  t.minFilter=T.LinearMipmapLinearFilter
  t.generateMipmaps=true
  t.needsUpdate=true
  return t
}

const atm = /*glsl*/ `
uniform sampler2D city, grain;
uniform vec2 ahead;
uniform float time, menu, base, scaleY, size, stage;
vec3 palette(vec3 c) {
  if(stage>1.5) return vec3(c.r*1.12+c.b*.18,c.g*.65+c.r*.115,c.b*.46);
  if(stage>.5) return vec3(c.b*.35+c.g*.3,c.r*.83+c.g*.24,c.b*.94+c.g*.26);
  return c;
}
float noiseT(vec2 p){return texture2D(grain,p).r;}
float angle(vec2 d) {
  return atan(dot(d,vec2(-ahead.y,ahead.x)),dot(d,ahead));
}
vec4 skyline(float a,float h,float blur) {
  vec4 cityTex = texture2D(city,vec2(.5 + a*.477464829, max(.002,h*2.06)),blur);
  float mist=exp(-a*a*8.)*.24*exp(-max(h,0.)*3.);
  cityTex.rgb+=vec3(.58,.23,.21)*mist;
  return cityTex;
}
vec3 skyLight(float a,float h){
  float warmth=exp(-5.5*a*a);
  vec3 horizon = mix(vec3(.43,.27,.62),vec3(1.,.51,.435),warmth);
  vec3 plum = mix(vec3(.12,.085,.29),vec3(.62,.33,.67),warmth);
  vec3 upper = mix(vec3(.038,.046,.135),vec3(.19,.17,.433),warmth);
  return mix(mix(horizon,plum,smoothstep(.0,.20,h)),upper,smoothstep(.105,.368,h));
}
`
const skyFragment=atm+/*glsl*/ `
varying vec3 vDir;
void main(){
  #ifdef BAKE_SKY
  float a=vDir.x*3.14159265;
  float h=(vDir.y+1.)*.26315789;
  #else
  vec3 ray = normalize(vDir);
  float a = angle(ray.xz);
  float h = (ray.y/max(.0001,length(ray.xz)) - base)/scaleY;
  #endif
  vec2 uv = vec2(a,h);
  vec3 col=skyLight(a,h);
  // Fine constellations fade out through the lower atmosphere.
  vec2 stars=uv*462.;
  float n=noiseT((floor(stars)+.5)/256.);
  float spark = (1.-smoothstep(.01,.31,length(fract(stars)-.5)))*smoothstep(.989,1.,n);
  col+=vec3(.62,.78,1.)*spark*smoothstep(.115,.285,h);
  vec2 sun=uv-vec2(.012,.135);
  #ifndef BAKE_SKY
  sun.x/=min(1.35,scaleY);
  #endif
  float r=length(sun);
  col+=vec3(1.,.425,.15)*.565*exp(-9.5*r);
  col+=vec3(.89,.46,.22)*.34*exp(-64.*abs(r-.073));
  float disk = 1.-smoothstep(.0725,.0735,r);
  vec3 emit=mix(vec3(1.,.478,.39),vec3(1.,1.,.86),smoothstep(-.082,.058,sun.y));
  col=mix(col,emit,disk);
  // Cirrus drift and haze across the disk.
  vec2 p=vec2(a*.13+time*.00048,h*.92);
  float cloud = noiseT(p)*.45 + noiseT(p*2.3)*.30 + noiseT(p*5.)*.17 + noiseT(p*11.)*.08;
  float cloudCover=smoothstep(.508,.82,cloud);
  col=mix(col,vec3(.835,.51,.58),cloudCover*exp(-abs(h-.13)*6.)*.33);
  col+=vec3(.99,.46,.29)*cloudCover*.13;
  float bands=sin((h*104. + noiseT(p*.7)*.08)*6.283);
  col=mix(col,vec3(.983,.493,.435),disk*(1.-smoothstep(.05,.144,h))*smoothstep(.77,.93,bands)*.76);

  // A narrow orbital transit ring seen almost edge-on.
  float route = h-.235-a*.195-a*a*.26;
  float mask = smoothstep(.07,.37,r)*(1.-smoothstep(.9,1.4,abs(a)));
  col+=vec3(.82,.71,1.)*mask*(.48*exp(-2340.*abs(route))+.173*exp(-1520.*abs(route+.004))+.1*exp(-180.*abs(route)));
  float ferry = mod(a*.92-time*.005+.105,.245)-.1225;
  col += vec3(.7,.91,1.)*mask*exp(-abs(route)*1409.-abs(ferry)*310.);

  // Distant shuttles and running lights.
  for(int i=0;i<6;++i){
    float j=float(i);
    float u=mod(a+time*(.011+j*.001)*cos(j*3.)+j*.141,.68)-.34;
    float v=h-(.055+j*.028+.017*sin(j*24.1))-.009*u;
    vec2 q=vec2(u/.007,v/.0011);
    col=mix(col,vec3(.145,.112,.256),.87*(1.-smoothstep(.77,1.28,length(q))));
    col+=vec3(.85,.83,1.)*exp(-abs(u-.0035)*410.-abs(v)*1300.);
    col+=vec3(.59,.62,.95)*.25*exp(-abs(u-.015)*71.-abs(v)*1445.);
  }

  if(stage>.5 && stage<1.5){
    float ribbon=h-.21-.06*sin(6.*a+time*.13)-.018*sin(a*18.+time*.3);
    col+=vec3(.29,.52,.31)*exp(-abs(ribbon)*17.)*noiseT(vec2(a*2.,.01*time));
    col*=1.-.56*(1.-smoothstep(.061,.063,length(sun-vec2(.018,.023))));
  }else if(stage>1.5){
    float halo=length(vec2(sun.x+sun.y*.45,sun.y*3.));
    col+=vec3(.89,.65,.22)*exp(-380.*abs(halo-.128));
    col*=1.-.97*(1.-smoothstep(.066,.068,r));
    col+=vec3(1.,.32,.04)*exp(-200.*abs(r-.069));
  }
  vec4 buildings=skyline(a,h,0.);
  col=mix(col,buildings.rgb,buildings.a);
  col+=vec3(.37,.22,.36)*.31*exp(-26.*abs(h));
  col+=(noiseT(gl_FragCoord.xy/256.)-.5)*.008;
  gl_FragColor = vec4(palette(col),1.);
}`

// Local contact shadows keep both tires planted, including on phones where
// live directional shadow maps are disabled. The lamp pools rotate with the
// bike while the platform, its trim and the skylight stay fixed in the world.
const showroom = /*glsl*/ `
uniform sampler2D road;
vec3 street(vec3 col,vec2 p){
  vec4 paint=texture2D(road,p/(2.*size)+.5);
  float inside=1.-step(size,max(abs(p.x),abs(p.y)));
  return mix(col,paint.rgb+.13*col,paint.a*inside);
}
uniform mat4 bikeSpace;
uniform vec3 livery;
uniform sampler2D mirror;
uniform float hasMirror;
vec3 showroomFloor(vec3 col,vec2 p,vec2 uv,float roughness,float streak){
  vec2 b=(bikeSpace*vec4(p.x,0.,p.y,1.)).xz;
  float r=length(p);
  float aa=max(fwidth(r),.001);
  if(r>5.4)return col;
  float rim=abs(r-2.58);
  float brushed=1.-smoothstep(.0,.025+aa,rim);
  float plate=1.-smoothstep(2.55,2.6+aa,r);
  col=mix(col,col*.76+vec3(.019,.025,.051),plate);
  col+=vec3(.32,.42,.65)*(brushed*.68+.14*exp(-rim*15.));
  col*=1.-.58*(1.-smoothstep(0.,.012+aa,abs(r-2.53)));
  // Narrow, recessed running lights on the outer deck.
  float arc=abs(fract(atan(p.x,p.y)*1.90986+.5)-.5);
  float trim=1.-smoothstep(.0,.012+aa,abs(r-2.66));
  col+=vec3(.48,.64,1.)*trim*(1.-smoothstep(.34,.38,arc))*.68;
  vec2 contact=vec2(b.x,abs(b.y+.02)-1.36);
  float tire=exp(-dot(contact*vec2(4.9,11.),contact));
  col*=1.-.78*tire;
  vec2 lamp=vec2(b.x,b.y+3.25);
  vec2 tail=vec2(b.x,b.y-2.23);
  float spill=exp(-dot(lamp*vec2(1.12,.72),lamp))*(1.-smoothstep(-2.65,-1.25,b.y));
  col+=vec3(.45,.74,1.)*spill*(.145+.065*streak);
  col+=vec3(1.,.075,.08)*.13*exp(-dot(tail*vec2(2.7,3.7),tail));
  vec2 edges=vec2(abs(b.x)-.41,contact.y);
  col+=livery*(.098+.042*streak)*exp(-dot(edges*vec2(5.,2.2),edges));
  if(hasMirror>.5){
    vec2 coords=uv+vec2(.027,.172)*roughness;
    vec4 bike=texture2D(mirror,coords);
    // The offscreen pass is linear. The ground shader emits display colors.
    vec3 reflected=sqrt(max(vec3(0.),bike.rgb));
    float amount=clamp(.51+.16*streak+.055*plate,.2,.78);
    col=mix(col,reflected*.91+col*.13,bike.a*amount);
  }
  return col;
}`

const groundFragment = atm + showroom + /*glsl*/ `
#include <common>
#include <packing>
#include <shadowmap_pars_fragment>
varying vec3 vPos;
varying vec4 vClip;
float grid(vec2 s,float width){
  vec2 d=abs(fract(s+.5)-.5);
  vec2 f=max(fwidth(s),vec2(.00001));
  vec2 edge=(1.-smoothstep(vec2(width),vec2(width)+f,d))*clamp(1.-4.*f,0.,1.);
  return max(edge.x,edge.y);
}
void main(){
  vec3 ray = vPos-cameraPosition;
  float dist = length(ray.xz);
  float alt = (ray.y/max(.001,dist)-base)/scaleY;
  if(menu>.5 && alt>0.)discard;
  float a=angle(ray.xz);
  vec2 p=vPos.xz;
  vec2 lane=vec2(dot(p,vec2(-ahead.y,ahead.x)),dot(p,ahead));
  float fleck=noiseT(p*.59)-.5;
  float sand=noiseT(p*.097)-.5;
  float brush=noiseT(lane*vec2(.043,.98))-.5;
  float brush2=noiseT(lane*vec2(.026,.23))-.5;
  float offset=(brush*.026+brush2*.034+sand*.02+fleck*.012);
  float h=max(0.,-alt+offset);
  float phi=a+offset*.134;
  vec4 skyline1=skyline(phi,h,1.2);
  vec4 skyline2=skyline(phi,h*.46,1.7);
  vec3 tint=skyLight(phi,h);
  vec3 glow=mix(tint,skyline1.rgb,skyline1.a)*.61+skyline2.rgb*.39;
  glow+=vec3(.93,.515,.35)*exp(-max(.0,abs(phi)-.051)*24.-abs(h-.135)*11.)*.36;
  float wetness=clamp(.53+.62*offset+.065*sand+.27*brush2+.15*brush,.25,.88);
  vec3 col=vec3(.044,.041,.093)+glow*wetness*mix(.39,.81,menu);
  col+=vec3(.055,.067,.16)*exp(-abs(alt)*9.);
  col+=vec3(.25,.29,.48)*(fleck*.128+brush*.075+(.133+brush2)*.095);
  col+=vec3(.042,.024,.07)*noiseT((floor(p/2.)+.5)/256.);
  float facing=1.-smoothstep(14.,106.,dist);
  vec2 fine=p/(menu>.5?1.9:3.75)+.5*menu;
  float mesh=grid(fine*2.,.0018);
  float groove=grid(fine,.0025);
  float rim=grid(fine+.003,.0005);
  float lit=grid(p/(menu>.5?7.6:15.)+.375*menu,.00068);
  float litsoft=grid(p/(menu>.5?7.6:15.)+.375*menu,.006);
  col *= 1.-(groove*.51+mesh*.15)*facing;
  col += vec3(.23,.21,.31)*max(0.,rim-groove)*facing;
  col += (vec3(.365,.435,.77)*lit+vec3(.052,.083,.165)*litsoft)*mix(.32,.55,menu);
  vec2 local=abs(fract(fine+.5)-.5);
  vec2 dd=abs(local-.036);
  float stud = (1.-smoothstep(.006,.011,length(dd)))*facing;
  col+=vec3(.52,.49,.68)*stud;
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    DirectionalLightShadow shadow = directionalLightShadows[0];
    col *= mix(.42,1.,getShadow(directionalShadowMap[0],shadow.shadowMapSize,shadow.shadowIntensity,shadow.shadowBias,shadow.shadowRadius,vDirectionalShadowCoord[0]));
  #endif
  col=palette(col);
  if(menu>.5) {
    // Illuminated bevel around the observation deck.
    float edge=-alt;
    float dashes = smoothstep(.18,.19,fract(a*23.5));
    col *= 1.-.38*(1.-smoothstep(.006,.009,edge));
    col += vec3(.69,.63,1.)*exp(-215.*abs(edge-.006))*.27;
    col += vec3(.65,.75,1.)*exp(-1127.*abs(edge-.006))*dashes;
    col=showroomFloor(col,p,vClip.xy/vClip.w*vec2(.5,-.5)+.5,offset,brush+brush2);
  } else {
    col=street(col,p);
    float gap=size-max(abs(p.x),abs(p.y));
    float marks=step(.47,fract(dot(p,vec2(.24,.24))));
    col+=vec3(1.,.19,.08)*(exp(-.29*abs(gap))*.42+marks*exp(-5.*abs(gap-2.))*.57);
    col=mix(col,vec3(.24,.177,.382),smoothstep(87.,342.,dist)*.86);
  }
  gl_FragColor=vec4(col,1.);
}`

// On touch devices bake the entire skyline once per stage. The sun, city,
// clouds and distant traffic are in one map. Reuse its filtered mip levels
// for floor reflections, which avoids re-evaluating the sky for every pixel.
function panorama(renderer,u){
  const small=renderer.capabilities.maxTextureSize<4096
  const target=new T.WebGLRenderTarget(small?2048:3072,small?192:256,{
    depthBuffer:false,wrapS:T.RepeatWrapping,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter
  })
  target.texture.wrapS=T.RepeatWrapping
  const cam=new T.Camera(), stage=new T.Scene()
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:u,depthTest:false,depthWrite:false,
    vertexShader:`varying vec3 vDir;
      void main(){vDir=vec3(position.xy,0.);gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:'#define BAKE_SKY\\n'+skyFragment
  }))
  quad.frustumCulled=false
  stage.add(quad)
  let baked=-1
  return {
    texture:target.texture,
    update(){
      if(baked===u.stage.value)return
      const old=renderer.getRenderTarget()
      renderer.setRenderTarget(target)
      renderer.render(stage,cam)
      renderer.setRenderTarget(old)
      baked=u.stage.value
    },
    dispose(){target.dispose();quad.geometry.dispose();quad.material.dispose()}
  }
}

// Apply the lens adjustment on lookup, so orientation changes and entering a
// race keep the sun round without regenerating the panorama.
const panoramaAngle = /*glsl*/ `
  float angleUV(float a,float scale){
    float adjusted=mix(a/scale,a,smoothstep(.12,.57,abs(a)));
    return .5+adjusted*.15915494;
  }`
const mobileSky = panoramaAngle+/*glsl*/ `
  varying vec3 vDir;
  uniform vec2 ahead;
  uniform float base,scaleY;
  uniform sampler2D panorama;
  void main(){
    float angle=atan(dot(vDir.xz,vec2(-ahead.y,ahead.x)),dot(vDir.xz,ahead));
    float h=(vDir.y/max(.0001,length(vDir.xz))-base)/scaleY;
    gl_FragColor=texture2D(panorama,vec2(angleUV(angle,scaleY),max(.003,h*1.9)));
  }`

const mobileDeck=atm+panoramaAngle+showroom+/*glsl*/ `
  varying vec3 vPos;
  varying vec4 vClip;
  uniform sampler2D panorama;
  float gridLine(vec2 d,vec2 footprint,float width) {
    vec2 line=1.-smoothstep(vec2(width),vec2(width)+footprint,d);
    return max(line.x,line.y);
  }
  void main(){
    vec3 ray=vPos-cameraPosition;
    float dist=length(ray.xz);
    float h=(base-ray.y/max(.001,dist))/scaleY;
    if(menu>.5&&h<0.)discard;
    vec2 p=vPos.xz;
    vec2 lane=vec2(dot(p,vec2(-ahead.y,ahead.x)),dot(p,ahead));
    float brush=noiseT(lane*vec2(.04,.75))-.5;
    float fleck=noiseT(p*.16)-.5;
    float warp=brush*.044+fleck*.023;
    float a=angle(ray.xz);
    vec2 uv=vec2(angleUV(a,scaleY)+warp*.015,max(.002,h*1.72+warp));
    vec3 sheen=texture2D(panorama,uv,1.4).rgb;
    vec3 col=palette(vec3(.048,.046,.101)+vec3(.11,.12,.18)*(brush*.28+fleck*.39)
      +vec3(.045,.055,.10)*max(0.,1.-3.*h));
    col+=sheen*(.46+brush*.22+fleck*.13)*mix(.42,.8,menu);
    vec2 grid=p*(menu>.5?.13157894:.06666667)+.375*menu;
    vec2 dd=abs(fract(grid+.5)-.5);
    vec2 fw=max(vec2(.00001),fwidth(grid));
    float line=gridLine(dd,fw,.00072);
    float groove=gridLine(abs(fract(grid*4.+.5)-.5),fw*4.,.0031);
    float facing=1.-smoothstep(9.,94.,dist);
    col*=1.-.54*groove*facing;
    col+=palette(vec3(.30,.34,.62))*(line+.14*gridLine(dd,fw,.005))*mix(.4,.64,menu)*(1.-smoothstep(65.,170.,dist));
    if(menu>.5){
      float dashes=step(.18,fract(a*23.5));
      col+=vec3(.68,.67,1.)*(.25*exp(-215.*abs(h-.006))+dashes*exp(-1127.*abs(h-.006)));
      col=showroomFloor(col,p,vClip.xy/vClip.w*vec2(.5,-.5)+.5,warp,brush);
    }else{
      col=street(col,p);
      float gap=abs(size-max(abs(p.x),abs(p.y)));
      float marks=step(.47,fract(dot(p,vec2(.24))));
      col+=vec3(1.,.19,.08)*(exp(-.29*gap)*.42+marks*exp(-5.*abs(gap-2.))*.57);
      col=mix(col,vec3(.24,.177,.382),smoothstep(87.,342.,dist)*.86);
    }
    gl_FragColor=vec4(col,1.);
  }`

function makeBoundary(uniforms) {
  const g=new T.BoxGeometry(2,8,2)
  // Keep the four vertical faces only. The bottom would overlap the arena.
  const ix=g.index.array
  g.setIndex([...ix.slice(0,12),...ix.slice(24)])
  g.clearGroups()
  const m=new T.ShaderMaterial({
    uniforms,side:T.BackSide,transparent:true,depthWrite:false,
    vertexShader:`varying vec3 p;
      void main(){
        vec4 w=modelMatrix*vec4(position,1.);
        p=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:`varying vec3 p;uniform float time;
      void main(){
        float x=p.x+p.z;
        float slash=step(.46,fract(x*.35+p.y*.5));
        float bar=step(.96,fract(x*.09));
        float band=1.-smoothstep(.06,.12,abs(p.y-1.55));
        float lower=1.-smoothstep(.21,.29,p.y);
        float stripe=step(.93,fract(p.y*1.8));
        float hot=clamp(.22*bar+band+lower+stripe*.07,0.,1.);
        float fade=1.-smoothstep(2.,7.95,p.y);
        gl_FragColor=vec4(mix(vec3(.88,.125,.15),vec3(1.,.61,.37),hot),
          (.14+.73*hot+bar*.25+.27*slash*(1.-smoothstep(.24,.33,abs(p.y-.85))))*fade);
      }`
  })
  const mesh=new T.Mesh(g,m)
  mesh.position.y=4
  mesh.visible=false
  return mesh
}

export function makeWorld(scene,renderer) {
  const low=renderer.capabilities.maxTextureSize<4096 || (navigator.deviceMemory||8)<4
  const mobile=low||navigator.maxTouchPoints>1||matchMedia('(pointer:coarse)').matches
  const city=cityTexture(mobile), studio=studioTexture(), grain=grainTexture()
  scene.environment=studio
  scene.environmentIntensity=1.08
  const u={
    city:{value:city},grain:{value:grain},time:{value:0},ahead:{value:new T.Vector2()},
    stage:{value:0},size:{value:220},menu:{value:1},scaleY:{value:1},base:{value:0},
    mirror:{value:null},hasMirror:{value:0},road:{value:null},
    bikeSpace:{value:new T.Matrix4()},livery:{value:new T.Color()}
  }
  const cache=mobile?panorama(renderer,u):null
  const streets=district(scene,mobile,u.road)
  u.panorama={value:cache?.texture||null}
  const sky=new T.Mesh(new T.BoxGeometry(1150,1150,1150),new T.ShaderMaterial({
    uniforms:u,side:T.BackSide,depthWrite:false,vertexShader:`
      varying vec3 vDir;
      void main(){
        vDir=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,fragmentShader:mobile?mobileSky:skyFragment
  }))
  // Draw opaque silhouettes first so depth testing skips the expensive sky
  // shader for the whole deck and most of the play view on mobile GPUs.
  sky.renderOrder=3
  sky.frustumCulled=false
  const ground=new T.Mesh(new T.PlaneGeometry(2320,2320).rotateX(-Math.PI/2),new T.ShaderMaterial({
    uniforms:mobile?u:{...T.UniformsUtils.clone(T.UniformsLib.lights),...u},lights:!mobile,
    vertexShader:`
      #include <shadowmap_pars_vertex>
      varying vec3 vPos;
      varying vec4 vClip;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        vPos=world.xyz;
        vClip=projectionMatrix*viewMatrix*world;
        gl_Position=vClip;
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
          vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*world;
        #endif
      }`,fragmentShader:mobile?mobileDeck:groundFragment
  }))
  ground.receiveShadow=true
  ground.frustumCulled=false
  ground.renderOrder=2
  const boundary=makeBoundary(u)
  const fill=new T.HemisphereLight(0xf3f6ff,0x786391,1.03)
  const key=new T.DirectionalLight(0xe1edff,2.55)
  const sunset=new T.DirectionalLight(0xffad8c,3.6)
  const edge=new T.DirectionalLight(0x92acff,2.8)
  key.position.set(-3,7,-4)
  sunset.position.set(6,3.5,4)
  edge.position.set(-1,2,6)
  key.castShadow=!mobile&&renderer.shadowMap.enabled
  key.shadow.mapSize.setScalar(low?512:1024)
  Object.assign(key.shadow.camera,{near:.2,far:26,left:-7,right:7,top:7,bottom:-7})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias=-.0007
  key.shadow.normalBias=.019
  key.shadow.radius=2
  scene.add(sky,ground,boundary,key,key.target,fill,sunset,edge)

  // A small, separate reflection pass draws the hero only. It never duplicates
  // geometry buffers or material programs for the other players.
  const mirrored=new T.Scene()
  const eye=new T.PerspectiveCamera()
  const flip=new T.Matrix4().makeScale(1,-1,1)
  const forward=new T.Vector3()
  const reflectionPairs=[]
  mirrored.environment=studio
  mirrored.environmentIntensity=scene.environmentIntensity
  const sun2=sunset.clone(),edge2=edge.clone()
  mirrored.add(fill.clone(),sun2,edge2)
  const key2=key.clone()
  key2.castShadow=false
  mirrored.add(key2)
  let rt=null, hero=null, paint, lastColor=-1, lastStage=-1, cached=false, inMenu=false
  const lastTransform=new T.Matrix4(),lastProjection=new T.Matrix4(),lastHero=new T.Matrix4()
  function reflect(group) {
    hero=group
    u.hasMirror.value=0
    for(const [,obj] of reflectionPairs)mirrored.remove(obj)
    reflectionPairs.length=0
    if(group)group.traverse(obj=>{
      if(!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh) return
      const mesh=new T.Mesh(obj.geometry,obj.material)
      mesh.matrixAutoUpdate=false
      mirrored.add(mesh)
      reflectionPairs.push([obj,mesh])
    })
    paint=reflectionPairs.find(([obj])=>obj.name?.endsWith(' neon'))?.[0].material?.color
    cached=false
  }
  function renderMirror(camera) {
    if(!hero)return
    // The showroom can turn the entire parent group between frames without
    // ever touching the camera. Update ancestors before inspecting the pose.
    hero.updateWorldMatrix(true,false)
    const changed=!cached||!lastHero.equals(hero.matrixWorld)
    if(changed){
      lastHero.copy(hero.matrixWorld)
      u.bikeSpace.value.copy(lastHero).invert()
      key.shadow.needsUpdate=true
    }
    const color=paint?.getHex()||0
    if(!changed && color===lastColor && lastStage===u.stage.value &&
       lastTransform.equals(camera.matrixWorld) && lastProjection.equals(camera.projectionMatrix)){
      u.hasMirror.value=1
      return
    }
    cached=true
    u.livery.value.setHex(color).convertLinearToSRGB()
    lastTransform.copy(camera.matrixWorld);lastProjection.copy(camera.projectionMatrix)
    lastColor=color;lastStage=u.stage.value
    const side=low?336:mobile?512:renderer.domElement.width<850?576:832
    const w=Math.ceil(Math.min(side,side*camera.aspect)), h=Math.ceil(Math.min(side,side/camera.aspect))
    if(!rt){
      rt=new T.WebGLRenderTarget(w,h,{generateMipmaps:!mobile,minFilter:mobile?T.LinearFilter:T.LinearMipmapLinearFilter})
      u.mirror.value=rt.texture
    }else rt.setSize(w,h)
    eye.matrixAutoUpdate=false
    eye.matrix.copy(flip).multiply(camera.matrixWorld).multiply(flip)
    eye.matrixWorldNeedsUpdate=true
    eye.projectionMatrix.copy(camera.projectionMatrix)
    eye.projectionMatrix.elements[9]*=-1
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
    hero.updateWorldMatrix(false,true)
    for(const [source,mesh] of reflectionPairs) {
      mesh.visible=source.visible
      mesh.matrix.copy(source.matrixWorld)
      mesh.matrixWorldNeedsUpdate=true
    }
    const target=renderer.getRenderTarget()
    const alpha=renderer.getClearAlpha()
    renderer.setRenderTarget(rt)
    renderer.setClearAlpha(0)
    renderer.render(mirrored,eye)
    renderer.setRenderTarget(target)
    renderer.setClearAlpha(alpha)
    u.hasMirror.value=1
  }
  function update(camera,t,size,menu) {
    sky.position.copy(camera.position)
    ground.position.set(camera.position.x,0,camera.position.z)
    camera.getWorldDirection(forward)
    const dir=u.ahead.value
    dir.set(.86,.51).normalize()
    const proj=camera.projectionMatrix.elements
    const pitch=Math.asin(forward.y)
    u.size.value=size
    u.base.value=menu?T.MathUtils.clamp(Math.tan(pitch+Math.atan((.044+proj[9])/proj[5])),-.24,-.03):0
    u.scaleY.value=menu?T.MathUtils.clamp(3.73/proj[5],.75,1.34):1.1
    u.time.value=t
    u.menu.value=menu?1:0
    streets.update(u.stage.value,size,menu,camera,hero,t)
    cache?.update()
    sky.visible=menu||forward.y>-.99
    boundary.visible=!menu
    boundary.scale.set(size,1,size)
    key.shadow.autoUpdate=!menu
    if(menu!==inMenu){
      inMenu=menu
      cached=false
      key.shadow.needsUpdate=true
    }
    if(menu){
      key.target.position.set(0,0,0)
      renderMirror(camera)
    } else {
      key.target.position.set(camera.position.x+forward.x*8,0,camera.position.z+forward.z*8)
      u.hasMirror.value=0
    }
    key.position.copy(key.target.position)
    key.position.x-=3
    key.position.y+=7
    key.position.z-=4
  }
  function dispose(){
    scene.remove(sky,ground,boundary,key,key.target,fill,sunset,edge)
    if(scene.environment===studio)scene.environment=null
    for(const mesh of [sky,ground,boundary]){mesh.material.dispose();mesh.geometry.dispose()}
    streets.dispose();cache?.dispose();city.dispose();grain.dispose();studio.dispose();key.shadow.dispose();rt?.dispose()
  }
  function setStage(i){
    u.stage.value=i
    sunset.color.set([0xffad8c,0x5befff,0xff6138][i])
    edge.color.set([0x92acff,0x4fa5ff,0xffa03c][i])
    sun2.color.copy(sunset.color);edge2.color.copy(edge.color)
  }
  return {update,reflect,dispose,setStage}
}
