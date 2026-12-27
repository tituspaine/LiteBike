import * as T from 'three'

// These shaders output display colors directly, matching the ground and trail
// shaders. Objective graphics never write depth or participate in collisions.
const colors = ['#e3dcff','#23e3ff','#ff577b'].map(hex => new T.Color(hex).convertLinearToSRGB())
const flatVertex = `
  varying vec2 p;
  void main(){
    p=position.xy;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`
const zoneFragment = `
  uniform float clock,progress,contested;
  uniform vec3 tint,challenger;
  varying vec2 p;
  void main(){
    float r=length(p)*1.13;
    float aa=max(.002,fwidth(r));
    // In chase view the interior can span most of the screen. Only the
    // perimeter needs the polar ticks, contested stripes and progress arc.
    float scan=fract(clock*.33);
    float ripple=exp(-26.*abs(r-scan))*(1.-scan);
    float pulse=.5+.5*sin(clock*3.);
    vec3 fill=tint*(.044+.04*pulse+ripple*.19);
    if(r<.80){
      gl_FragColor=vec4(fill,1.);
      return;
    }
    float a=fract(atan(p.x,p.y)/6.2831853+1.);
    float d=abs(r-1.);
    float lit=1.-smoothstep(.007,.007+aa,d);
    float edge=exp(-d*32.);
    float tick=1.-smoothstep(.02,.095,abs(fract(a*48.+.5)-.5));
    float slots=step(.91,r)*step(r,.974)*tick;
    float arc=1.-smoothstep(.011,.011+aa,abs(r-.876));
    float side=step(.06,fract(a*12.-clock*.045));
    float arcFill=1.-step(progress,a);
    vec3 hot=mix(tint,challenger,arcFill);
    hot=mix(hot,vec3(1.,.68,.21),contested*step(.5,fract(a*24.+clock*.24)));
    vec3 c=fill*(1.-smoothstep(.99,1.,r))
          +tint*(edge*.43+slots*.48+arc*side*.24)
          +hot*(lit*.74+arc*arcFill*.91)
          +vec3(.39)*lit;
    gl_FragColor=vec4(c,1.);
  }`
const lineFragment = `
  varying vec2 p;
  uniform float clock,halfExtent;
  uniform vec3 dawn,dusk;
  void main(){
    float x=abs(p.x);
    vec3 team=mix(dawn,dusk,step(0.,p.x));
    float marks=step(.78,fract(p.y*halfExtent*.22-x*.56+clock*.38));
    float energy=exp(-x*6.)*.44+exp(-x*46.)*.8+marks*.21*(1.-smoothstep(.28,.82,x));
    gl_FragColor=vec4(team*energy+vec3(.4)*exp(-x*64.),1.);
  }`

// One mesh per marker. The lower quad stays vertical, while the upper quad
// faces the lens even in the overhead driving view.
const beaconVertex=`
  varying vec2 v;
  varying float icon,visibility;
  uniform float clock,flag,carried;
  void main(){
    vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
    float dist=length(center.xyz);
    visibility=smoothstep(5.,8.,dist);
    float width=clamp(.88+dist*.044,1.12,23.);
    float altitude=mix(4.7,3.2,carried)+.076*sin(clock*2.)+width*.32;
    v=position.xy;
    icon=position.z;
    if(icon>.5){
      center+=viewMatrix[1]*altitude;
      center.xy+=v*width*mix(.76,.62,carried);
      center.y+=flag*.043*width*sin(v.x*5.-clock*4.)*(1.+v.x);
    }else{
      center+=viewMatrix[1]*((v.y+1.)*.5*altitude);
      center.x+=v.x*width*.74;
    }
    gl_Position=projectionMatrix*center;
  }`
const beaconFragment=`
  varying vec2 v;
  varying float icon,visibility;
  uniform vec3 tint;
  uniform float clock;
  uniform sampler2D label;
  void main(){
    if(icon>.5){
      vec4 px=texture2D(label,v*.5+.5);
      gl_FragColor=vec4(mix(tint*px.r,vec3(1.),px.b-px.g),px.a*visibility);
    }else{
      float x=abs(v.x);
      float scan=pow(max(0.,sin(8.*v.y-clock*5.)),8.);
      float intensity=exp(-x*5.)*(.42+.27*scan)+exp(-x*62.)*.68;
      gl_FragColor=vec4(tint+vec3(.45*exp(-x*42.)),intensity*.82*visibility);
    }
  }`

