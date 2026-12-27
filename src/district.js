import * as T from 'three'
import {obstaclesFor} from './prematch.js'

// All dimensions are in arena metres. The foundation of every building comes
// from the same rectangles the authority tests against a wheel. Larger forms
// are confined to the skyline, or suspended well above the chase camera.
const themes=[
  {name:'NOVA',light:0xad9cff,bright:0xff75be,pale:0x8ae6ff,steel:0x474568,mist:0x615580},
  {name:'RIFT',light:0x72eeff,bright:0x53ffcf,pale:0xcdedff,steel:0x607fa1,mist:0x517eab},
  {name:'CORE',light:0xff8d35,bright:0xff472b,pale:0xffd89e,steel:0x744441,mist:0x92524c}
]
const css=n=>'#'+n.toString(16).padStart(6,'0')
const tau=Math.PI*2
function random(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}
function canvas(width,height){
  const el=document.createElement('canvas')
  el.width=width;el.height=height
  return el.getContext('2d')
}
function texture(c){
  const tex=new T.CanvasTexture(c.canvas)
  tex.flipY=false
  return tex
}

// One small texture atlas shared by glass, base plates, railings and signs.
// Use display colors throughout to match the custom sky and deck shaders.
function atlas(s){
  const c=canvas(1024,512),rnd=random(835)
  const rect=(x,y,w,h,fill)=>{c.fillStyle=fill;c.fillRect(x,y,w,h)}
  const light=css(s.light),white=css(s.pale),hot=css(s.bright)
  rect(0,0,256,256,'#fff')
  for(let i=1;i<=7;i++){
    c.setTransform(1,0,0,1,i%4*256,i>=4?256:0)
    const g=c.createLinearGradient(0,0,0,256)
    g.addColorStop(0,css(s.steel));g.addColorStop(1,'#090d21')
    rect(0,0,256,256,g)
    if(i===1){
      for(let y=0;y<256;y+=16){
        rect(0,y+13,256,3,'#07091a')
        for(let x=0;x<256;x+=16){
          rect(x,y,2,13,'#10152c')
          rect(x+3,y+2,12,9,rnd()<.19?(rnd()<.18?'#ffc484':white)+(rnd()<.42?'c1':'70'):'#03051867')
        }
        if(rnd()<.19)rect(0,y+13,256,1,light)
      }
      rect(180,0,65,256,'#00031557')
      rect(181,0,1.4,256,white+'7a')
    }else if(i===2||i===6){
      for(let x=0;x<256;x+=64){
        rect(x,0,5,256,'#101426')
        rect(x+5,0,2,256,'#bec9dc77')
        rect(x+10,18,49,212,'#060d2060')
        if(i===2){
          for(let j=0;j<10;j++){
            rect(x+17,j*14+44,33,7,'#090c18')
            rect(x+17,j*14+51,33,2,'#dde9ff45')
          }
          rect(x+20,208,26,5,light)
        }else{
          rect(x+19,25,32,8,hot)
          rect(x+14,41,10,173,'#080917')
          rect(x+26,41,26,173,'#afb6c544')
          for(let y=49;y<=212;y+=42)rect(x+26,y,26,4,'#080917')
        }
      }
    }else if(i===3){
      rect(0,17,256,8,light);rect(0,37,256,16,'#0c0e20')
      rect(0,66,256,116,'#14172b')
      for(let x=0;x<256;x+=64){
        rect(x+3,75,58,83,'#2d3046');rect(x+8,85,47,3,'#8692af')
        rect(x+11,134,28,6,white);rect(x+45,134,7,6,hot)
      }
      rect(0,196,256,47,'#100e1a')
      c.transform(1,0,-.43,1,0,0)
      for(let x=64;x<=384;x+=32)rect(x,198,14,40,'#ffba60')
    }else if(i===4){
      rect(0,0,256,256,'#080a20')
      rect(0,0,256,12,light);rect(0,241,256,15,light)
      rect(0,35,62,5,hot);rect(194,35,62,5,hot)
      c.textAlign='center';c.font='italic 900 84px sans-serif';c.fillStyle=white
      c.save();c.translate(128,127);c.scale(1,1.85);c.fillText(s.name,0,28,228);c.restore()
      for(let x=34;x<222;x+=8)rect(x,202,rnd()*4+1,16,light)
    }else if(i===5){
      for(let y=0;y<256;y+=32){
        rect(0,y,256,15,'#070d19')
        rect(0,y+17,256,5,white+'55')
      }
      rect(0,103,256,49,'#070b19')
      for(let x=0;x<256;x+=32)rect(x+2,116,25,21,light)
    }else{
      for(let x=0;x<256;x+=32){
        rect(x,0,28,256,'#100e1d')
        rect(x+4,10,18,240,hot+'75')
        rect(x+8,34,10,188,hot)
        rect(x+12,56,3,141,white)
      }
      for(let y=0;y<256;y+=64)rect(0,y,256,6,'#101323')
    }
  }
  const tex=texture(c)
  tex.anisotropy=4
  return tex
}

