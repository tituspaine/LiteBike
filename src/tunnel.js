// One continuous set for the full squad. The server clock drives the edit,
// so a late viewer can join on the same pose without replaying earlier shots.
import * as T from 'three'
import {makeBike} from './bike.js'
import {performer} from './performer.js'
const {lerp,clamp}=T.MathUtils
const PI=Math.PI
const fade=(a,b,x)=>T.MathUtils.smoothstep(x,a,b)
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
export const featured=t=>!reduced&&t>=1.42&&t<3.36
const lane=3.43

// A long, floodlit industrial tunnel with service recesses and overhead
// trusses. All profiles share a unit cube and one material. The fourth
// component of each instance is a surface identifier, independent of color.
function hangar(scene,u){
  const transforms=[],attr=[],m=new T.Matrix4(),size=new T.Vector3()
  const box=(x,y,z,w,h,d,t,spin=0)=>{
    transforms.push(m.makeRotationZ(spin).scale(size.set(w,h,d)).setPosition(x,y,z).clone())
    attr.push(t)
  }
  box(0,3.6,28,25,8,.31,1)
  box(0,6.7,8,24,.4,48,0)
  for(let i=-5;i<=8;i++){
    const z=i*3.36
    box(0,6.24,z,23,.36,.38,1)
    box(0,6.01,z,20,.048,.187,2)
    for(let j=-4;j<=4;j++){
      const x=j*2.12
      box(x,6.34,z+1.72,.29,.28,3.16,0)
      box(x+.123,6.21,z+1.72,.033,.08,3.16,1)
      if(j%2===0){
        box(x,6.11,z+1.67,.092,.047,2.462,3)
        box(x+.21,6.11,z+1.67,.048,.047,2.462,3)
      }
    }
    for(let s=-1;s<=1;s+=2){
      const side=s*10.21
      box(s*10.71,3,z,.4,7,3.42,0)
      box(side,2.46,z,.55,5.12,.47,1)
      box(s*9.935,2.69,z,.054,4.14,.088,2)
      box(s*9.183,5.318,z,.39,2.714,.463,1,s*PI/4)
      box(s*9.01,5.142,z-.13,.087,2.53,.19,3,s*PI/4)
      box(s*10.446,2.873,z+1.68,.21,4.74,2.96,4)
      box(s*10.198,.681,z+1.681,.4,1.37,3.14,5)
      box(s*9.993,1.207,z+1.68,.058,.075,2.68,2)
      box(s*10.328,4.49,z+1.68,.065,.068,2.94,3)
      box(s*9.952,.331,z+1.68,.065,.094,2.76,3)
      box(s*10.039,3.076,z+1.68,.555,.174,3.19,1)
      // The grille is part of the service panel finish. No boxes per slat.
      box(s*9.959,.789,z+1.68,.041,.42,2.23,4)
    }
  }
  // Thin columns begin beyond the riders, leaving the camera rail clear.
  for(let l=-3;l<3;l++){
    const x=(l+.5)*lane
    for(let i=0;i<5;i++){
      const z=6.69+i*4.52
      box(x,2.96,z,.281,6.18,.505,1)
      box(x,2.46,z-.26,.086,3.964,.053,2)
      box(x,.379,z,.394,.738,.654,5)
      box(x,3.809,z-.34,.209,.042,.042,3)
      if(i<2){
        box(x,3.217,z-.29,.315,.817,.116,4)
        box(x,3.144,z-.364,.154,.27,.061,6)
        box(x,.17,z-.343,.326,.037,.047,3)
      }
      for(let k=-1;k<=1;k+=2){
        box(x+k*.61,5.392,z,.244,1.931,.441,0,-k*PI/4)
        box(x+k*.71,5.273,z-.21,.062,1.584,.098,3,-k*PI/4)
      }
    }
  }
  for(let j=0;j<21;j++)box(0,.403+j*.287,27.82,20,.08,.072,j%4===0?3:2)
  const geo=new T.BoxGeometry()
  geo.setAttribute('kind',new T.InstancedBufferAttribute(new Float32Array(attr),1))
  const steel=new T.ShaderMaterial({
    uniforms:u,
    vertexShader:`
      attribute float kind;
      varying vec3 p;
      varying float k,light;
      void main(){
        vec4 at=instanceMatrix*vec4(position,1.);
        vec3 n=normalize(mat3(instanceMatrix)*normal);
        light=.38+max(0.,dot(n,vec3(.37,.64,-.58)));
        p=at.xyz;
        k=kind;
        gl_Position=projectionMatrix*viewMatrix*at;
      }`,
    fragmentShader:`
      uniform vec3 wash;
      uniform float clock;
      varying vec3 p;
      varying float k,light;
      void main(){
        vec3 v=cameraPosition-p;
        float f=length(v);
        float bleed=.9+.08*cos(p.z*1.87-clock*1.44);
        float edge=smoothstep(5.2,6.,p.y);
        float louvers=.28+.68*smoothstep(.03,.43,fract(p.y*7.32));
        float caution=step(.51,fract((p.y+p.z)*2.3+p.x));
        vec3 color=vec3(.043,.052,.082)+wash*.061;
        if(k<.5)color*=.48;
        else if(k<1.5)color*=light+.19*edge;
        else if(k<2.5)color=wash*bleed*.82+vec3(.061);
        else if(k<3.5)color=vec3(.596,.642,.748)*bleed;
        else if(k<4.5)color*=louvers*light;
        else if(k<5.5)color=mix(color*.4,vec3(.62,.44,.219),caution*step(.42,p.y));
        else color=vec3(1.,.38,.067);
        float mist=smoothstep(4.,33.,f)*.89;
        float key=.5+.5*cos((p.z-clock*2.86)*1.4);
        float low=1.-smoothstep(.03,1.6,p.y);
        color+=wash*key*low*.17;
        gl_FragColor=vec4(mix(color,vec3(.029,.046,.084)+.138*wash,mist),1.);
      }`
  })
  const shell=new T.InstancedMesh(geo,steel,attr.length)
  transforms.forEach((transform,i)=>shell.setMatrixAt(i,transform))
  scene.add(shell)
}

