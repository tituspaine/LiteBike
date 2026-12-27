import {obstaclesFor} from './prematch.js'

// Orthographic broadcast camera. Everything is drawn from the recorded heat,
// including the endpoints and creation times of walls that existed off camera.
const palette=['#c2ff36','#27f1ff','#578aff','#b879ff','#ff419c','#ff833b']
const states=new WeakMap()
const clamp=x=>Math.min(1,Math.max(0,x))
const mix=(a,b,t)=>a+(b-a)*t
const tau=Math.PI*2, yaw=-.44, pitch=.52, rise=Math.sqrt(1-pitch*pitch)
const headings=Array.from({length:4},(_,i)=>[Math.cos(yaw+i*tau/4),Math.sin(yaw+i*tau/4)])
const forward=dir=>headings[(dir+4)%4]||[Math.cos(yaw+dir*tau/4),Math.sin(yaw+dir*tau/4)]

function surface(width,height=width){
  const el=document.createElement('canvas')
  el.width=width;el.height=height
  return el.getContext('2d')
}

// One tile of the steel plaza, mapped onto the ground plane.
function deck(ctx){
  const c=surface(480),g=c.createLinearGradient(0,0,480,480)
  g.addColorStop(0,'#272545');g.addColorStop(1,'#17162e')
  c.fillStyle=g;c.fillRect(0,0,480,480)
  for(let y=0;y<480;y+=120)for(let x=0;x<480;x+=120){
    c.fillStyle='#60618c55';c.fillRect(x,y,120,2);c.fillRect(x,y,2,120)
    c.fillStyle='#08091b';c.fillRect(x,y,120,1);c.fillRect(x,y,1,120)
    for(const i of [6,112])for(const j of [6,112])c.fillRect(x+i,y+j,2,2)
  }
  c.fillStyle='#7277cb';c.fillRect(0,0,480,2);c.fillRect(0,0,2,480)
  c.fillStyle='#aab4ff';c.fillRect(0,0,25,3);c.fillRect(0,0,3,25)
  for(let j=0;j<6;j++)c.fillRect(12+j*7,10,4,10)
  c.fillStyle='#a4bcff48';c.fillRect(120,116,38,2);c.fillRect(358,210,2,30)
  return ctx.createPattern(c.canvas,'repeat')
}