// Bake paint, expansion joints, soft building shadows and pools of light
// once. The deck samples the same texture for both chase and tactical views.
function pavement(id,size,rects,s,mobile){
  const n=mobile?1024:1536, c=canvas(n,n),k=n/(size*2)
  c.setTransform(k,0,0,k,n/2,n/2)
  const paint=css(s.light),white=css(s.pale),amber='#ffb064'
  const fill=(x,z,w,d,color)=>{c.fillStyle=color;c.fillRect(x,z,w,d)}
  const border=(x,z,w,d,color,b)=>{
    c.strokeStyle=color;c.lineWidth=b;c.strokeRect(x,z,w,d)
  }
  const wash=(x,z,rw,rd,color)=>{
    c.save();c.translate(x,z);c.scale(rw,rd)
    const glow=c.createRadialGradient(0,0,0,0,0,1)
    glow.addColorStop(0,color+'58');glow.addColorStop(.28,color+'23');glow.addColorStop(1,color+'00')
    fill(-1,-1,2,2,glow);c.restore()
  }
  if(id===1)fill(-size,-size,size*2,size*2,'#43a6cb20')
  if(id===2)fill(-size,-size,size*2,size*2,'#ab452419')
  const lane=(x,z,w,d)=>{
    c.save();c.translate(x,z)
    fill(-w/2,-d/2,w,d,'#10132280')
    for(const side of [-1,1]){
      const u=w*.5*side
      fill(u-.13,-d/2,.26,d,white+'94')
      fill(u+.41*side-.055,-d/2,.11,d,paint+'ab')
      fill(u-1.67*side,-d/2,.14,d,white+'3d')
      for(let t=-d/2+1;t<d/2;t+=5){
        fill(u+side*.79-.19,t,.38,1.48,'#070814a6')
        fill(u+side*.79-.19,t,.38,.35,white+'ab')
        fill(u-1.65*side,t,.24,.8,paint+'6f')
      }
    }
    for(let i=1;i<d/2-1;i+=5){
      for(const sign of [-1,1])fill(-.13,sign*i-1,.26,2,white+'95')
    }
    c.restore()
  }
  const offset=[.60,.74,.49][id]*size
  for(let axis=0;axis<2;axis++){
    c.save();c.rotate(axis*Math.PI/2)
    lane(0,0,15,size*2)
    for(const sign of [-1,1]){
      lane(offset*sign,0,10,size*2)
      for(let i=0;i<6;i++)fill(-6.8+i*2.34,sign*(offset-7)-.35,1.68,.7,white+'66')
      for(let i=0;i<7;i++)fill(-5.5+i*1.66,sign*10-.6,1.2,1.2,white+'4b')
      const z=sign*size*.53
      for(const side of [-1,1]){
        c.save();c.translate(side*3.6,z);c.rotate(side===1?0:Math.PI)
        for(let j=0;j<3;j++){
          c.beginPath();c.moveTo(-1.24,j*1.3);c.lineTo(0,j*1.3-1.2);c.lineTo(1.24,j*1.3)
          c.strokeStyle=white+'91';c.lineWidth=.28;c.stroke()
        }
        c.restore()
      }
      // Raised infrastructure crossing above the avenue casts long shadows.
      if(id===0)fill(-size,sign*rects[0][1]-2.6,size*2,5.2,'#090a1a5d')
    }
    c.restore()
  }
  for(const [x,z,w,d] of rects){
    const left=x-w*.5,top=z-d*.5
    for(let i=8;i>0;i--)fill(left-i*.35-1,top-i*.35-1,w+i*.7,d+i*.7,'#01041219')
    fill(left-3.4,top-3.8,w,d,'#07071c5a')
    for(let i=5;i>0;i--)border(left-i*.22,top-i*.22,w+i*.44,d+i*.44,paint+'15',i*.48)
    border(left-.7,top-.7,w+1.4,d+1.4,paint+'b5',.21)
    c.setLineDash([.62,.54]);border(left-1.3,top-1.3,w+2.6,d+2.6,amber+'b0',.48);c.setLineDash([])
    for(const sign of [-1,1]){
      fill(x-w*.21,z+sign*(d/2+2.1),w*.42,.23,white+'ad')
      fill(x+sign*(w/2+2.1),z-d*.21,.23,d*.42,white+'ad')
      wash(x,z+sign*d*.5,w*.88,9,paint)
      wash(x+sign*w*.5,z,9,d*.88,paint)
      for(const end of [-1,1])wash(x+end*w*.5,z+sign*d*.5,3,3,css(s.bright))
    }
  }
  for(const [r,line] of [[7,.15],[7.6,.17],[9,.28]]){
    c.beginPath();c.arc(0,0,r,0,tau);c.strokeStyle=paint+'88';c.lineWidth=line
    c.setLineDash(r===9?[1.4,.69]:[]);c.stroke()
  }
  c.setLineDash([1.2,.55]);border(2-size,2-size,2*size-4,2*size-4,'#ff8a5580',.65)
  const tex=texture(c)
  tex.anisotropy=mobile?4:8
  return tex
}