// The deck combines scattered lamp reflections, recessed guides, rubber marks
// and wet aggregate in a single opaque pass. No mirror or post-process buffer.
function runway(scene,u){
  const deck=new T.Mesh(new T.PlaneGeometry(28,55),new T.ShaderMaterial({
    uniforms:u,
    vertexShader:`
      varying vec3 P;
      void main(){
        vec4 pos=modelMatrix*vec4(position,1.);
        P=pos.xyz;
        gl_Position=projectionMatrix*viewMatrix*pos;
      }`,
    fragmentShader:`
      uniform vec3 wash;
      varying vec3 P;
      float grain(vec2 p){
        vec3 q=fract(vec3(p.xyx)*vec3(.1027,.1199,.1342));
        q+=dot(q,q.yzx+29.71);
        return fract((q.x+q.y)*q.z);
      }
      float streak(float x,float r){return r*r/(r*r+x*x);}
      void main(){
        vec3 view=cameraPosition-P;
        float distance2=dot(view,view);
        vec2 p=P.xz;
        vec2 width=fwidth(p);
        float speck=mix(grain(floor(p*136.)),.5,smoothstep(.005,.044,max(width.x,width.y)));
        float marks=mix(grain(floor(p*vec2(3.4,56.))),.5,smoothstep(.012,.072,width.y));
        float scar=grain(floor(p*vec2(8.,3.)));
        float seam=abs(mod(p.y+1.06,2.12)-1.06);
        float x=abs(mod(p.x+1.715,3.43)-1.715);
        float border=streak(x-1.65,.068);
        float mat=streak(x,.33);
        vec2 ray=p-(view.xz/max(.19,view.y))*.72+marks*.047;
        float spot=streak(mod(ray.y+1.68,3.36)-1.68,.184);
        float key=streak(mod(ray.x+2.12,4.24)-2.12,.52);
        float bars=streak(mod(ray.x,3.43)-1.715,.257);
        float wet=.62+.19*speck+.132*marks-.116*mat+.091*scar;
        vec3 base=vec3(.079,.092,.135);
        base+=wash*(.12+.46*border+.28*bars+.13*spot);
        base+=vec3(.75,.85,1.)*(spot*key*.34+.17*key);
        base*=wet*(1.-.54*streak(seam,.014));
        float guide=streak(x-1.468,.012)*step(.25,mod(p.y,2.12));
        float stripe=streak(x-1.304,.061)*step(.8,fract(p.y*2.44))*.58;
        base+=wash*guide*.71+(stripe+.6*streak(x-1.53,.007))*vec3(.49,.54,.59);
        // Recessed starting rails with a broken highlight on the wet metal.
        float slot=(1.-smoothstep(.065,.081,abs(x-1.106)))*(1.-smoothstep(.04,.095,width.x));
        base=mix(base,vec3(.024,.039,.061)+wash*(.074+.124*speck),slot);
        base+=vec3(.38,.68,1.)*slot*step(.72,fract(p.y*1.19))*streak(x-1.127,.014);
        base+=wash*.116*mat*streak(p.y-.37,1.97);
        gl_FragColor=vec4(mix(base,vec3(.071,.094,.141)+wash*.19,smoothstep(140.,600.,distance2)),1.);
      }`
  }))
  deck.rotation.x=-PI/2;deck.position.set(0,-.008,7)
  scene.add(deck)
}