// Cache each paint/heading as a small 3D cutout. The projected wheel ellipses,
// fairings and headlamp use the same basis as the moving contact patch.
function bike(color,dir){
  const c=surface(240,180),[dx,dz]=forward(dir)
  const side=dz>0?-1:1
  const at=(f,h,w=0)=>[dx*f-dz*w*side,pitch*(dz*f+dx*w*side)-h*rise]
  c.translate(120,122);c.scale(36,36)
  function plate(col,...points){
    c.fillStyle=col;c.beginPath()
    for(const p of points)c.lineTo(...at(...p))
    c.closePath();c.fill()
  }
  const dark='#070817', steel='#676783', silver='#bbbcd9'
  function wheel(f){
    c.save()
    c.transform(dx,dz*pitch,0,-rise,...at(f,.63))
    for(const [r,width,col] of [[.63,0,dark],[.54,.07,color],[.34,.12,steel],[.255,.052,color],[.12,0,silver]]){
      c.beginPath();c.arc(0,0,r,0,tau)
      if(width){c.strokeStyle=col;c.lineWidth=width;c.stroke()}
      else{c.fillStyle=col;c.fill()}
    }
    c.restore()
  }
  function tyre(f){
    for(let i=-1;i<=1;i+=2){
      plate(dark,[f-.63,.64,i*.28],[f-.51,1,i*.28],[f+.51,1,i*.28],[f+.63,.64,i*.28],[f+.61,.5,-i*.28])
    }
    for(let j=0;j<8;j++){
      const p=(k,w)=>[f+.63*Math.cos(k*Math.PI/8),.63+.63*Math.sin(k*Math.PI/8),w]
      plate(j===4?'#45435a':'#17182e',p(j,-.29),p(j,.29),p(j+1,.29),p(j+1,-.29))
      plate(color,p(j+1,-.032),p(j,-.032),p(j,.032),p(j+1,.032))
    }
    const [x,y]=at(0,0,.29)
    c.save();c.translate(x,y);wheel(f);c.restore()
  }
  function body(){
    plate(dark,[-1.55,1.31,-.38],[1.4,1.42,-.38],[1.68,1.32,.45],[.64,.27,.38],[-.68,.22,.36],[-1.8,1.34,.36])
    plate(steel,[-1.89,1.5,-.43],[-.53,1.31,-.34],[.5,1.33,-.46],[1.54,1.44,-.32],[1.54,1.44,.32],[.35,1.27,.42],[-1.5,1.35,.43])
    plate(silver,[-1.87,1.5,-.43],[-.28,1.31,.1],[-1.62,1.42,.38])
    plate(dark,[-1.8,1.49,.42],[-.29,1.12,.46],[.45,1.34,.46],[1.6,1.42,.38],[.52,.32,.52],[-.41,.22,.5])
    plate(color,[-1.92,1.5,.43],[-.6,1.1,.49],[-1.38,1.1,.49])
    plate(color,[1.68,1.46,.43],[.67,1.16,.51],[.11,.38,.51],[.69,.54,.48])
    plate(color,[-.7,.47,.52],[.35,.42,.52],[.71,.29,.52],[-.54,.26,.52])
    plate(silver,[1.86,1.38,-.22],[1.48,1.43,.34],[.91,1.61,.29],[.8,1.59,-.26])
    plate('#eaffff',[1.9,1.38,-.22],[1.49,1.43,.39],[1.68,1.25,.24])
    plate('#ff4865',[-1.89,1.47,-.36],[-1.93,1.52,.43],[-1.83,1.37,.28])
    plate(dark,[-.9,1.34,-.29],[-.21,1.87,-.33],[.47,1.88,-.32],[.48,1.66,.33],[-.43,1.02,.4],[-.88,1.3,.33])
    plate(steel,[-.88,1.32,.34],[-.19,1.88,.25],[.34,1.87,.26],[-.25,1.72,.39])
    plate(color,[-.66,1.55,.12],[-.58,1.61,-.12],[.39,1.88,-.08],[.35,1.89,.05])
    plate(steel,[-.11,1.65,.42],[.06,1.72,.44],[.51,1.3,.49],[.89,1.38,.48],[.38,1.16,.52])
    plate(steel,[-.62,1.2,.45],[.24,1.18,.5],[-.32,.52,.5],[-.53,.5,.49],[.02,.99,.51])
    const [x,y]=at(.52,1.94)
    const shell=c.createRadialGradient(x-.08,y-.21,0,x,y,.39)
    shell.addColorStop(0,silver);shell.addColorStop(.5,'#292b43');shell.addColorStop(1,dark)
    c.fillStyle=shell;c.beginPath();c.arc(x,y,.37,0,tau);c.fill()
    c.strokeStyle=color;c.lineWidth=.085;c.beginPath();c.moveTo(x-.3,y-.04);c.lineTo(x+.35,y+.12*dz);c.stroke()
  }
  const near=dz>0?1.38:-1.38
  tyre(-near);body();tyre(near)
  return c.canvas
}

function setup(canvas,clip){
  const c=canvas.getContext('2d',{alpha:false})
  const roster=new Map(clip.roster.map(([id,,color])=>[id,palette[color]]))
  const end=clip.frames.at(-1).riders.find(r=>r[0]===clip.victim)
  const bearing=end?.[3]??1
  const sprites=new Map()
  const frames=clip.frames.map(frame=>({t:frame.t,riders:new Map(frame.riders.map(p=>[p[0],p]))}))
  // A respawn can put part of the tape before the victim joined the action.
  let first=frames.length-1
  while(first>0&&frames[first-1].riders.has(clip.victim))first--
  const paths=new Map()
  for(const segment of clip.trails){
    const [id,,,,,,,end]=segment
    if(end<0)continue
    if(!paths.has(id))paths.set(id,[])
    paths.get(id).push(segment)
  }
  function rider(id,t){
    let n=1
    while(n<frames.length-1&&frames[n].t<t)n++
    const a=frames[n-1],b=frames[n]||a
    const p=a.riders.get(id),q=b.riders.get(id)
    if(!p||!q)return t>=b.t?q:p
    // Turn and boost timestamps resolve corners even between sampled frames.
    for(const [, ,x,z,X,Z,start,stop] of paths.get(id)||[]){
      if(t<start||t>=stop)continue
      const s=(t-start)/(stop-start)
      return [id,mix(x,X,s),mix(z,Z,s),(Math.atan2(X-x,z-Z)*4/tau+4)%4]
    }
    if(t>=b.t)return q
    const dx=q[1]-p[1],dz=q[2]-p[2]
    if(!Number.isInteger(p[3])||!Number.isInteger(q[3])){
      const s=clamp((t-a.t)/(b.t-a.t))
      const yaw=((q[3]-p[3]+6)%4)-2
      return [id,p[1]+dx*s,p[2]+dz*s,(p[3]+s*yaw+4)%4]
    }
    const dist=Math.abs(dx)+Math.abs(dz)
    if(!dist)return q
    const d=dist*clamp((t-a.t)/(b.t-a.t))
    // Shielded bikes lay no wall. Follow the two lattice legs in turn order.
    const lastX=q[3]%2,first=Math.abs(lastX?dz:dx)
    const x=lastX?Math.max(0,d-first):Math.min(d,first)
    return [id,p[1]+x*Math.sign(dx),p[2]+(d-x)*Math.sign(dz),d<first?p[3]:q[3]]
  }
  return {clip,c,roster,sprites,rider,bearing,pattern:deck(c),start:frames[first].t}
}