const hull=0x25293c,black=0x14182b,alloy=0x81859e,white=0xffffff
// Build interleaved architectural surfaces directly. A static batch costs a
// single draw, whether it contains one tower or a complete district.
function batch(){
  const pos=[],uv=[],paint=[],indices=[]
  function vertex(p,u,v,color,factor){
    pos.push(...p);uv.push(u,v)
    paint.push(((color>>16)&255)*factor/255,((color>>8)&255)*factor/255,(color&255)*factor/255)
  }
  function face(a,b,c,d,color=white,tile=0,shade=1,top=shade){
    const i=pos.length/3,x=(tile%4)*.25,y=tile>=4?.5:0
    vertex(a,x+.004,y+.493,color,shade);vertex(b,x+.246,y+.493,color,shade)
    vertex(c,x+.246,y+.007,color,top)
    indices.push(i,i+1,i+2)
    if(d){vertex(d,x+.004,y+.007,color,top);indices.push(i,i+2,i+3)}
  }
  function box(x,y,z,w,h,d,color=white,tile=0,roof=hull){
    const l=x-w/2,r=x+w/2,a=z+d/2,b=z-d/2,t=y+h
    const p=[[l,y,a],[r,y,a],[r,y,b],[l,y,b]],q=p.map(([X,,Z])=>[X,t,Z])
    const light=tile===0&&color>0x85ffff
    for(let i=0;i<4;i++){
      const j=(i+1)%4
      const shade=light?1:[.91,1,.69,.79][i]
      const dark=h>1.2?.75:1
      const count=tile&&tile!==4?Math.ceil((i%2?d:w)/Math.max(8,h*3.2)):1
      const step=(p[j][0]-p[i][0])/count, dz=(p[j][2]-p[i][2])/count
      let low=p[i],high=q[i]
      for(let part=1;part<=count;part++){
        const lo=part===count?p[j]:[p[i][0]+step*part,y,p[i][2]+dz*part]
        const hi=part===count?q[j]:[lo[0],t,lo[2]]
        face(low,lo,hi,high,color,tile,shade*dark,shade)
        low=lo;high=hi
      }
    }
    face(...q,tile===0?color:roof)
    if(y>3.5)face(p[3],p[2],p[1],p[0],tile===0?color:roof,0,.55)
  }
  function drum(x,y,z,r,h,color,tile=0,r2=r,n=12){
    const p=i=>[x+r*Math.cos(tau*i/n),y,z-r*Math.sin(tau*i/n)]
    const q=i=>[x+r2*Math.cos(tau*i/n),y+h,z-r2*Math.sin(tau*i/n)]
    for(let i=0;i<n;i++){
      const shade=.81+.19*Math.cos((i+.5)*tau/n+.72)
      face(p(i),p(i+1),q(i+1),q(i),color,tile,shade*(h>2?.62:1),shade)
      face(q(i),q(i+1),[x,y+h,z],null,tile===0?color:hull)
    }
  }
  function mesh(material){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setAttribute('tone',new T.Float32BufferAttribute(paint,3))
    g.setIndex(indices)
    const obj=new T.Mesh(g,material)
    obj.matrixAutoUpdate=false;obj.frustumCulled=false
    return obj
  }
  return {face,box,drum,mesh}
}

