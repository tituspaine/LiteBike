// A single clock drives the whole entrance. The actor is posed in bike-local
// space so the pit cameras can reuse it for either team, in any order.
import * as T from 'three'

const V=T.Vector3, down=new V(0,-1,0),rest=new T.Quaternion(0,0,1,0), PI=Math.PI
const {lerp,smoothstep,clamp}=T.MathUtils
const fabric=0x282c3c, armor=0x363c51, rubber=0x202238, steel=0x9ba6bd, trim=0x191b28
const light='lamp',glass='visor'

export function performer(){
  const group=new T.Group(),bones=[], batches=new Map()
  function bone(){
    const b=new T.Bone()
    bones.push(b)
    group.add(b)
    return b
  }
  const torso=bone(),pelvis=bone(),helmet=bone(),zip=bone(),slider=bone()
  const suit=new T.MeshStandardMaterial({vertexColors:true,metalness:.26,roughness:.43,side:T.DoubleSide})
  const lens=new T.MeshStandardMaterial({vertexColors:true,metalness:.84,roughness:.123,side:T.DoubleSide})
  const neon=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false,side:T.DoubleSide})

  // Join rigid armor, boots and helmet panels into three draws. Each vertex
  // follows one joint. The rounded gaskets conceal the gap at a bent joint.
  function part(joint,finish,g){
    const mat=finish===light?neon:finish===glass?lens:suit
    if(!batches.has(mat))batches.set(mat,{p:[],n:[],c:[],bone:[],weights:[],ids:[]})
    const b=batches.get(mat),offset=b.p.length/3,idx=bones.indexOf(joint)
    const rgb=new T.Color(mat===neon?0xffffff:mat===lens?0x403758:finish)
    if(!g.attributes.normal)g.computeVertexNormals()
    const {position:p,normal:n}=g.attributes
    for(let i=0;i<p.count;i++){
      b.p.push(p.getX(i),p.getY(i),p.getZ(i))
      b.n.push(n.getX(i),n.getY(i),n.getZ(i))
      b.c.push(rgb.r,rgb.g,rgb.b)
      b.bone.push(idx,0,0,0)
      b.weights.push(1,0,0,0)
    }
    for(const k of g.index.array)b.ids.push(k+offset)
  }
  // Horizontal outlines [height, half width, depth, longitudinal offset].
  function shell(joint,finish,rows,arc=PI,count=14){
    const p=[],ids=[]
    for(const [j,[y,w,d,z=0]] of rows.entries())for(let i=0;i<=count;i++){
      const a=arc*(2*i/count-1),k=p.length/3
      p.push(Math.sin(a)*w,y,z-Math.cos(a)*d)
      if(i&&j)ids.push(k-count-2,k-1,k,k-count-2,k,k-count-1)
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(p,3))
    g.setIndex(ids)
    part(joint,finish,g)
  }
  function round(joint,finish,x,y,z,w,h,d,tilt=0){
    part(joint,finish,new T.SphereGeometry(1,10,7).scale(w,h,d).rotateX(tilt).translate(x,y,z))
  }
  function stripe(joint,finish,x,y,z,w,h,d,turn=0,tilt=0){
    part(joint,finish,new T.BoxGeometry(w,h,d).rotateZ(turn).rotateX(tilt).translate(x,y,z))
  }
  // Helmet with a recessed chin, brow, tinted wraparound shield and comms.
  shell(helmet,armor,[[-.215,.11,.141,-.044],[-.165,.191,.218,-.067],[-.1,.229,.247,-.043],
    [.053,.246,.243,-.02],[.117,.214,.204],[.188,.135,.141],[.213,.065,.071],[.217,.001,.001]],PI,20)
  shell(helmet,glass,[[-.087,.237,.261,-.044],[-.031,.256,.273,-.045],[.03,.256,.263,-.033],[.061,.249,.248,-.023]],1.76,22)
  shell(helmet,light,[[.056,.253,.249,-.026],[.073,.244,.241,-.024]],1.92,22)
  shell(helmet,trim,[[-.186,.164,.181,-.097],[-.14,.207,.232,-.063],[-.115,.232,.254,-.042]],.79)
  shell(helmet,light,[[-.163,.18,.226,-.066],[-.15,.192,.232,-.064]],.48,9)
  shell(helmet,light,[[.076,.246,.244,-.026],[.13,.206,.194],[.197,.128,.138],[.219,.077,.071]],.17,5)
  shell(helmet,steel,[[-.098,.235,.255,-.054],[-.092,.243,.269,-.046]],1.66,24)
  shell(helmet,trim,[[.082,.244,.235,-.027],[.134,.206,.206,-.002]],1.68,24)
  shell(helmet,light,[[.092,.241,.236,-.028],[.103,.231,.226,-.023]],1.27,24)
  shell(helmet,rubber,[[-.256,.12,.11],[-.126,.141,.142]])
  shell(pelvis,fabric,[[-.146,.112,.116],[-.09,.243,.154],[.03,.245,.17],[.136,.185,.143]])
  shell(torso,fabric,[[-.048,.182,.139],[.148,.178,.148],[.276,.18,.15],[.49,.242,.187],
    [.592,.274,.158],[.658,.157,.131],[.723,.112,.118]])
  shell(torso,rubber,[[.07,.21,.154],[.14,.197,.153]])
  shell(torso,armor,[[.31,.197,.166],[.452,.247,.19],[.55,.261,.184],[.611,.23,.144]],1.67)
  stripe(torso,steel,0,.11,-.156,.109,.058,.019)
  stripe(torso,trim,0,.343,-.182,.05,.475,.023,0,-.082)
  stripe(zip,light,0,.5,0,.018,1,.016)
  for(let j=0;j<5;j++){
    const y=.24+.076*j
    stripe(torso,trim,0,y,.157,.17,.064,.05)
    stripe(torso,light,0,y,.186,.063,.014,.006)
  }
  const limbs=[-1,1].map(sign=>{
    const thigh=bone(),shin=bone(),boot=bone(),arm=bone(),forearm=bone(),hand=bone()
    for(const [finish,r,x] of [[trim,.074,.219],[steel,.053,.236],[light,.038,.246],[rubber,.025,.255]])
      part(helmet,finish,new T.CylinderGeometry(r,r,.015,12).rotateZ(PI/2).translate(sign*x,-.048,.014))
    stripe(torso,light,sign*.114,.493,-.174,.191,.032,.022,sign*.37)
    stripe(torso,steel,sign*.118,.433,-.176,.152,.015,.014,sign*.37)
    for(let j=0;j<3;j++)stripe(torso,armor,sign*.12,.198+j*.045,-.119,.114,.025,.026,sign*.26)
    // Limb parts extend from y=0 at the proximal joint to y=1. The pose
    // scales only this coordinate, keeping the cuffs and pads rigid in width.
    shell(thigh,fabric,[[0,.129,.139],[.29,.138,.134],[.84,.102,.102],[1,.087,.081]],PI,10)
    shell(thigh,armor,[[.16,.136,.14],[.26,.143,.147],[.71,.124,.129],[.788,.115,.119]],1.92,9)
    shell(thigh,light,[[.325,.143,.145],[.37,.141,.144]],1.93,9)
    shell(shin,trim,[[0,.088,.103],[.26,.098,.104],[.54,.094,.1],[.92,.079,.079],[1,.077,.076]],PI,10)
    shell(shin,armor,[[.16,.103,.117],[.36,.106,.115],[.802,.089,.095]],1.74,9)
    shell(shin,light,[[.672,.096,.102],[.72,.093,.101]],1.3,7)
    round(shin,armor,0,0,-.018,.114,.251,.121)
    round(boot,trim,0,-.021,-.052,.101,.087,.192,.09)
    stripe(boot,rubber,0,-.083,-.053,.182,.04,.306)
    stripe(boot,steel,0,-.047,-.208,.139,.027,.042)
    stripe(boot,light,0,-.049,.086,.13,.021,.038)
    shell(arm,fabric,[[0,.105,.104],[.21,.118,.113],[.68,.096,.097],[1,.074,.074]],PI,10)
    round(arm,armor,0,.07,0,.136,.42,.142)
    shell(arm,light,[[.22,.137,.139],[.307,.127,.129]],PI,10)
    shell(arm,trim,[[.39,.116,.109],[.498,.111,.104]],PI,10)
    round(forearm,trim,0,0,0,.089,.273,.09)
    shell(forearm,armor,[[0,.079,.079],[.212,.099,.095],[.75,.075,.073],[1,.062,.067]],PI,10)
    shell(forearm,light,[[.64,.084,.083],[.732,.08,.078]],PI,10)
    shell(forearm,rubber,[[.835,.075,.08],[.963,.072,.074]],PI,10)
    round(hand,trim,0,0,0,.08,.099,.086)
    round(hand,armor,sign*.034,.012,-.026,.056,.072,.062)
    round(hand,trim,-sign*.063,.012,-.045,.035,.061,.037)
    for(let j=0;j<3;j++)stripe(hand,steel,sign*.05,-.036+j*.026,-.073,.041,.009,.018)
    return {sign,thigh,shin,boot,arm,forearm,hand}
  })
  // Curved gasket, visor surround, chin grille and two air slots.
  shell(helmet,trim,[[-.095,.239,.265,-.044],[-.083,.242,.268,-.044]],1.82,22)
  shell(helmet,trim,[[.071,.247,.243,-.026],[.092,.238,.228,-.018]],1.76,22)
  shell(helmet,rubber,[[-.166,.2,.243,-.068],[-.116,.235,.247,-.063]],.57,10)
  for(let i=0;i<3;i++){
    const h=-.163+i*.016
    shell(helmet,i===1?steel:armor,[[h,.214,.245,-.068],[h+.007,.22,.249,-.069]],.472,10)
  }
  shell(torso,trim,[[.589,.228,.157],[.65,.181,.149],[.68,.148,.133]])
  shell(torso,armor,[[.637,.187,.149],[.655,.18,.15]],1.56)
  shell(torso,steel,[[.142,.207,.156],[.156,.202,.158]],1.53)
  stripe(slider,steel,0,0,-.018,.048,.056,.023)
  stripe(slider,light,0,.001,-.032,.026,.027,.01)
  for(let j=0;j<16;j++)stripe(torso,steel,0,.165+.027*j,-.18-.0024*j,.038,.005,.013)
  for(const {sign,arm,forearm,thigh,shin,boot,hand} of limbs){
    for(let j=0;j<3;j++)stripe(helmet,steel,sign*(.132+j*.023),-.123,-.265+j*.016,.008,.041,.012,-sign*.46)
    stripe(helmet,trim,sign*.112,.15,-.143,.03,.029,.052,sign*.17,.76)
    // Upper harness buckles, lapped breastplates and mesh armor.
    stripe(torso,trim,sign*.116,.538,-.157,.193,.116,.046,sign*.31)
    stripe(torso,armor,sign*.105,.515,-.183,.143,.055,.028,sign*.27)
    stripe(torso,light,sign*.105,.476,-.202,.161,.017,.014,sign*.27)
    stripe(torso,steel,sign*.157,.58,-.153,.059,.047,.037,sign*.33)
    stripe(torso,rubber,sign*.157,.581,-.176,.028,.026,.018,sign*.33)
    for(let i=0;i<3;i++){
      stripe(torso,trim,sign*.125,.284+i*.035,-.13-i*.007,.158,.024,.037,sign*.29)
      stripe(torso,armor,sign*.135,.288+i*.035,-.148-i*.007,.113,.009,.012,sign*.29)
      stripe(hand,trim,sign*.003,-.039+i*.036,-.071,.113,.028,.037)
    }
    shell(arm,armor,[[.034,.131,.128],[.167,.144,.141],[.237,.14,.137]],1.72,10)
    shell(forearm,trim,[[.202,.105,.102],[.36,.111,.107],[.525,.101,.096],[.683,.081,.085]],1.84,10)
    shell(thigh,trim,[[.684,.121,.125],[.774,.114,.115],[.795,.109,.115]],PI,10)
    shell(shin,trim,[[.069,.113,.132],[.177,.11,.13],[.243,.108,.124]],1.372,10)
    for(const [joint,y,x] of [[arm,.125,.136],[forearm,.122,.101],[shin,.027,.11],[boot,.008,.086]]){
      for(const [m,r,offset] of [[rubber,.053,0],[steel,.043,.007],[trim,.034,.013],[light,.015,.021]])
        part(joint,m,new T.CylinderGeometry(r,r,.012,10).rotateZ(PI/2).scale(1,joint===boot?1:2.24,1).translate(-sign*(x+offset),y,0))
    }
  }
  const skeleton=new T.Skeleton(bones)
  for(const [mat,b] of batches){
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(b.p,3))
    geometry.setAttribute('normal',new T.Float32BufferAttribute(b.n,3))
    geometry.setAttribute('color',new T.Float32BufferAttribute(b.c,3))
    geometry.setAttribute('skinIndex',new T.Uint8BufferAttribute(b.bone,4))
    geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(b.weights,4))
    geometry.setIndex(b.ids)
    const mesh=new T.SkinnedMesh(geometry,mat)
    mesh.bind(skeleton)
    mesh.frustumCulled=false
    group.add(mesh)
  }

  const axis=new V(),bend=new V(),mid=new V(),delta=new V(),target=new V(),joint=new V(),pole=new V()
  function segment(b,a,c){
    delta.subVectors(c,a)
    b.position.copy(a)
    b.scale.y=delta.length()
    b.quaternion.setFromUnitVectors(down,delta.normalize()).multiply(rest)
  }
  // Two-link inverse kinematics with a lateral pole for knee/elbow direction.
  function limb(first,second,a,b,length,pole){
    axis.subVectors(b,a)
    const half=axis.length()*.5
    axis.normalize()
    bend.copy(pole).addScaledVector(axis,-axis.dot(pole)).normalize()
    mid.copy(a).addScaledVector(axis,half)
    mid.addScaledVector(bend,Math.sqrt(Math.max(.001,length*length-half*half)))
    segment(first,a,mid)
    segment(second,mid,b)
  }
  const root=pelvis.position
  function local(v,x,y,z){
    return v.set(x,y,z).applyQuaternion(torso.quaternion).add(root)
  }
  // Contact keys are in bike-local metres. Cubic tangents keep the take
  // continuous if the room clock skips a frame or jumps into the sequence.
  const hips=[
    [2.12,.88,1.048,.39],[2.32,.826,.957,.326],[2.5,.723,1.018,.31],
    [2.7,.51,1.286,.35],[2.92,.214,1.39,.427],[3.05,.051,1.28,.46],
    [3.23,0,1.064,.448],[3.32,0,1.119,.44],[3.43,0,1.103,.44]
  ]
  const bendKeys=[
    [2.12,-.055,.085,0],[2.36,-.365,.46,-.066],[2.57,-.606,.43,-.074],
    [2.86,-.865,.194,-.068],[3.1,-.802,.053,-.039],[3.23,-1.027,0,0],
    [3.36,-.94,0,0],[3.55,-.951,0,0],[3.81,-.928,0,0],[4.19,-.985,0,0]
  ]
  const crossing=[
    [2.42,.745,.105,.651],[2.59,.755,.212,.708],[2.76,.69,.814,1.172],
    [2.86,.466,1.4,1.34],[2.955,.046,1.702,1.266],[3.062,-.446,1.406,1.039],
    [3.192,-.558,.793,.578],[3.315,-.408,.501,.405],[3.38,-.408,.506,.405]
  ]
  const planted=[
    [2.156,1.01,.105,.285],[2.291,.946,.206,.215],[2.45,.572,.55,.295],
    [2.56,.411,.512,.397],[2.66,.411,.506,.403]
  ]
  function sample(out,t,keys){
    const end=keys.length-1
    let i=0
    while(i<end-1&&keys[i+1][0]<t)i++
    const p=keys[Math.max(0,i-1)],a=keys[i],b=keys[i+1],c=keys[Math.min(end,i+2)]
    const dt=b[0]-a[0],f=clamp((t-a[0])/dt,0,1),s=f*f*(3-2*f)
    const left=dt*f*(1-f)*(1-f)/(b[0]-p[0]),right=dt*f*f*(f-1)/(c[0]-a[0])
    for(let j=1;j<=3;j++)out.setComponent(j-1,lerp(a[j],b[j],s)+(b[j]-p[j])*left+(c[j]-a[j])*right)
    return out
  }
  const angle=new V(),ref=new V()
  function pose(seconds,color,side){
    const t=Math.max(0,seconds),fade=(a,b)=>smoothstep(t,a,b)
    neon.color.set(color)
    // Decelerate into a split stance, rolling the heel at each footfall.
    const stride=t<1.7?t*3.1-Math.max(0,t-1.32)**2*(.27/.38**2):5
    const phase=PI*stride,walk=1-fade(1.29,1.712),inhale=Math.sin(4.19*t)
    const zipIn=fade(1.37,1.695),pull=fade(1.665,2.123),release=fade(2.118,2.455)
    const lean=fade(2.176,3.225),ride=fade(2.55,3.31),mount=fade(2.115,2.29)
    const arc=Math.sin(PI*fade(2.56,3.33))
    const line=lerp(1,.88,stride/5)
    root.set(side*(line-.05*Math.sin(phase)*walk),1.045-.039*Math.cos(phase*2)*walk,
      lerp(3.8,.39,stride/5))
    sample(ref,t,hips);ref.x*=side
    root.lerp(ref,mount)
    sample(angle,t,bendKeys)
    torso.position.copy(root)
    torso.position.y+=.006*inhale
    torso.rotation.set(angle.x+.016*Math.cos(phase*2)*walk-.033*zipIn*(1-pull),
      side*(angle.y-.145*Math.cos(phase-.27)*walk+.116*zipIn*(1-pull)),
      side*(angle.z+.035*Math.sin(phase)*walk+.027*pull*(1-release)),'YXZ')
    pelvis.rotation.set(0,side*(.125*Math.cos(phase)*walk+.203*arc),side*.067*arc)
    local(helmet.position,0,.937,-.021)
    helmet.position.y+=.013*lean-.009*Math.cos(2*phase-.36)*walk
    helmet.rotation.set(-.008-.208*zipIn*(1-pull)-.168*arc+.059*ride,
      side*(.068*Math.sin(phase*.52)*walk+.49*Math.sin(PI*fade(1.97,3.21))),
      side*(.018*Math.sin(phase)*walk-.083*arc),'YXZ')
    const glowY=.153+.447*pull
    local(zip.position,0,.148,-.181)
    zip.quaternion.copy(torso.quaternion)
    zip.rotateX(-.081)
    zip.scale.y=.001+.446*pull
    local(slider.position,0,glowY,-.189-glowY*.078)
    slider.quaternion.copy(torso.quaternion)
    for(const {sign,thigh,shin,boot,arm,forearm,hand} of limbs){
      const outside=sign===side
      const offset=outside?0:1,step=2*Math.floor((stride-offset)/2)+offset
      const f=clamp(stride-step,0,1),swing=Math.sin(PI*f),q=smoothstep(f,0,1)
      // Both horizontal coordinates are constant throughout the stance.
      const contact=lerp(clamp((step-.5)/5,0,1),clamp((step+1.5)/5,0,1),q)
      target.set(side*lerp(1,.88,contact)+sign*.132,.105+.147*swing,lerp(3.8,.39,contact)+(outside?-.105:-.08))
      const weight=outside?fade(2.135,2.3):fade(2.37,2.56)
      sample(ref,t,outside?planted:crossing);ref.x*=side
      target.lerp(ref,weight)
      boot.position.copy(target)
      boot.rotation.set(-.39*swing*Math.cos(PI*f)-.143*lean-(outside?.27:.764)*arc,
        sign*(-.07+.18*swing)-(outside?0:side*.83*arc),outside?0:side*.91*arc,'YXZ')
      joint.set(sign*.151,0,0).applyQuaternion(pelvis.quaternion).add(root)
      const sweep=outside?0:Math.sin(PI*fade(2.568,3.192))
      limb(thigh,shin,joint,target,.52,pole.set(sign*(.124+.626*lean)-side*sweep*1.34,.86*sweep,-1+.51*sweep))
      // The near hand grips first. The other hand braces on the tank
      // before crossing to the far bar, after the hips clear the saddle.
      const sway=Math.cos(phase-.23)*walk*(outside?-1:1)
      local(target,sign*(.354+.026*Math.abs(sway)),-.038+.064*Math.abs(sway),-.111+.341*sway)
      const reach=outside?pull:0
      local(joint,sign*(outside?.062:.094),.147+.442*reach,-.251-.039*reach)
      target.lerp(joint,zipIn)
      if(outside)target.lerp(joint.set(sign*.427,1.182,-.592),release)
      else {
        target.lerp(joint.set(side*.097,1.364,-.13),fade(2.102,2.48))
        target.lerp(joint.set(sign*.427,1.182,-.592),fade(2.698,3.169))
      }
      hand.position.copy(target)
      hand.rotation.set(.71*release,sign*.24*zipIn*(1-release),sign*.63*zipIn*(1-release))
      local(joint,sign*.261,.607,0)
      limb(arm,forearm,joint,target,.381,pole.set(sign*(.52+.36*lean),-.52+.22*lean,.73))
    }
  }
  return {group,pose,root,helmet,slider,boots:limbs.map(p=>p.boot)}
}