function flare(c,x,y,r,col,alpha){
  const g=c.createRadialGradient(x,y,0,x,y,r)
  g.addColorStop(0,col);g.addColorStop(.28,col+'77');g.addColorStop(1,col+'00')
  c.fillStyle=g;c.globalAlpha=alpha;c.fillRect(x-r,y-r,2*r,2*r)
}

// Both the replay and the 2D driving view use the authoritative hit rays.
// x/y coordinates and the metre scale k are in the caller's current plane.
export function tracer(c,weapon,col,x,y,X,Y,k,age,hit){
  if(age<0||age>=.32)return
  const alpha=1-age/.32
  const width=(weapon===2?.13:weapon===1?.19:.29)*k
  c.save();c.globalCompositeOperation='lighter'
  c.beginPath();c.moveTo(x,y);c.lineTo(X,Y)
  c.strokeStyle=col;c.globalAlpha=alpha*.15;c.lineWidth=width*6;c.stroke()
  c.globalAlpha=alpha*.9;c.lineWidth=width*2;c.stroke()
  c.strokeStyle='#fdf6ff';c.lineWidth=width*.58
  c.globalAlpha=alpha;c.stroke()
  flare(c,x,y,k*2.7,col,alpha*.95)
  flare(c,X,Y,k*(hit?3.4:1.6),hit?'#ffda85':col,alpha*.86)
  c.restore()
}

// Draw the two camera-facing sides of a raised rectangular obstacle. A
// deployed barricade is lower, segmented and glows in the owner's color.
function cover(c,x,y,w,d,ax,ay,bx,by,k,col,block=false){
  const height=k*(block?1.95:3.1)
  const a=w*ax,b=w*ay,u=d*bx,v=d*by
  if(Math.abs(x-c.canvas.width/2)>c.canvas.width/2+Math.abs(a)+Math.abs(u)+k ||
     y+Math.abs(b)+Math.abs(v)<0||y-Math.abs(b)-Math.abs(v)>c.canvas.height+height)return
  c.save();c.translate(x,y)
  function face(dx,dy,px,py,shade){
    c.beginPath();c.moveTo(px-dx/2,py-dy/2)
    c.lineTo(px+dx/2,py+dy/2);c.lineTo(px+dx/2,py+dy/2-height)
    c.lineTo(px-dx/2,py-dy/2-height);c.closePath()
    c.fillStyle=shade;c.fill()
    c.strokeStyle=col;c.lineWidth=k*.1;c.stroke()
    c.beginPath();c.moveTo(px-dx/2,py-dy/2-height*.7)
    c.lineTo(px+dx/2,py+dy/2-height*.7)
    c.lineWidth=k*(block?.46:.28);c.setLineDash([k*.61,k*.29]);c.stroke();c.setLineDash([])
  }
  face(a,b,u*Math.sign(v)/2,Math.abs(v)/2,block?col+'9a':'#353352')
  face(u,v,a*Math.sign(b)/2,Math.abs(b)/2,block?col+'bf':'#121324')
  c.transform(ax,ay,bx,by,0,-height)
  c.fillStyle=block?col:'#393a5b';c.fillRect(-w/2,-d/2,w,d)
  c.strokeStyle=block?'#f6f6ff':col;c.lineWidth=.16
  c.strokeRect(-w/2,-d/2,w,d)
  if(!block){
    c.lineWidth=.08;c.strokeStyle='#898ab5'
    c.strokeRect(1-w/2,1-d/2,w-2,d-2)
    c.fillStyle='#191732'
    for(let i=-3;i<=3;i++)c.fillRect(-2.1,i*.52,4.2,.28)
  }
  c.restore()
}

