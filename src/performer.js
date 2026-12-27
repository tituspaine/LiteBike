import * as T from 'three'

const V=T.Vector3, down=new V(0,-1,0),rest=new T.Quaternion(0,0,1,0), PI=Math.PI
const {lerp,smoothstep,clamp}=T.MathUtils
const fabric=0x282c3c, armor=0x363c51, rubber=0x202238, steel=0x9ba6bd, trim=0x191b28
const light='lamp',glass='visor'

// One reusable armor mesh, a single rigid transform palette per actor. Every
// vertex has exactly one attachment, so the GPU only fetches one matrix.
let skin
function armorSurface(palette,paint,pulse){
  return new T.ShaderMaterial({
    uniforms:{palette:{value:palette},paint:{value:paint},pulse,solar:{value:false}},
    side:T.DoubleSide,
    vertexShader:`
      uniform mat4 palette[17];
      uniform bool solar;
      attribute vec4 pigment;
      attribute float joint;
      varying vec3 N,V,P;
      varying vec4 coat;
      void main(){
        mat4 bone=palette[int(joint)];
        vec4 p=modelMatrix*bone*vec4(position,1.);
        vec3 axis=bone[1].xyz;
        vec3 n=normal;
        n.y/=max(.000001,dot(axis,axis));
        N=mat3(modelMatrix)*mat3(bone)*n;
        V=cameraPosition-p.xyz;
        P=position;
        coat=pigment;
        // Local ceramic plates only. Keep the rubber, visor and clan LEDs.
        if(solar&&pigment.a<-.5){
          float band=step(.77,fract(.4+position.y*7.+abs(position.x)*3.));
          coat.rgb=mix(vec3(.69,.73,.75),vec3(.82,.42,.073),band);
        }
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 N,V,P;
      varying vec4 coat;
      uniform vec3 paint;
      uniform float pulse;
      float ribbon(float x,float w){return w*w/(x*x+w*w);}
      void main(){
        vec3 v=normalize(V),n=normalize(N);
        if(dot(v,n)<0.)n=-n;
        float glass=step(1.5,coat.a);
        float lamp=step(.5,coat.a)-glass;
        float metal=smoothstep(.015,.414,coat.b);
        vec3 refl=reflect(-v,n);
        float edge=pow(max(0.,1.-dot(v,n)),3.);
        float q=pow(max(0.,refl.y),3.);
        float side=ribbon(abs(refl.x)-.814,.045);
        // Band-limit the fabric to the pixel footprint. The visor and
        // clearcoat use the tunnel lights instead of glittering at distance.
        vec2 cloth=vec2(P.z+P.x,P.y)*143.;
        vec2 fw=fwidth(cloth);
        float grain=(sin(cloth.x*6.28)+sin(cloth.y*6.28))*.5*(1.-smoothstep(.24,.54,max(fw.x,fw.y)));
        vec3 glow=mix(vec3(.38,.57,1.),paint,.66);
        vec3 key=vec3(.68,.82,1.)*(.175+max(0.,dot(n,vec3(.5,.635,-.58)))*1.21);
        vec3 rim=glow*max(0.,dot(n,vec3(-.74,.41,.52)))+vec3(.86,.43,.205)*max(0.,dot(n,vec3(.82,.22,.51)));
        vec3 lit=coat.rgb*(key+1.82*rim)*(1.+grain*.135);
        lit+=vec3(.15,.23,.38)*(q*.26+side*.19)*(.34+metal);
        lit+=edge*(rim*.74+vec3(.115,.149,.18));
        lit+=vec3(.79,.865,1.)*ribbon(refl.y-.627,.045+glass*.03)*(.033+metal*.44);
        lit+=vec3(.038,.05,.08)*ribbon(refl.y+.124,.045);
        // Recessed joints and hard clearcoat highlights. Multiply the
        // ambient side below each plate, keeping LEDs at full brightness.
        float up=smoothstep(-.7,.5,n.y);
        float ceramic=1.-step(-.5,coat.a);
        float bank=ribbon(abs(refl.x)-.69,.022)*smoothstep(.06,.4,refl.y);
        lit=lit*(.46+.6*up)+vec3(.55,.76,1.)*bank*(.4*ceramic+.36*metal);
        lit+=glow*(edge*.22+q*.051)*ceramic;
        if(glass>.5){
          // Project the tunnel's staggered light banks onto smoked glass.
          // A narrow crown picks up the ceiling. The lower half stays dark.
          vec3 ray=refl/max(.18,max(abs(refl.x),max(abs(refl.z),abs(refl.y))));
          vec2 grid=vec2(ray.x+.12*ray.y,ray.y-.085*ray.x);
          float overhead=smoothstep(.065,.65,refl.y);
          float module=fract(grid.x*2.1-.087);
          float gap=smoothstep(.05,.135,module)*(1.-smoothstep(.89,.95,module));
          float rail=ribbon(grid.y-.392,.014)+.85*ribbon(grid.y-.466,.009);
          float strobe=ribbon(ray.z+.42,.032)*step(.74,refl.y);
          float strip=ribbon(abs(grid.x)-.79,.019)*smoothstep(-.32,.46,grid.y);
          lit=mix(vec3(.002,.003,.008),glow*.127,edge);
          lit+=vec3(.005,.016,.045)*overhead;
          lit+=vec3(.58,.73,.94)*(.51*rail+.83*strobe)*gap;
          lit+=paint*(.27*strip+.116*ribbon(grid.y+.18,.018)*gap);
          lit+=vec3(.31,.091,.024)*ribbon(grid.x-.53,.024)*smoothstep(-.13,.36,grid.y);
          float corners=smoothstep(.28,.85,abs(refl.x));
          float neon=ribbon(abs(grid.x)-.68,.031)*gap;
          float seal=smoothstep(.004,.019,min(.061-P.y,P.y+.087));
          lit+=glow*(.095*overhead+.297*neon)*seal;
          lit+=vec3(.049,.022,.103)*corners*(1.-overhead);
          lit*=.47+.53*seal;
        }
        lit=mix(lit,paint*(.89+.12*pulse)+vec3(.035),lamp);
        lit=mix(lit,vec3(.026,.035,.058),.33*smoothstep(7.,21.,length(V)));
        gl_FragColor=vec4(lit/(1.+.45*lit),1.);
        #include <colorspace_fragment>
      }`
  })
}
export function performer(){
  const group=new T.Group(),bones=[]
  function bone(){
    const b=new T.Bone()
    bones.push(b)
    group.add(b)
    return b
  }
  const torso=bone(),pelvis=bone(),helmet=bone(),zip=bone(),slider=bone()
  helmet.scale.setScalar(.88)
  const paint=new T.Color(),pulse={value:0}
  const b=skin?null:{p:[],n:[],c:[],bone:[],ids:[]}
  function part(joint,finish,g){
    const offset=b.p.length/3,idx=bones.indexOf(joint)
    const kind=finish===light?1:finish===glass?2:finish===armor?-1:0
    const rgb=new T.Color(kind>0?0xffffff:finish)
    if(!g.attributes.normal)g.computeVertexNormals()
    const {position:p,normal:n}=g.attributes
    for(let i=0;i<p.count;i++){
      b.p.push(p.getX(i),p.getY(i),p.getZ(i))
      b.n.push(n.getX(i),n.getY(i),n.getZ(i))
      b.c.push(rgb.r,rgb.g,rgb.b,kind)
      b.bone.push(idx)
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
  const limbs=[-1,1].map(sign=>({
    sign,thigh:bone(),shin:bone(),boot:bone(),arm:bone(),forearm:bone(),hand:bone()
  }))
  if(!skin){
  // Helmet with a recessed chin, brow, tinted wraparound shield and comms.
  shell(helmet,armor,[[-.215,.11,.141,-.044],[-.165,.191,.218,-.067],[-.1,.229,.247,-.043],
    [.053,.246,.243,-.02],[.117,.214,.204],[.188,.135,.141],[.213,.065,.071],[.217,.001,.001]],PI,20)
  shell(helmet,glass,[[-.087,.237,.261,-.044],[-.055,.249,.271,-.046],[-.031,.256,.273,-.045],
    [0,.258,.271,-.041],[.03,.256,.263,-.033],[.061,.249,.248,-.023]],1.76,32)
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
  for(const {sign,thigh,shin,boot,arm,forearm,hand} of limbs){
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
    round(arm,trim,0,.074,0,.126,.388,.131)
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
  }
  // Curved gasket, visor surround, chin grille and two air slots.
  shell(helmet,trim,[[-.095,.239,.265,-.044],[-.083,.242,.268,-.044]],1.82,22)
  shell(helmet,trim,[[.071,.247,.243,-.026],[.092,.238,.228,-.018]],1.76,22)
  shell(helmet,armor,[[.076,.253,.254,-.027],[.089,.25,.256,-.024],[.124,.219,.219,-.012]],1.51,26)
  shell(helmet,steel,[[.075,.253,.256,-.026],[.078,.252,.256,-.026]],1.48,26)
  shell(helmet,light,[[.094,.247,.254,-.024],[.099,.244,.25,-.022]],.68,18)
  for(let j=0;j<3;j++){
    const v=.129+j*.013
    shell(helmet,trim,[[v,.231-j*.017,.222-j*.008,-.011],[v+.007,.224-j*.017,.218-j*.008,-.011]],.269,10)
  }
  shell(helmet,trim,[[-.206,.134,.178,-.076],[-.176,.194,.238,-.079],[-.153,.205,.251,-.071]],1.24,22)
  shell(helmet,light,[[-.181,.191,.233,-.081],[-.176,.194,.238,-.081]],1.17,22)
  shell(helmet,armor,[[-.217,.101,.164,-.064],[-.188,.167,.221,-.078],[-.184,.188,.229,-.077]],1.31,24)
  shell(helmet,rubber,[[-.166,.2,.243,-.068],[-.116,.235,.247,-.063]],.57,10)
  for(let i=0;i<3;i++){
    const h=-.163+i*.016
    shell(helmet,i===1?steel:armor,[[h,.214,.245,-.068],[h+.007,.22,.249,-.069]],.472,10)
  }
  shell(torso,trim,[[.589,.228,.157],[.65,.181,.149],[.719,.143,.134]])
  shell(torso,steel,[[.652,.188,.152],[.666,.182,.149]],1.92)
  for(let j=0;j<3;j++)shell(torso,rubber,[[.67+j*.018,.17,.14],[.676+j*.018,.169,.139]],2.7)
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
    shell(arm,armor,[[-.288,.067,.086],[-.238,.105,.113],[-.122,.137,.146],[.109,.15,.153],[.241,.144,.147]],2.6,16)
    shell(arm,steel,[[-.237,.107,.115],[-.212,.116,.126]],1.57,16)
    shell(arm,trim,[[-.144,.135,.143],[-.087,.142,.151]],1.77,16)
    shell(arm,light,[[-.109,.14,.15],[-.073,.144,.153]],.57,12)
    shell(arm,trim,[[.046,.15,.156],[.088,.151,.157]],1.21,14)
    for(let j=0;j<4;j++)stripe(arm,steel,sign*(.011+.022*j),.071,-.152+.007*j,.012,.029,.012,sign*.27)
    // Segmented pauldron and visor latches catch the side lights.
    stripe(arm,trim,sign*.067,-.056,-.128,.085,.15,.041,-sign*.18)
    stripe(arm,steel,sign*.069,-.045,-.149,.05,.114,.012,-sign*.18)
    stripe(arm,rubber,sign*.069,-.038,-.156,.033,.077,.011,-sign*.18)
    stripe(helmet,rubber,sign*.181,-.122,-.235,.054,.049,.058,sign*.27)
    stripe(helmet,steel,sign*.18,-.124,-.267,.037,.014,.012,sign*.27)
    stripe(helmet,trim,sign*.094,.136,-.183,.048,.04,.055,sign*.29,.73)
    stripe(helmet,light,sign*.093,.134,-.212,.022,.008,.012,sign*.29,.73)
    stripe(torso,steel,sign*.203,.563,-.132,.042,.017,.044)
    shell(forearm,trim,[[.202,.105,.102],[.36,.111,.107],[.525,.101,.096],[.683,.081,.085]],1.84,10)
    shell(thigh,trim,[[.684,.121,.125],[.774,.114,.115],[.795,.109,.115]],PI,10)
    shell(shin,trim,[[.069,.113,.132],[.177,.11,.13],[.243,.108,.124]],1.372,10)
    for(const [joint,y,x] of [[arm,.125,.136],[forearm,.122,.101],[shin,.027,.11],[boot,.008,.086]]){
      for(const [m,r,offset] of [[rubber,.053,0],[steel,.043,.007],[trim,.034,.013],[light,.015,.021]])
        part(joint,m,new T.CylinderGeometry(r,r,.012,10).rotateZ(PI/2).scale(1,joint===boot?1:2.24,1).translate(-sign*(x+offset),y,0))
    }
  }
  skin=new T.BufferGeometry()
  skin.setAttribute('position',new T.Float32BufferAttribute(b.p,3))
  skin.setAttribute('normal',new T.Float32BufferAttribute(b.n,3))
  skin.setAttribute('pigment',new T.Float32BufferAttribute(b.c,4))
  skin.setAttribute('joint',new T.Uint8BufferAttribute(b.bone,1))
  skin.setIndex(b.ids)
  }
  const material=armorSurface(bones.map(o=>o.matrix),paint,pulse)
  const mesh=new T.Mesh(skin,material)
  // The vertex palette moves the rider beyond the mesh's bind-pose bounds.
  // Dynamic bounding spheres keep out-of-frame actors out of close-up draws.
  mesh.boundingSphere=new T.Sphere(new V(),1.57)
  group.add(mesh)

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
  let t=0
  const fade=(a,b)=>smoothstep(t,a,b)
  function pose(seconds,color,side,style=0){
    t=Math.max(0,seconds)
    paint.set(color)
    pulse.value=fade(1.71,2.11)
    const glance=Math.sin(PI*fade(.51,1.593))*style
    const check=Math.sin(PI*fade(1.49,2.16))
    const settle=Math.sin(PI*fade(3.095,3.46))
    const rev=fade(3.35,3.63),brace=fade(3.88,4.12)
    const recoil=Math.sin(PI*fade(3.647,3.841))
    const breath=Math.sin(t*4.19+style*2.36)
    // Decelerate into a split stance, rolling the heel at each footfall.
    const stride=t<1.7?t*3.1-Math.max(0,t-1.32)**2*(.27/.38**2):5
    const phase=PI*stride,walk=1-fade(1.29,1.712),inhale=breath
    const zipIn=fade(1.37,1.695),pull=fade(1.665,2.123),release=fade(2.118,2.455)
    const lean=fade(2.176,3.225),ride=fade(2.55,3.31),mount=fade(2.115,2.29)
    const arc=Math.sin(PI*fade(2.56,3.33))
    const line=lerp(1,.88,stride/5)
    root.set(side*(line-.05*Math.sin(phase)*walk),1.045-.039*Math.cos(phase*2)*walk,
      lerp(3.8,.39,stride/5))
    sample(ref,t,hips);ref.x*=side
    root.lerp(ref,mount)
    mesh.boundingSphere.center.copy(root)
    sample(angle,t,bendKeys)
    torso.position.copy(root)
    torso.position.y+=.006*inhale-.043*settle+.009*rev*Math.sin(t*39)
    torso.position.z+=.062*recoil-.044*brace
    torso.rotation.set(angle.x+.016*Math.cos(phase*2)*walk-.033*zipIn*(1-pull)-.045*brace+.072*recoil,
      side*(angle.y-.127*Math.cos(phase-.27)*walk+.086*glance+.116*zipIn*(1-pull)),
      side*(angle.z+.035*Math.sin(phase)*walk+.027*pull*(1-release)),'YXZ')
    pelvis.rotation.set(0,side*(.125*Math.cos(phase)*walk+.203*arc),side*.067*arc)
    local(helmet.position,0,.881,-.056)
    helmet.position.y+=.013*lean-.009*Math.cos(2*phase-.36)*walk
    helmet.rotation.set(-.008-.208*zipIn*(1-pull)-.168*arc+.059*ride-.082*settle+.067*recoil+.049*brace,
      side*(.07*Math.sin(phase*.52)*walk-.513*glance+.18*zipIn*(1-pull)+.49*Math.sin(PI*fade(1.97,3.21))+.257*check),
      side*(.018*Math.sin(phase)*walk-.083*arc),'YXZ')
    const glowY=.153+.447*pull
    local(zip.position,0,.148,-.181)
    zip.quaternion.copy(torso.quaternion)
    zip.rotateX(-.081)
    zip.scale.y=.001+.446*pull
    local(slider.position,0,glowY,-.189-glowY*.078)
    slider.quaternion.copy(torso.quaternion)
    for(let i=0;i<2;i++){
      const {sign,thigh,shin,boot,arm,forearm,hand}=limbs[i]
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
  // The same pressure suit is used on foot. The grips are transformed
  // from the equipped weapon mount so the hands follow aim and recoil.
  function groundPose(color,phase,speed,breath,pitch,mount,support,side,hero=false,suit=false,salute=0,slide=0,sprint=0,jump=0){
    paint.set(color)
    material.uniforms.solar.value=suit
    pulse.value=.6+.4*Math.sin(3*breath)
    const wave=Math.sin(phase),bounce=Math.cos(phase*2)*speed
    root.set(.035*wave*speed+.042*slide,.994-.035*bounce+.008*Math.sin(breath*2.1)-.784*slide,.05-.17*slide)
    mesh.boundingSphere.center.copy(root)
    pelvis.rotation.set(.5*slide,.2+.145*wave*speed,.065*slide)
    torso.position.copy(root)
    torso.rotation.set(-.12+.33*pitch*(1-slide)-.12*speed-.17*sprint+.72*slide,
      .22+.05*wave*speed-.32*slide,.03+.126*slide,'YXZ')
    local(helmet.position,0,.847,-.068)
    helmet.rotation.set(pitch-.09+.145*salute,hero?-.21+.12*Math.sin(breath*.64):.04*wave*speed,-.023,'YXZ')
    local(zip.position,0,.148,-.181)
    zip.quaternion.copy(torso.quaternion)
    zip.rotateX(-.081)
    zip.scale.y=.45
    local(slider.position,0,.581,-.227)
    slider.quaternion.copy(torso.quaternion)
    for(const {sign,thigh,shin,boot,arm,forearm,hand} of limbs){
      const f=wave*sign,lift=Math.max(0,Math.cos(phase)*sign)*speed
      target.set(sign*.19,.106+(.26+.118*sprint)*lift,.014+sign*.16*(1-speed)-(.395+.094*sprint)*f*speed)
      target.x+=f*speed*side*.29
      // Pull the trailing leg under the hips in flight. Slide on the
      // outside thigh, one heel forward and the other boot tucked in.
      if(jump)target.lerp(ref.set(sign*.17,sign>0?.29:.47,sign>0?-.21:.53),jump)
      if(slide)target.lerp(ref.set(sign*.215,.187,sign>0?-1.083:-.633),slide)
      boot.position.copy(target)
      boot.rotation.set(-.4*lift-.48*jump+1.11*slide,-sign*.12,0)
      joint.set(sign*.151,0,0).applyQuaternion(pelvis.quaternion).add(root)
      limb(thigh,shin,joint,target,.52,pole.set(sign*(.21+.21*slide),slide,-1))
      target.set(sign>0?0:-.019,sign>0?-.086:-.062,sign>0?0:-support)
      target.applyQuaternion(mount.quaternion).add(mount.position)
      const raise=sign<0?salute:0
      if(raise){
        ref.set(-.209,.062,-.179).applyQuaternion(helmet.quaternion).add(helmet.position)
        target.lerp(ref,raise)
        target.x-=.137*Math.sin(raise*PI)
      }
      hand.position.copy(target)
      hand.quaternion.copy(mount.quaternion)
      hand.rotateZ(sign>0?.11:1.03)
      if(raise)hand.rotateX(raise*.82)
      local(joint,sign*.263,.589,0)
      limb(arm,forearm,joint,target,.382,pole.set(sign*(.5+.52*raise),-.96+.78*raise,.25-.35*raise))
    }
  }
  return {group,pose,groundPose,root,helmet,slider,boots:limbs.map(p=>p.boot)}
}