// One batched soft billboard pass for mist, headlamps, accent flares and
// exhaust. Ground contacts use the same palette with multiplicative shading.
function pools(scene,camera,shadows){
  const geo=new T.PlaneGeometry(1,1)
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    forceSinglePass:true,
    blending:shadows?T.NormalBlending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 point;
      varying vec3 color;
      void main(){
        point=uv*2.-1.;
        color=instanceColor;
        gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 point;
      varying vec3 color;
      void main(){
        float d=max(0.,1.-dot(point,point));
        float power=d*d*d;
        gl_FragColor=${shadows?'vec4(.004,.004,.013,power*color.r)':'vec4(color*power,1.)'};
      }`
  })
  const obj=new T.InstancedMesh(geo,mat,156)
  obj.renderOrder=shadows?1:3;obj.frustumCulled=false
  obj.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(obj)
  const flat=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-PI*.5)
  const transform=new T.Matrix4(),p=new T.Vector3(),s=new T.Vector3(),col=new T.Color()
  let index=0
  function add(x,y,z,w,h,tone,opacity,onDeck=false){
    transform.compose(p.set(x,y,z),shadows||onDeck?flat:camera.quaternion,s.set(w,h,1))
    obj.setMatrixAt(index,transform)
    col.copy(tone).multiplyScalar(opacity)
    obj.setColorAt(index++,col)
  }
  function finish(){
    obj.count=index
    if(index){
      obj.instanceMatrix.needsUpdate=true
      obj.instanceColor.needsUpdate=true
    }
    index=0
  }
  return {add,finish}
}

const cyan=new T.Color(.167,.624,1),amber=new T.Color(1,.249,.166)
const white=new T.Color(1,1,1),ice=new T.Color(.65,.82,1)

function seat(scene){
  const bike=makeBike('#fff',false)
  bike.userData.mounted(false)
  const actor=performer(),pod=new T.Group()
  const shot=new T.Mesh(new T.BoxGeometry(.041,.041,9.8),new T.MeshBasicMaterial({toneMapped:false}))
  pod.add(bike,actor.group,shot);scene.add(pod)
  return {actor,pod,bike,shot,paint:new T.Color(),color:null,kit:-1,model:-1}
}
function configure(o,p,color){
  if(o.model!==p.model||o.kit!==p.kit){
    o.bike.userData.configure(p.model,p.kit)
    o.model=p.model;o.kit=p.kit
  }
  if(o.color!==color){
    o.paint.set(color);o.bike.userData.tint(color)
    o.shot.material.color.copy(o.paint);o.color=color
  }
}

function pointCamera(camera,t,count,focus,aspect,side){
  const px=focus.pod.position.x,pz=focus.pod.position.z
  const head=focus.actor.helmet.position,hip=focus.actor.root
  const release=fade(3.92,4.52,t)
  const width=(count-1)*lane
  let span,depth,roll=0,shift=.112
  if(t<1.42&&!reduced){
    // Reverse dolly. Keep every helmet visible as the squad emerges.
    const a=t/1.42,turn=side*(.089-.182*a)
    depth=lerp(6.27,5.49,a)+width*.988
    const cx=side*(count===1?.462:.138)
    camera.position.set(cx+depth*turn,.792-.434*a,-depth)
    camera.lookAt(cx,1.02+.086*a,1.86-a)
    span=Math.max(3.96-.39*a,(width+3.17)*1.14/aspect)
    roll=.017*side*(1.-a)
  }else if(t<2.236&&!reduced){
    // Tight follow from the slider to the mirrored visor.
    const a=clamp((t-1.42)/.816,0,1)
    const x=px+head.x,z=pz+head.z
    depth=1.53-.168*a
    const dollyX=side*(.786-1.05*a)
    camera.position.set(x+dollyX,1.30+.415*a,z-depth)
    const rise=fade(1.49,2.18,t)
    camera.lookAt(x-side*.096,head.y-.462+.295*rise,z-.098)
    span=Math.max(1.612-.57*rise,1.23/aspect)
    depth=Math.hypot(depth,dollyX)
    roll=side*(.051-.093*a)
    shift=.018
  }else if(t<3.36&&!reduced){
    // Ride a short crane arc around the mounting side of the lead bike.
    const a=clamp((t-2.236)/1.124,0,1)
    const angle=side*(.422+.63*a)
    depth=4.81-.24*a
    const cx=px+hip.x*.39
    camera.position.set(cx+Math.sin(angle)*depth,2.11-.94*a,pz-Math.cos(angle)*depth)
    camera.lookAt(cx,1.06-.192*a+.209*Math.sin(PI*a),pz-.151)
    span=Math.max(3.39-.16*a,4.87/aspect)
    roll=side*(.018-.06*a)
    shift=.08
  }else{
    const a=reduced?.34:clamp((t-3.36)/1.14,0,1)
    const turn=side*(count===1?.72-.32*a:.165-.31*a)
    depth=7.31+width*.31
    camera.position.set(Math.sin(turn)*depth,.554+.216*a,-Math.cos(turn)*depth-2.48*release)
    camera.lookAt(0,.872+.091*a,-2.48*release)
    span=Math.max(3.65-.16*a,(width+(count===1?4.46:3.25))*1.125/aspect)
  }
  camera.aspect=aspect
  camera.fov=2*Math.atan(span/(2*depth))*180/PI
  if(roll)camera.rotateZ(roll)
  camera.updateProjectionMatrix()
  camera.projectionMatrix.elements[9]=shift
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  camera.updateMatrixWorld()
}

export function arenaIntro(renderer,environment){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(35,1,.055,62)
  const u={wash:{value:new T.Color()},clock:{value:0}}
  scene.environment=environment||null
  scene.background=new T.Color('#121c2a')
  runway(scene,u);hangar(scene,u)
  const shadows=pools(scene,camera,true),aura=pools(scene,camera,false)
  const team=[],vp=new T.Vector4()
  const addSeat=()=>{team.push(seat(scene))}
  let prepared=false
  function pose(rows,t,other,colors){
    const count=rows.length
    const sign=other?-1:1,mid=(count-1)*.5
    if(!count)return
    while(team.length<count)addSeat()
    for(let i=count;i<team.length;i++)team[i].pod.visible=false
    const hero=Math.floor(mid)
    const hue=u.wash.value
    hue.copy(other?amber:cyan)
    u.clock.value=t
    for(let j=0;j<count;j++){
      const seat=team[j],p=rows[j],bike=seat.bike
      const col=colors[p.color]
      configure(seat,p,col)
      seat.pod.visible=true
      // Offset the individual footfalls, glances, glove checks and launches.
      const style=((p.id||j+1)*.61803399%1)*2-1
      const stagger=j===hero?0:(j-hero)*.092+style*.085
      const a=seat.time=reduced?3.55:Math.max(0,t-stagger*(1.-.57*fade(2.39,3.87,t)))
      const jump=Math.max(0,a-4.037)
      const launch=15.82*jump*jump
      seat.pod.position.set((mid-j)*lane,0,Math.abs(mid-j)*.542-launch)
      seat.actor.pose(a,col,j===mid?sign:j<mid?-1:1,style)
      bike.userData.canopy?.(fade(3.257,3.426,a))
      bike.scale.y=1-.025*Math.sin(PI*fade(3.107,3.353,a))
      bike.userData.pitSpin?.(launch+Math.max(0,a-3.358)*6.43,a)
    }
    const view=renderer.getViewport(vp)
    pointCamera(camera,t,count,team[hero],view.z/view.w,count===2?-1:sign)
    for(let k=-3;k<3;k++){
      const x=(k+.5)*lane
      aura.add(x,2.36,6.26,2.36,9.87,hue,.192)
      aura.add(x,2.36,6.28,.39,7.56,hue,.238)
      aura.add(x,3.706,6.17,6.91,.155,ice,.352)
      aura.add(x,1.83,10.82,3.38,9.37,hue,.13)
      aura.add(x,4.48,6.21,7.55,2.89,ice,.092)
      // The gantry lamps sweep down the launch lane in sequence.
      const power=.17+.39*fade(2.84,3.64,t)
      const z=6.42-((reduced?0:t)*4.4%11)
      aura.add(x,3.144,6.26,1.58,1.76,amber,.57)
      aura.add(x,.032,z,1.36,5.947,hue,power,true)
      aura.add(x,.044,z,1.86,.253,ice,power+.17,true)
    }
    for(let j=0;j<count;j++){
      const {actor,pod,paint,time:a,shot}=team[j]
      const x=pod.position.x,z=pod.position.z
      const rev=fade(3.255,3.572,a),burst=Math.sin(PI*fade(3.643,3.807,a))
      shadows.add(x,.026,z,3.22,7.29,white,.94)
      shadows.add(x,.03,z-1.371,1.56,2.74,white,.986)
      shadows.add(x,.029,z+1.409,1.68,2.91,white,.98)
      for(let k=0;k<2;k++){
        const foot=actor.boots[k].position
        if(foot.y<.49)shadows.add(x+foot.x,.027,z+foot.z,.831,1.19,white,clamp(1.165-2.914*foot.y,0,1))
      }
      aura.add(x,.014,z-2.47,1.567,5.702,ice,.268,true)
      aura.add(x,.008,z+1.764,3.214,5.367,paint,.23+.19*rev,true)
      aura.add(x,.993,z+2.78,3.64,3.98,paint,.29)
      const head=z-1.712
      aura.add(x,1.198,head,1.66,.675,ice,.32+.17*rev)
      aura.add(x,1.182,head,3.02,.048,ice,.526)
      if(!reduced){
        const w=fade(.18,.44,a)*(1.-fade(1.35,1.95,a))
        // A little water kicked up by the sole on each new foot plant.
        for(const boot of actor.boots)if(boot.position.y<.16){
          const b=boot.position
          aura.add(x+b.x,.061,z+b.z,.72,.157,ice,w*(.16-b.y)*3.41)
        }
      }
      if(a>1.59&&a<2.2){
        const hand=actor.slider.position
        aura.add(x+hand.x,hand.y,z+hand.z-.14,.514,.514,paint,.64*Math.sin(PI*fade(1.59,2.2,a)))
      }
      shot.visible=burst>.003
      if(shot.visible){
        shot.scale.set(.21+.8*burst,.21+.8*burst,1)
        shot.position.set(.237,1.169,-6.77)
        aura.add(x+.237,1.169,head-.161,2.29,1.79,paint,burst)
      }
      if(rev>.01){
        for(let k=0;k<8;k++){
          const s=(a*1.02+k*.618)%1
          const r=.88+2.83*s
          aura.add(x+Math.sin(k*3.4)*(.41+s),.142+s*1.13,z+1.586+s*1.66,
            r,.72*r,k%3===1?paint:ice,.278*rev*(1.-s))
        }
      }
    }
    shadows.finish();aura.finish()
    renderer.render(scene,camera)
  }
  pose.prepare=target=>{
    if(team.length<target){addSeat();return}
    if(!prepared){
      prepared=true
      renderer.compileAsync?.(scene,camera).catch(()=>{})
    }
  }
  return pose
}