function impact(c,x,y,k,u,col,other){
  c.save();c.translate(x,y-k);c.scale(k,k)
  c.globalCompositeOperation='lighter'
  const fade=clamp(1.25-u*1.3)
  flare(c,0,0,8,col,.76*fade)
  flare(c,0,0,3.7,'#fff8d9',.93*fade)
  c.save();c.scale(1,pitch)
  c.strokeStyle=other;c.globalAlpha=clamp(1-u*1.8);c.lineWidth=.11
  c.beginPath();c.arc(0,1,1+u*12,0,tau);c.stroke();c.restore()
  for(let i=1;i<=61;i++){
    const a=i*2.4,r=(3+i%11)*Math.sqrt(u+.025)
    const dx=Math.cos(a)*r,dy=Math.sin(a)*r*.66+u*u*6-u*(i%6)
    const q=.81+u*.13
    c.strokeStyle=i%3===0?'#fff5cf':i%2?other:col
    c.globalAlpha=fade*(.49+.1*(i%6))
    c.lineWidth=.06+(i%4)*.04
    c.beginPath();c.moveTo(dx*q,dy*q);c.lineTo(dx,dy);c.stroke()
  }
  const ray=c.createLinearGradient(-19,0,19,0)
  ray.addColorStop(0,col+'00');ray.addColorStop(.5,'#ffffff');ray.addColorStop(1,col+'00')
  c.fillStyle=ray;c.globalAlpha=clamp(1-u*1.7)
  c.fillRect(-19,-.055,38,.11);c.fillRect(-13,-.4,26,.06)
  c.restore()
}

