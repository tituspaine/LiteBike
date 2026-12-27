// A single clock drives the whole entrance. The actor is posed in bike-local
// space so the pit cameras can reuse it for either team, in any order.
import * as T from 'three'

const V=T.Vector3, up=new V(0,1,0), PI=Math.PI
const {lerp,smoothstep,clamp}=T.MathUtils
const fabric=0x43485e, armor=0x535e78, rubber=0x202238, steel=0x9ba6bd, trim=0x262940
const light='lamp',glass='visor'

export function performer(){
  const group=new T.Group(),bones=[], batches=new Map()
  function bone(){
    const b=new T.Bone()
    bones.push(b)
    group.add(b)
    return b
  }
  const torso=bone(),pelvis=bone(),helmet=bone(),zip=bone()
  const suit=new T.MeshStandardMaterial({vertexColors:true,metalness:.26,roughness:.43,side:T.DoubleSide})
  const lens=new T.MeshStandardMaterial({vertexColors:true,metalness:.45,roughness:.2,side:T.DoubleSide})
  const neon=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false,side:T.DoubleSide})

  // Join rigid armor, boots and helmet panels into three draws. Each vertex
  // follows one joint. The rounded gaskets conceal the gap at a bent joint.
  function part(joint,finish,g){
    const mat=finish===light?neon:finish===glass?lens:suit
    if(!batches.has(mat))batches.set(mat,{p:[],n:[],c:[],bone:[],weights:[],ids:[]})
    const b=batches.get(mat),offset=b.p.length/3,idx=bones.indexOf(joint)
    const rgb=new T.Color(mat===neon?0xffffff:mat===lens?0x393354:finish)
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
    shell(thigh,armor,[[.16,.136,.14],[.26,.143,.147],[.71,.119,.123],[.788,.104,.109]],1.92,9)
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
    b.quaternion.setFromUnitVectors(up,delta.normalize())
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
  function pose(seconds,color,side){
    const t=Math.max(0,seconds),fade=(a,b)=>smoothstep(t,a,b)
    neon.color.set(color)
    const stride=5*Math.min(1,t/1.7),phase=PI*stride,walk=1-fade(1.32,1.72)
    const zipIn=fade(1.48,1.77),pull=fade(1.74,2.27),release=fade(2.27,2.49)
    const lean=fade(2.31,3.34),ride=fade(2.55,3.31),lift=Math.sin(PI*fade(2.38,3.29))
    const arc=Math.sin(PI*fade(2.41,3.27))
    root.set(side*lerp(1,.88,stride/5)*(1-ride)+.046*Math.sin(phase)*walk,
      1.019-.038*Math.cos(phase*2)*walk+.206*lift+.085*ride,
      lerp(3.8,.39,stride/5)+.05*ride)
    torso.position.copy(root)
    torso.rotation.set(-.064-.91*lean+.021*Math.cos(phase*2)*walk,
      -.135*Math.cos(phase)*walk+side*.32*Math.sin(lean*PI),.038*Math.sin(phase)*walk,'YXZ')
    pelvis.rotation.y=.126*Math.cos(phase)*walk
    local(helmet.position,0,.956,-.019)
    helmet.rotation.set(.035-.128*zipIn*(1-release)-.046*lean,
      side*.24*Math.sin(PI*fade(1.22,2.46)),.028*Math.sin(phase)*walk,'YXZ')
    local(zip.position,0,.148,-.174)
    zip.quaternion.copy(torso.quaternion)
    zip.rotateX(-.081)
    zip.scale.y=.001+.446*pull
    for(const {sign,thigh,shin,boot,arm,forearm,hand} of limbs){
      const outside=sign===side
      const offset=outside?0:1,step=2*Math.floor((stride-offset)/2)+offset
      const f=clamp(stride-step,0,1),swing=Math.sin(PI*f)
      // Hold a fixed world contact until the other boot takes the load.
      const contact=u=>lerp(3.8,.39,clamp(u/5,0,1))
      const z=lerp(contact(step-.5),contact(step+1.5),smoothstep(f,0,1))
      target.set(side*lerp(1,.88,stride/5)+sign*.132,.105+.139*swing,z+sign*.059)
      if(outside){
        const peg=fade(2.91,3.35)
        target.lerp(joint.set(sign*.412,.503,.403),peg)
      }else{
        const over=fade(2.55,3.05)
        target.x=lerp(target.x,sign*.58,over)+side*.164*fade(3.06,3.34)
        target.y+=1.438*fade(2.36,2.71)-1.038*fade(2.94,3.34)
        target.z+=.37*arc
        target.z=lerp(target.z,.404,ride)
      }
      boot.position.copy(target)
      boot.rotation.set(-.38*swing-.13*ride,sign*-.07,0)
      joint.copy(root);joint.x+=sign*.161
      limb(thigh,shin,joint,target,.509,pole.set(sign*(.14+.385*lean),0,-1))
      // Opposite arm swings through the stride, then pulls the illuminated
      // zipper from the waist to the throat before reaching for the bars.
      const sway=Math.cos(phase)*walk*(outside?1:-1)
      local(target,sign*.363,-.055+.084*Math.abs(sway),-.088+.332*sway)
      const reach=outside?pull:0
      local(joint,sign*.04,.147+.439*reach,-.234-.033*reach)
      target.lerp(joint,zipIn*(1-release))
      target.lerp(joint.set(sign*.427,1.182,-.592),fade(outside?2.41:2.29,outside?3.23:3.04))
      hand.position.copy(target)
      hand.rotation.x=lean*.83
      local(joint,sign*.261,.61,0)
      limb(arm,forearm,joint,target,.372,pole.set(sign*.41,-.66,.84))
    }
  }
  return {group,pose}
}