function foundation(b,[x,z,w,d],s){
  const {box}=b
  box(x,0,z,w,2.9,d,white,3,s.steel)
  box(x,2.9,z,w,.15,d,s.light)
  box(x,3.05,z,w,.32,d,hull)
  box(x,3.37,z,w-.3,.065,d-.3,s.pale)
  box(x,3.435,z,w-.64,.08,d-.64,s.steel)
  const along=w>d,N=Math.max(1,Math.round(Math.max(w,d)/6))
  for(let n=0;n<N;n++){
    const f=(n+.5)/N-.5
    const u=x+(along?w*f:0),v=z+(along?0:d*f)
    const width=Math.min(w,d)*.55
    box(u,3.52,v,along?3:width,.05,along?width:3,black)
    for(let j=-2;j<=2;j++)box(u+(along?j*.48:0),3.58,v+(along?0:j*.48),along?.19:width,.05,along?width:.19,alloy)
  }
  for(const i of [-1,1])for(const j of [-1,1]){
    const u=x+i*(w/2-.2),v=z+j*(d/2-.2)
    box(u,.02,v,.38,3.37,.38,black)
    box(u,.25,v,.4,2.21,.4,s.bright)
  }
}

function tower(b,[x,z,w,d],s,i){
  const {box}=b
  const ht=[22,33,27,18,51,26,35,42][i],rw=w*.76,rd=d*.76
  box(x,3.51,z,w-.4,3.2,d-.4,white,5)
  box(x,6.7,z,w-.18,.28,d-.18,s.pale)
  box(x,6.98,z,rw,ht,rd,white,1)
  for(let level=0;level<ht-3;level+=6.5){
    box(x,7+level,z,rw+.55,.45,rd+.55,hull)
    box(x,7.43+level,z,rw+.46,.09,rd+.46,s.light)
  }
  for(const sign of [-1,1]){
    const u=x+sign*rw*.4,v=z+sign*rd*.4
    box(x,3.53,z+sign*(d*.5-.13),w*.61,3,.24,white,4)
    box(x+sign*(w*.5-.13),3.53,z,.24,3,d*.61,white,4)
    box(u,7,v,.91,ht+.49,rd*.34,s.steel)
    box(u-.085,7,v,.12,ht+.7,rd*.355,s.bright)
    box(x+sign*rw*.51,7,z,.57,ht*.76,rd*.11,s.steel)
    box(x+sign*rw*.515,7,z,.59,ht*.75,.13,s.pale)
  }
  box(x,ht+7,z,rw+.3,.49,rd+.3,s.steel)
  box(x,ht+7.5,z,rw*.68,2.4,rd*.65,white,2)
  box(x,ht+10,z,.18,5.1,.18,alloy)
  box(x,ht+15,z,.38,.48,.38,0xff466a)
}