export function drawHighlight(canvas,clip,seconds){
  if(!clip?.frames?.length)return
  let state=states.get(canvas)
  if(state?.clip!==clip){state=setup(canvas,clip);states.set(canvas,state)}
  const {c,rider,roster,bearing,pattern,sprites,start}=state
  const w=canvas.clientWidth,h=canvas.clientHeight
  if(!w||!h)return
  const dpr=Math.min(2,window.devicePixelRatio||1)
  if(canvas.width!==Math.round(w*dpr))canvas.width=Math.round(w*dpr)
  if(canvas.height!==Math.round(h*dpr))canvas.height=Math.round(h*dpr)
  c.setTransform(dpr,0,0,dpr,0,0)
  const run=Math.max(.45,(clip.duration-start)*1.68),clock=seconds%(run+1.1),after=clock-run
  const a=clamp(clock/run),t=mix(start,clip.duration,1.64*a-.64*a*a)
  const p=rider(clip.victim,t)||[0,clip.x,clip.z,bearing]
  const before=rider(clip.victim,Math.max(t-.073,start))||p
  const next=rider(clip.victim,Math.min(clip.duration,t+.073))||p
  const cx=.18*(before[1]+next[1])+.64*p[1],cz=.18*(before[2]+next[2])+.64*p[2]
  const zoom=1+.49*a*a+.075*Math.exp(-Math.abs(after)*6)
  const k=Math.min(h/13.5,w/21)*zoom
  const [cos,sin]=forward(1-bearing)
  const ax=k*cos,bx=-k*sin,ay=k*pitch*sin,by=k*pitch*cos
  const shake=after<0?0:k*.19*Math.exp(-7*after)
  const ox=w*(.42+.126*a)-ax*cx-bx*cz+shake*Math.sin(61*after)
  const oy=h*.598-ay*cx-by*cz+shake*Math.cos(78*after)
  const X=(x,z)=>ox+ax*x+bx*z,Y=(x,z)=>oy+ay*x+by*z

  c.save()
  c.transform(ax/32,ay/32,bx/32,by/32,ox,oy)
  c.fillStyle=pattern
  const r=(w+2*h)*32/k
  c.fillRect(cx*32-r,cz*32-r,2*r,2*r)
  c.restore()
  const shine=c.createLinearGradient(0,0,0,h)
  shine.addColorStop(0,'#9061ed50');shine.addColorStop(.52,'#4e3e8a19');shine.addColorStop(1,'#02041170')
  c.fillStyle=shine;c.fillRect(0,0,w,h)
  const accent=['#ff9566','#88cfff','#ff7256'][clip.map]
  for(const [x,z,width,depth] of obstaclesFor(clip.map,clip.size)){
    cover(c,X(x,z),Y(x,z),width,depth,ax,ay,bx,by,k,accent)
  }
  const wall=k*1.51
  c.lineCap='round'
  for(const [id,color,x,z,x2,z2,start,end] of clip.trails){
    if(t<=start)continue
    const s=end>start?clamp((t-start)/(end-start)):1
    const x0=X(x,z),y0=Y(x,z),x1=mix(x0,X(x2,z2),s),y1=mix(y0,Y(x2,z2),s)
    if(Math.max(x0,x1)<-k||Math.min(x0,x1)>w+k||Math.max(y0,y1)<-2*k||Math.min(y0,y1)>h+2*k)continue
    const col=palette[color],bright=id===clip.id||id===clip.victim
    const stroke=(offset,weight,paint,alpha)=>{
      c.strokeStyle=paint;c.globalAlpha=alpha;c.lineWidth=weight
      c.beginPath();c.moveTo(x0,y0-offset);c.lineTo(x1,y1-offset);c.stroke()
    }
    c.fillStyle=col;c.globalAlpha=bright?.45:.28
    c.beginPath();c.moveTo(x0,y0);c.lineTo(x0,y0-wall);c.lineTo(x1,y1-wall);c.lineTo(x1,y1);c.fill()
    stroke(-.18*wall,wall*1.5,col,.085)
    stroke(-.27*wall,wall*.58,col,.11)
    stroke(0,k*.17,col,.89)
    stroke(.28*wall,.8,col,.72)
    stroke(.82*wall,wall*.83,col,.15)
    stroke(wall,k*.24,col,.98)
    stroke(wall,Math.max(.75,k*.083),'#ffffff',bright?.91:.64)
  }
  c.globalAlpha=1
  for(const b of clip.blocks||[]){
    if(t<b.t||t>=b.end)continue
    const x=(b.x+b.x2)/2,z=(b.z+b.z2)/2
    const len=Math.hypot(b.x2-b.x,b.z2-b.z)||1
    const u=(b.x2-b.x)/len,v=(b.z2-b.z)/len
    cover(c,X(x,z),Y(x,z),len+1,1,
      ax*u+bx*v,ay*u+by*v,bx*u-ax*v,by*u-ay*v,k,palette[b.color],true)
  }
  const visible=[]
  for(const [id,col] of roster){
    if(id===clip.victim&&after>=0)continue
    const pos=id===clip.victim?p:rider(id,t)
    if(!pos)continue
    const x=X(pos[1],pos[2]),y=Y(pos[1],pos[2])
    if(x< -k*4||x>w+k*4||y< -k*4||y>h+k*4)continue
    visible.push({x,y,col,dir:Math.round(((pos[3]-bearing+4)%4)*10)%40/10})
  }
  visible.sort((a,b)=>a.y-b.y)
  for(const {x,y,col,dir} of visible){
    const key=col+dir
    if(!sprites.has(key))sprites.set(key,bike(col,dir))
    const image=sprites.get(key),[dx,dz]=forward(dir)
    c.save();c.translate(x,y);c.scale(k,k)
    c.save();c.scale(1,-.54);c.globalAlpha=.19
    c.drawImage(image,-120/36,-122/36,240/36,5);c.restore()
    c.fillStyle='#060716bf'
    c.beginPath();c.ellipse(0,0,2*Math.hypot(dx,dz*pitch),.56,Math.atan2(dz*pitch,dx),0,tau);c.fill()
    c.globalCompositeOperation='lighter'
    flare(c,-dx*1.68,-dz*pitch*1.68-.7,2.34,col,.57)
    c.globalAlpha=1;c.globalCompositeOperation='source-over'
    c.drawImage(image,-120/36,-122/36,240/36,5)
    c.globalCompositeOperation='lighter'
    flare(c,dx*1.79,dz*pitch*1.79-1.11,1.18,'#caf4ff',.6)
    c.restore()
  }
  for(const shot of clip.shots||[]){
    const age=t-shot.t+Math.max(0,after)
    if(age<0||age>=.32)continue
    for(const [x,z,x2,z2,hit] of shot.rays)
      tracer(c,shot.weapon,palette[shot.color],X(x,z),Y(x,z)-k,X(x2,z2),Y(x2,z2)-k,k,age,hit)
  }
  if(after>=0)impact(c,X(clip.x,clip.z),Y(clip.x,clip.z),k,after,roster.get(clip.victim),roster.get(clip.id))
  const shade=c.createLinearGradient(0,0,w,0)
  shade.addColorStop(0,'#05051480');shade.addColorStop(.22,'#05051400');shade.addColorStop(.8,'#05051400');shade.addColorStop(1,'#05051480')
  c.fillStyle=shade;c.fillRect(0,0,w,h)
  c.fillStyle='#080a18';c.globalAlpha=.54*(1-clamp(Math.min(clock,1.1-after)*7));c.fillRect(0,0,w,h)
  c.globalAlpha=1
}
