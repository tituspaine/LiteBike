// Machined weapon shells share one shader. Each loadout has a world mesh
// for remote operators and a near-field mesh with forearms for the owner.
import * as T from 'three'
const PI=Math.PI
const rubber=0x14171e,steel=0x707881,grip=0x222b34,matte=0x37404b,edge=0x9aa8b4,black=0x080b0e
export function finish(){
  return new T.ShaderMaterial({
    uniforms:{engraved:{value:false},finishColor:{value:new T.Color()},
      cartridge:{value:new T.Vector3()},wrist:{value:new T.Matrix4()},bolt:{value:0},flash:{value:0},
      fill:{value:new T.Color(1,1,1)}},
    vertexShader:`
      attribute vec4 coat;
      uniform mat4 wrist;
      uniform vec3 cartridge;
      uniform float bolt;
      varying vec4 paint;
      varying vec3 p,N,V;
      void main(){
        // Rigid attachments live in the same draw as the weapon.
        p=position;
        vec4 local=vec4(p,1.);
        vec3 axis=normal;
        if(coat.a>5.5)local.z+=bolt;
        else if(coat.a>3.5){local=wrist*local;axis=mat3(wrist)*axis;}
        else if(coat.a>1.5)local.xyz+=cartridge;
        vec4 q=modelViewMatrix*local;
        N=normalMatrix*axis;
        V=-q.xyz;paint=vec4(coat.rgb,mod(coat.a,2.));
        gl_Position=projectionMatrix*q;
      }`,
    fragmentShader:`
      varying vec4 paint;
      varying vec3 p,N,V;
      uniform bool engraved;
      uniform vec3 finishColor,fill;
      uniform float flash;
      float line(float x,float k){return k*k/(x*x+k*k);}
      void main(){
        vec3 n=normalize(N),v=normalize(V),r=reflect(-v,n);
        vec3 key=normalize(vec3(-.65,.88,-.36));
        vec3 c=paint.rgb;
        float d=max(0.,dot(n,key));
        float f=pow(1.-abs(dot(n,v)),3.);
        vec3 env=vec3(.119,.148,.218)*(.8+.82*n.y)+vec3(.82,.78,.65)*d;
        env+=vec3(.56,.69,.78)*max(0.,dot(n,vec3(.43,.74,.62)));
        float grain=fract(sin(dot(floor(1900.*p),vec3(1.43,5.92,2.31)))*1033.);
        vec3 col=c*env*(.91+.13*grain);
        float row=abs(fract(p.z*263.+p.y*153.)-.5);
        col+=vec3(.033,.04,.051)*smoothstep(.34,.47,row)*max(0.,n.y*.7+.3);
        vec3 spec=vec3(.26,.34,.41)*line(r.y-.71,.16)+vec3(.26,.18,.1)*line(r.x+.44,.092);
        col+=spec*(.26+.86*paint.b)+vec3(.13,.16,.2)*f;
        col+=vec3(.05,.067,.086)*line(r.y+.017,.032);
        if(engraved&&p.y>-.042&&p.y<.066&&abs(p.x)<.053){
          // Gold filigree set into the brushed receiver. Keep the sight clear.
          vec2 uv=vec2(p.z+.32*p.x, p.y+.4*p.x);
          float diamond=abs(fract(uv.x*26.)-.5)+abs(fract(uv.y*41.)-.5);
          float detail=1.-smoothstep(.19,.54,max(fwidth(uv.x)*26.,fwidth(uv.y)*41.));
          float border=(1.-smoothstep(.023,.073,abs(diamond-.37)))*detail;
          float stripe=step(.53,fract(uv.x*9.5));
          vec3 bronze=vec3(.91,.535,.124);
          vec3 alloy=bronze*(env*1.28+.41)*(.86+.27*stripe);
          col=mix(col,alloy,.14+border*.64);
          if(paint.a>.5)c=mix(finishColor,vec3(1.),.28);
        }
        col*=fill;
        col+=vec3(1.,.57,.204)*flash*smoothstep(.06,.61,-p.z)*(.2+max(0.,-n.z)*.74);
        if(paint.a>.5)col=c;
        gl_FragColor=vec4(col,1.);
      }`})
}
function weapon(id,material){
  const rifle=id===0,smg=id===1,pump=id===2,scope=id===3,pistol=id===4
  const length=[.697,.494,.674,.931,.337][id]
  const support=[.31,.27,.37,.35,.105][id]
  const paint=[0xd8dddb,0x426b72,0xc15932,0xbdb6a5,0x8693a5][id]
  const led=0x76ecff,accent=0xff6d25
  const points=[],normals=[],tint=[],indices=[]
  let part=0
  const color=new T.Color()
  function push(g,c){
    const base=points.length/3
    color.set(c).convertLinearToSRGB()
    const {position:p,normal:n}=g.attributes
    for(let i=0;i<p.count;i++){
      points.push(p.getX(i),p.getY(i),p.getZ(i))
      normals.push(n.getX(i),n.getY(i),n.getZ(i))
      tint.push(color.r,color.g,color.b,part+(c===led||c===accent?1:0))
    }
    for(const k of g.index.array)indices.push(k+base)
    g.dispose()
  }
  function block(x,y,z,w,h,d,c,a=0,b=0){
    push(new T.BoxGeometry(w,h,d).rotateZ(b).rotateX(a).translate(x,y,z),c)
  }
  function drum(z,y,r,len,c,count=16,x=0){
    push(new T.CylinderGeometry(r,r,len,count).rotateX(PI/2).translate(x,y,z),c)
  }
  function rounded(x,y,z,w,h,d,c,a=0,b=0){
    push(new T.SphereGeometry(1,10,8).scale(w,h,d).rotateX(a).rotateY(b).translate(x,y,z),c)
  }
  function bake(){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
    geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
    geo.setAttribute('coat',new T.Float32BufferAttribute(tint,4))
    geo.setIndex(indices);return geo
  }
  const rail=pistol?.22:smg?.325:scope?.58:.462
  const h=pistol?.063:.104
  // The distant outline preserves weapon length, optic, mag and muzzle.
  // Its triangles never enter the near-field or armory mesh.
  block(0,0,-rail*.42,.08,h,rail+.16,paint)
  block(0,-.09,.026,.054,.15,.064,grip,-.27)
  if(!pistol){
    block(0,-.11,-.153,.063,.15,.093,matte,.12)
    block(0,0,.16,.082,.103,.189,grip)
  }
  drum(-length*.5,0,pump?.036:.025,length,steel,8)
  drum(-length+.051,0,pump?.044:.033,.105,grip,8)
  drum(-length+.043,0,pump?.046:.035,.013,accent,8)
  block(0,.061,-rail*.45,.054,.014,rail,matte)
  if(scope)drum(-.139,.114,.057,.5,grip,10)
  else if(!pistol)block(0,.105,-.048,.097,.096,.05,grip)
  const distant=bake()
  points.length=indices.length=tint.length=normals.length=0
  // Hexagonal receiver, floating upper rail, locking lugs and slide.
  drum(-rail*.5,0,h*.475,rail+.19,matte,8)
  block(0,-.017,-rail*.43,.073,h*.76,rail*1.05,rubber)
  block(0,.017,-rail*.48,.082,.047,rail+.08,paint)
  block(0,.046,-rail*.45,.062,.012,rail+.086,black)
  for(let i=0;i<Math.floor((rail+.07)/.023);i++)
    block(0,.056,.067-i*.023,.059,.009,.013,matte)
  block(0,-.11,.025,.049,.164,.06,grip,-.27)
  for(let i=0;i<6;i++)block(0,-.081-i*.014,.02+i*.004,.051,.006,.061,black,-.27)
  if(!pistol){
    block(0,-.056,-.153,.077,.051,.112,grip,.07)
    part=2
    block(0,-.125,-.153,.059,.168,.088,matte,.12)
    block(0,-.161,-.157,.063,.008,.091,accent,.12)
    block(0,-.201,-.162,.068,.028,.099,rubber,.12)
    for(const s of [-1,1]){
      block(s*.03,-.113,-.15,.002,.068,.034,rubber,.12)
      for(let k=0;k<4;k++)block(s*.032,-.095-.013*k,-.15-.0016*k,.003,.004,.018,led,.12)
      for(let k=0;k<3;k++)block(s*.031,-.147,-.18+.026*k,.004,.014,.011,edge,.12)
    }
    part=0
    if(pump)drum(-.342,-.057,.027,.374,steel,9)
    block(0,.005,.126,.079,.083,.169,grip)
    block(0,.039,.138,.063,.038,.119,matte)
    block(0,-.005,.23,.101,.122,.046,rubber)
  }
  if(pistol){
    part=2
    block(0,-.192,.045,.053,.039,.073,matte,-.27)
    block(0,-.207,.05,.057,.013,.073,accent,-.27)
    part=0
  }
  const barrel=pump?.037:pistol?.023:.025
  drum(-length*.5,0,barrel,length,steel,12)
  drum(-length+.06,0,barrel+.007,.119,grip)
  drum(-length+.074,0,barrel+.009,.026,paint)
  drum(-length+.069,0,barrel+.01,.006,accent)
  drum(-length-.001,0,barrel*.7,.005,black)
  for(let j=0;j<5;j++)drum(-length+.012+j*.008,0,barrel+.009,.005,matte)
  for(const s of [-1,1]){
    const x=s*.042
    block(x,-.007,-rail*.682,.005,.043,rail*.52,grip)
    block(x,.024,.028,.004,.017,.052,black)
    for(let i=0;i<3;i++)block(x+s*.004,.025,.041-i*.012,.005,.012,.006,led,-.33)
    for(let i=0;i<Math.floor(rail*17);i++){
      block(x+s*.004,-.007,-rail*.47-i*.026,.006,.028,.014,black,-.27)
      block(x+s*.008,-.018,-rail*.47-i*.026,.002,.003,.013,i===1?accent:steel,-.27)
    }
    for(let j=0;j<3;j++)block(x+s*.002,.011,-.079-j*.015,.006,.056,.008,j===0?accent:rubber,.44)
    block(x,.013,-.179,.009,.023,.083,black)
    part=6
    block(x+s*.006,.015,-.193,.005,.014,.034,steel)
    block(x+s*.014,.015,-.195,.021,.011,.012,edge)
    part=0
    block(x+s*.005,.024,-.18,.009,.003,.09,matte)
    for(let k=0;k<5;k++)block(x+s*.005,-.009,-.119-k*.008,.006,.004,.003,k===4?accent:edge)
    for(let k=0;k<3;k++)block(x+s*.003,.015,.064+k*.009,.007,.047,.004,rubber,.15)
    for(let j=0;j<3;j++)block(x+s*.005,-.03,-.034-j*.071,.005,.008,.008,steel)
  }
  if(scope){
    for(const z of [-.062,-.255]){
      block(0,.079,z,.057,.048,.046,rubber)
      drum(z,.124,.057,.039,grip,12)
    }
    drum(-.145,.124,.047,.469,steel,24)
    for(const [z,r] of [[-.365,.074],[.022,.059]]){
      drum(z,.124,r,.117,grip,24)
      for(let i=-3;i<=3;i++)drum(z+i*.012,.124,r+.003,.004,i===-3?accent:matte,24)
    }
    drum(.091,.124,.055,.014,rubber,24)
    drum(.099,.124,.046,.003,0x23728b,24)
    drum(.102,.124,.039,.003,0x0b2034,24)
    drum(.104,.135,.017,.002,0x4c98aa,18,-.008)
    drum(-.425,.124,.068,.004,rubber,24)
    drum(-.428,.124,.059,.004,0x175979,24)
    drum(-.432,.124,.053,.004,0x0c142b,24)
    drum(-.436,.139,.018,.002,0x5483a3,14,-.022)
    for(let j=0;j<12;j++){
      const a=j*PI/6
      drum(.075,.124+.055*Math.cos(a),.003,.021,edge,6,.055*Math.sin(a))
    }
    block(0,.185,-.152,.041,.057,.058,matte)
    for(let i=0;i<4;i++)block(0,.181+i*.008,-.152,.051,.004,.065,rubber)
  }else if(!pistol){
    // Open reflex gate with illuminated rails.
    block(0,.067,-.048,.092,.022,.067,rubber)
    for(const s of [-1,1]){
      block(.042*s,.101,-.048,.011,.063,.033,grip)
      block(.042*s,.111,-.029,.006,.009,.007,led)
      block(.035*s,.139,-.048,.011,.028,.033,grip,0,s*.68)
    }
    block(0,.149,-.048,.066,.011,.033,grip)
    block(0,.155,-.048,.048,.003,.025,matte)
    for(const s of [-1,1]){
      block(.026*s,.15,-.03,.009,.004,.001,steel)
      drum(-.026,.088,.004,.009,black,8,.042*s)
      drum(-.021,.088,.002,.002,steel,6,.042*s)
      for(let k=0;k<3;k++)block(.048*s,.101+k*.009,-.048,.003,.005,.031,matte)
    }
    block(0,.071,-.046,.047,.011,.087,matte)
    block(0,.071,-.001,.026,.005,.004,led)
    block(0,.068,-rail,.018,.037,.021,black)
    block(0,.083,-rail+.011,.014,.009,.007,accent)
  }else{
    block(0,.072,-.197,.018,.026,.014,steel)
    block(0,.079,-.187,.009,.012,.006,led)
  }
  const body=bake()
  // Gloved hand wrapped around the guard, ribbed carbon fabric and cuff.
  const z=-support
  part=4
  rounded(-.098,-.179,z+.111,.071,.074,.205,grip,.67,-.55)
  rounded(-.202,-.3,z+.226,.083,.088,.189,rubber,.63,-.64)
  rounded(-.081,-.153,z+.068,.079,.078,.067,matte)
  rounded(-.072,-.142,z+.065,.08,.079,.052,black)
  rounded(-.077,-.15,z+.066,.079,.078,.037,accent)
  rounded(-.059,-.121,z+.056,.074,.075,.062,grip)
  rounded(-.037,-.064,z,.069,.083,.071,grip)
  rounded(-.066,-.044,z,.037,.049,.061,rubber)
  for(let j=0;j<4;j++){
    rounded(.045,-.056,z-.034+j*.023,.022,.037,.016,rubber)
    rounded(.046,-.036,z-.034+j*.023,.019,.031,.016,matte)
  }
  rounded(-.058,-.012,z+.037,.018,.026,.07,grip,-.2)
  rounded(-.058,-.004,z+.032,.019,.016,.044,matte,-.2)
  // Knuckle plates and the luminous strip on the gauntlet.
  for(let i=0;i<4;i++){
    rounded(-.093,-.057,z-.032+i*.024,.017,.023,.013,matte,.35)
    block(-.107,-.057,z-.032+i*.024,.003,.014,.006,steel,.35)
  }
  block(-.132,-.116,z+.087,.028,.041,.072,rubber,-.7,.42)
  block(-.145,-.107,z+.087,.008,.012,.052,led,-.7,.42)
  part=0
  rounded(.046,-.121,.063,.068,.094,.085,grip)
  rounded(.109,-.158,.13,.082,.076,.149,rubber,.42,.69)
  return {material,distant,body,full:bake(),length,support}
}
export function arsenal(){
  const m=finish()
  return Array.from({length:5},(_,i)=>weapon(i,m))
}