// Pylons and glazed overhead walkways. They never occupy a new ground cell.
function span(b,x,z,endX,endZ,y,s,rail=false){
  const {box}=b
  const horizontal=x!==endX,mx=(x+endX)*.5,mz=(z+endZ)*.5
  const len=Math.abs(x-endX)+Math.abs(z-endZ)
  const beam=(Y,height,width,color,tile=0,offset=0)=>{
    box(mx+(horizontal?0:offset),Y,mz+(horizontal?offset:0),horizontal?len:width,height,horizontal?width:len,color,tile)
  }
  beam(y,.44,3.1,black)
  beam(y+.47,.12,3,s.light)
  beam(y+.62,rail?.42:1.71,2.45,white,rail?6:1)
  beam(y+(rail?1.04:2.32),.21,2.96,s.steel)
  if(!rail)beam(y+2.56,.08,2.87,s.bright)
  const count=Math.ceil(len/6)
  for(let i=1;i<count;i++){
    const X=x+(endX-x)*i/count,Z=z+(endZ-z)*i/count
    box(X,y-.1,Z,horizontal?.23:3.04,rail?1.36:2.69,horizontal?3.04:.23,alloy)
    if(rail&&i%3===0)box(X,0,Z,1.4,y,1.4,s.steel)
  }
}

function polar(b,[x,z,w,d],s,index,hubs){
  const {box,drum}=b
  const across=w>d,len=Math.max(w,d),thick=Math.min(w,d)
  const row=(p,y,w,h,d,col,tile=0)=>box(x+(across?p:0),y,z+(across?0:p),across?w:d,h,across?d:w,col,tile)
  row(0,3.51,len-.25,2.3,thick-.24,white,2)
  row(0,5.81,len-.2,.19,thick-.16,s.light)
  row(0,6,len-.53,.46,thick-.42,0xbbdded)
  const n=Math.max(3,Math.round(len/5))
  for(let i=0;i<n;i++){
    const p=(i+.5)*len/n-len*.5
    row(p,3.6,.55,3.29,thick-.1,0xabc4db)
    row(p,6.42,len/n*.87,1.65,thick*.71,white,7)
    row(p,8.07,len/n*.87,.18,thick*.71,0xa2cbd9)
  }
  for(const sign of [-1,1]){
    row(sign*(len*.5-1.1),3.6,1.9,5.9,thick*.93,0xb5cadd)
    row(sign*(len*.5-1.1),9.5,2,.32,thick*.98,s.bright)
    row(sign*(len*.5-1.1),9.82,2,1.2,thick*.92,s.steel)
  }
  const hubY=21+(index%3)*2.3
  drum(x,8.25,z,1.5,hubY-8.25,0xa3bcd9,0,.63)
  drum(x,hubY-4,z,.88,.75,s.light)
  box(x,hubY-.8,z,1.7,1.6,2.7,0xcedeef)
  box(x,hubY-.48,z,1.23,.96,3.1,s.bright)
  hubs.push([x,hubY,z+(z>0?-1.58:1.58)])
}

function furnace(b,[x,z,w,d],s,index){
  const {box,drum}=b
  const across=w>d,len=Math.max(w,d),thick=Math.min(w,d)
  const n=Math.max(1,Math.round(len/(thick*1.22)))
  box(x,3.51,z,w*.98,2.78,d*.98,white,6)
  box(x,6.29,z,w,.24,d,s.light)
  for(let i=0;i<n;i++){
    const p=(i+.5)*len/n-len/2,X=x+(across?p:0),Z=z+(across?0:p)
    const r=Math.min(thick,len/n)*.45
    const h=7+((index+i*7)%5)*1.6+(index>=12?13:0)
    drum(X,6.5,Z,r,h,white,7,r*.87)
    for(let j=0;j<3;j++){
      drum(X,6.5+h*j/3,Z,r*1.025,.61,hull)
      drum(X,7.13+h*j/3,Z,r*1.022,.14,s.pale)
    }
    drum(X,h+6.5,Z,r,.65,s.steel)
    drum(X,h+7.15,Z,r*.83,2.38,0x4c3937,0,r*.54)
    drum(X,h+9.53,Z,r*.61,.36,s.bright)
    drum(X,h+9.89,Z,r*.61,.41,hull)
    drum(X,h+10.3,Z,r*.46,.18,s.pale)
  }
}