function insignia(label,flag) {
  const c=document.createElement('canvas')
  c.width=c.height=128
  const g=c.getContext('2d')
  g.translate(64,64)
  g.lineJoin='round'
  g.beginPath()
  if(flag) {
    g.moveTo(-42,51);g.lineTo(-42,-48);g.lineTo(52,-48);g.lineTo(33,-16)
    g.lineTo(52,14);g.lineTo(-35,14);g.lineTo(-35,51)
  } else {
    g.moveTo(0,-59);g.lineTo(59,0);g.lineTo(0,59);g.lineTo(-59,0)
  }
  g.closePath()
  g.strokeStyle='#000';g.lineWidth=9;g.stroke()
  g.strokeStyle='#f00';g.lineWidth=5;g.stroke()
  g.fillStyle=flag?'#f00':'#150000';g.fill()
  if(flag){
    g.fillStyle='#120000'
    g.fillRect(-12,-27,13,13);g.fillRect(1,-14,13,13)
  } else {
    g.font='900 49px sans-serif';g.fillStyle='#00f'
    g.textAlign='center';g.textBaseline='middle'
    g.fillText(label,0,2,68)
  }
  return new T.CanvasTexture(c)
}

export function objectives(scene) {
  const clock={value:0}, stencil=new T.PlaneGeometry(2,2)
  const sign=new T.BufferGeometry()
  sign.setAttribute('position',new T.Float32BufferAttribute([
    -1,-1,0, 1,-1,0, -1,1,0, 1,1,0, -1,-1,1, 1,-1,1, -1,1,1, 1,1,1
  ],3))
  sign.setIndex([0,1,2,2,1,3,4,5,6,6,5,7])
  // The vertex shader expands each beacon in camera space. Account for that
  // expansion so Three can safely reject off-screen posts before submission.
  sign.boundingSphere=new T.Sphere(new T.Vector3(0,6,0),33)
  const bank=[]
  const labels=new Map()
  let active=false
  function mesh(geo,vertexShader,fragmentShader,uniforms,layer){
    const m=new T.ShaderMaterial({
      vertexShader,fragmentShader,uniforms:{clock,...uniforms},depthWrite:false,
      transparent:true,blending:geo===sign?T.NormalBlending:T.AdditiveBlending
    })
    const obj=new T.Mesh(geo,m)
    obj.visible=false
    obj.renderOrder=layer
    if(geo===stencil)obj.rotation.x=-Math.PI/2
    scene.add(obj)
    return obj
  }
  const line=mesh(stencil,flatVertex,lineFragment,{
    halfExtent:{value:0},dawn:{value:colors[1]},dusk:{value:colors[2]}
  },-2)
  function slot(i){
    if(bank[i])return bank[i]
    const tint={value:colors[0]}
    const ring=mesh(stencil,flatVertex,zoneFragment,{tint,challenger:{value:colors[0]},progress:{value:0},contested:{value:0}},-1)
    const marker=mesh(sign,beaconVertex,beaconFragment,{tint,label:{value:null},flag:{value:0},carried:{value:0}},1)
    return bank[i]={ring,marker,tint}
  }
  return function show(f,t){
    const state=f?.objective
    if(!state&&!active)return
    active=!!state
    clock.value=t
    for(const item of bank)item.marker.visible=item.ring.visible=false
    line.visible=!!state && f.mode==='frontline' && Number.isFinite(state.front)
    if(!state)return
    if(line.visible){
      line.position.set(state.front,.05,0)
      line.scale.set(7,f.size,1)
      line.material.uniforms.halfExtent.value=f.size
    }
    let n=0
    function place(obj,flag){
      const item=slot(n++)
      const {ring,marker,tint}=item
      const player=flag && obj.carrier ? f.players.find(p=>p.id===obj.carrier) : null
      const x=player?.x??obj.x,z=player?.z??obj.z
      if(!Number.isFinite(x)||!Number.isFinite(z))return
      tint.value=colors[obj.team]||colors[0]
      if(!flag){
        const u=ring.material.uniforms
        u.contested.value=obj.contested?1:0
        u.progress.value=Math.min(1,Math.max(0,obj.progress||0))
        u.challenger.value=colors[obj.attacker]||tint.value
        ring.position.set(x,.056,z)
        ring.scale.setScalar((obj.radius||1)*1.13)
        ring.scale.z=1
        ring.visible=true
        // A flag docked at its base occupies the same beacon.
        if(state.flags?.some(q=>!q.carrier && q.x===x && q.z===z))return
      }
      const label=flag?'flag':obj.label||String.fromCharCode(64+n)
      const u=marker.material.uniforms
      if(item.label!==label){
        if(!labels.has(label))labels.set(label,insignia(String(label),flag))
        u.label.value=labels.get(label)
        item.label=label
      }
      u.flag.value=+flag
      u.carried.value=player?1:0
      marker.position.set(x,0,z)
      marker.visible=true
    }
    for(const zone of state.zones||[])place(zone,false)
    for(const flag of state.flags||[])place(flag,true)
  }
}