// Layered, irregular ridgelines stand behind the industrial perimeter.
// Each strip is continuous, with sloping facets and a separate cap so
// there is no coplanar snow layer to shimmer as the rider moves.
function ridge(b,along,direction,ice,size,rnd){
  const width=size+99
  const phase=rnd()*5
  let prev
  for(let i=0;i<=64;i++){
    const t=(i-32)*width/32
    const h=9+Math.abs(Math.sin(phase+i*.19))**2*19+rnd()*9+Math.sin(.53*i)*7
    const ht=ice?h*1.28:h*.71
    const p=(x,y,d)=>along(direction*(t+x),y,size+d)
    const line=[
      p(0,-.8,33+rnd()*13),p(rnd()*2,ht*.31,40+rnd()*11),
      p(rnd()*3,ht*(.5+rnd()*.12),51+rnd()*12),
      p(rnd()*3,ht*(.72+rnd()*.18),60+rnd()*12),p(rnd()*4,ht,73+rnd()*10)
    ]
    if(prev){
      const k=.45+.54*rnd()
      for(let j=0;j<4;j++){
        const col=ice?[0x324777,0x5077ac,0x8cb7da,0xc5edff][j]:[0x2b1620,0x42253a,0x492235,0x56303a][j]
        const shade=k*(.72+.28*rnd())
        b.face(prev[j],line[j],line[j+1],null,col,0,shade*.69,shade)
        b.face(prev[j],line[j+1],prev[j+1],null,col,0,shade,shade*1.08)
      }
    }
    prev=line
  }
}

function perimeter(b,id,size,s){
  const {box,drum}=b,rnd=random(271+id)
  for(let side=0;side<4;side++){
    const swap=side%2,sign=side<2?1:-1
    const along=(x,y,z)=>swap?[z*sign,y,x]:[x,y,z*sign]
    const base=size+15
    if(id)ridge(b,along,swap?sign:-sign,id===1,size,rnd)
    span(b,...(swap?[base*sign,-base,base*sign,base]:[-base,base*sign,base,base*sign]),6.8,s,true)
    for(let i=0;i<14;i++){
      const t=(i+rnd()*.6)/14*2*base-base
      const [x,,z]=along(t,0,size+32+rnd()*25)
      const ht=8+Math.pow(rnd(),2)*45
      if(id===0){
        const w=7+rnd()*15,d=8+rnd()*12
        box(x,0,z,w,ht,d,white,1)
        box(x,ht,z,w*.72,2.1,d*.6,s.steel)
        box(x,ht-.76,z,w+.25,.2,d+.25,s.light)
        if(i%2===0){
          box(x,ht,z,.18,9,.18,hull);box(x,ht+9,z,.58,.45,.58,0xff4252)
          box(x,ht*.28,z,w+.1,2.2,d+.1,white,5)
        }
      }else if(id===2&&i%2===0){
        const [X,,Z]=along(t,0,size+10)
        drum(X,0,Z,3.6,ht,white,6,2.1,8)
        for(let j=1;j<4;j++)drum(X,ht-j*1.72,Z,2.67,.49,s.light,0,2.67,8)
      }
    }
    // Service thresholds at the end of each main artery, beyond the red line.
    for(const u of [-12,12]){
      const [x,,z]=along(u,0,size+4)
      box(x,0,z,3,16,3,white,2)
      box(x,15,z,3.2,.44,3.2,s.bright)
      box(x,16,z,.25,3.4,.25,alloy)
      box(x,19.4,z,.46,.46,.46,0xff4644)
    }
    const [X,,Z]=along(0,0,size+4)
    box(X,12,Z,swap?2:23,2.8,swap?23:2,white,5)
    box(X,11.68,Z,swap?2:23,.26,swap?23:2,s.light)
    box(X,12,Z,swap?2.36:10,2.8,swap?10:2.36,white,4)
  }
}

function architecture(s,facade,near){
  return new T.ShaderMaterial({
    uniforms:{facade:{value:facade},near,height:{value:1},mist:{value:new T.Color(s.mist).convertLinearToSRGB()}},
    vertexShader:`
      attribute vec3 tone;
      uniform float height;
      varying vec3 light;
      varying vec2 st;
      varying float depth;
      void main(){
        vec4 p=viewMatrix*vec4(position.x,position.y*height,position.z,1.);
        st=uv;
        light=tone;
        depth=-p.z;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 light;
      varying vec2 st;
      varying float depth;
      uniform vec3 mist;
      uniform float near;
      uniform sampler2D facade;
      void main(){
        // A corner sweep can put the trailing camera inside a building.
        // Cut away geometry behind the bike, never the surfaces ahead.
        if(depth<near)discard;
        vec3 tex=texture2D(facade,st,-.4).rgb;
        float haze=.065*smoothstep(7.,80.,depth)+.62*smoothstep(69.,282.,depth);
        gl_FragColor=vec4(mix(light*tex,mist,haze),1.);
      }`
  })
}

function turbines(hubs){
  const blade=batch()
  for(let i=0;i<3;i++){
    const a=tau*i/3,x=Math.cos(a),y=Math.sin(a)
    const p=(r,w)=>[r*x-w*y,r*y+w*x,0]
    blade.face(p(.2,-.23),p(2.2,-.79),p(8.1,-.18),p(.2,.31),0xe0f9ff)
    blade.face(p(7.98,-.19),p(9,-.07),p(9,.11),p(7.98,-.01),0x5af5ff)
  }
  const m=new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{clock:{value:0}},
    vertexShader:`
      attribute vec3 tone;
      varying vec3 shade;
      uniform float clock;
      void main(){
        float a=.54*clock+instanceMatrix[3].x;
        float s=sin(a),c=cos(a);
        vec2 p=mat2(c,s,-s,c)*position.xy;
        vec4 v=viewMatrix*instanceMatrix*vec4(p,0.,1.);
        shade=tone*(1.-.54*smoothstep(40.,225.,-v.z));
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`varying vec3 shade;void main(){gl_FragColor=vec4(shade,1.);}`
  })
  const obj=new T.InstancedMesh(blade.mesh(m).geometry,m,hubs.length)
  const transform=new T.Matrix4()
  hubs.forEach(([x,y,z],i)=>obj.setMatrixAt(i,transform.makeTranslation(x,y,z)))
  obj.frustumCulled=false
  return obj
}

function build(stage,size,mobile,near){
  const s=themes[stage],rects=obstaclesFor(stage,size),base=batch(),top=batch(),hubs=[]
  const facade=atlas(s),road=pavement(stage,size,rects,s,mobile)
  const mat=architecture(s,facade,near)
  rects.forEach((r,i)=>{
    foundation(base,r,s)
    if(stage===0)tower(top,r,s,i)
    else if(stage===1)polar(top,r,s,i,hubs)
    else furnace(top,r,s,i)
  })
  if(stage===0){
    const [x,z]=rects[0]
    for(const sign of [-1,1]){
      span(top,-x,sign*z,x,sign*z,13,s)
      span(top,sign*x,-z,sign*x,z,19,s)
    }
  }
  perimeter(top,stage,size,s)
  const group=new T.Group(),foot=base.mesh(mat),high=top.mesh(mat)
  group.add(foot,high)
  const blades=hubs.length?turbines(hubs):null
  if(blades)group.add(blades)
  return {stage,size,group,high,blades,road,mat,dispose(){
    group.removeFromParent()
    foot.geometry.dispose();high.geometry.dispose()
    mat.dispose();facade.dispose();road.dispose()
    if(blades){blades.geometry.dispose();blades.material.dispose();blades.dispose()}
  }}
}

export function district(scene,mobile,road){
  const near={value:0},point=new T.Vector3()
  let current=null
  function update(stage,size,menu,camera,hero,t){
    if(menu){
      if(current)current.group.visible=false
      return
    }
    if(!current||current.stage!==stage||current.size!==size){
      current?.dispose()
      current=build(stage,size,mobile,near)
      scene.add(current.group)
      road.value=current.road
    }
    const overhead=camera.position.y>22
    current.mat.uniforms.height.value=overhead?.22:1
    current.group.visible=true
    current.high.visible=!overhead
    if(current.blades){
      current.blades.visible=!overhead
      current.blades.material.uniforms.clock.value=t
    }
    if(hero&&!overhead){
      hero.getWorldPosition(point)
      point.y+=.9
      point.applyMatrix4(camera.matrixWorldInverse)
      near.value=Math.min(10,Math.max(0,-point.z-.85))
    }else near.value=0
  }
  return {update,dispose(){current?.dispose()}}
}
