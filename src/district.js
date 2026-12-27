import * as T from 'three'
import {obstaclesFor} from './prematch.js'

// All dimensions are in arena metres. The foundation of every building comes
// from the same rectangles the authority tests against a wheel. Larger forms
// are confined to the skyline, or suspended well above the chase camera.
const themes=[
  {name:'NOVA',light:0xad9cff,bright:0xff75be,pale:0x8ae6ff,steel:0x474568,mist:0x78609b},
  {name:'RIFT',light:0x72eeff,bright:0x53ffcf,pale:0xcdedff,steel:0x607fa1,mist:0x98c6e8},
  {name:'CORE',light:0xff8d35,bright:0xff472b,pale:0xffd89e,steel:0x744441,mist:0xc57043}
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
  const c=canvas(1024,1024),rnd=random(835)
  const rect=(x,y,w,h,fill)=>{c.fillStyle=fill;c.fillRect(x,y,w,h)}
  const light=css(s.light),white=css(s.pale),hot=css(s.bright)
  rect(0,0,256,256,'#fff')
  for(let i=1;i<=15;i++){
    c.setTransform(1,0,0,1,i%4*256,Math.floor(i/4)*256)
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
    }else if(i===7){
      for(let x=0;x<256;x+=32){
        rect(x,0,28,256,'#100e1d')
        rect(x+4,10,18,240,hot+'75')
        rect(x+8,34,10,188,hot)
        rect(x+12,56,3,141,white)
      }
      for(let y=0;y<256;y+=64)rect(0,y,256,6,'#101323')
    }else if(i<12){
      // Separate low-level materials for the station, hydro plant and foundry.
      const main=i===8?'#253649':i===9?'#738495':'#6d4137'
      const warm=i===8?white:i===9?'#ffac45':'#ff7846'
      rect(0,0,256,256,'#070912')
      const gl=c.createLinearGradient(0,0,0,256)
      gl.addColorStop(0,'#070912');gl.addColorStop(.32,main);gl.addColorStop(1,'#0f1524')
      rect(3,3,250,250,gl)
      for(let x=0;x<256;x+=128){
        rect(x+5,9,118,4,'#c0ddef50')
        rect(x+10,14,108,6,warm)
        rect(x+10,20,108,11,warm+'55')
        for(let j=0;j<4;j++){
          const a=x+11+j*27
          rect(a,39,26,111,'#111521');rect(a+2,41,22,106,main)
          rect(a+4,48,19,9,'#b3c6d851')
          if(i===8){
            rect(a+1,56,24,90,'#94cbea50')
            rect(a+2,56,22,68,'#070d1d99')
            rect(a+2,62,22,3,warm)
            rect(a+2,67,22,8,warm+'35')
            for(let y=78;y<118;y+=6)rect(a+rnd()*15,y,rnd()*9+.5,2,warm+'6f')
            rect(a,92,26,3,'#202631')
          }else if(i===9){
            rect(a+3,56,20,4,'#dbeafe')
            rect(a+4,63,17,75,'#13243c')
            for(let y=68;y<137;y+=5)rect(a+4,y,17,1,'#b3ddeb')
            rect(a+8,143,9,2,warm)
          }else{
            rect(a+2,61,22,82,'#160d0f')
            for(let j=0;j<6;j++){
              const y=64+j*13
              rect(a+1,y,24,6,'#613026')
              rect(a+3,y+1,20,2,'#cc7e52')
              rect(a+3,y+6,20,1,warm+'90')
            }
          }
          rect(a+3,156,17,2,warm+'94')
        }
        rect(x+5,164,122,2,'#bbbbc160')
        rect(x+6,168,120,4,'#000009')
        rect(x+10,176,86,5,'#e1e8ff55')
        rect(x+11,185,56,4,'#ffffff45')
        rect(x+106,182,11,7,warm)
        for(let k=0;k<5;k++)rect(x+77+k*4,185,rnd()*3,8,'#dadfff88')
      }
      rect(0,207,256,25,'#080c12')
      c.save();c.transform(1,0,-.35,1,0,0)
      for(let x=64;x<350;x+=24)rect(x,208,11,23,warm+'be')
      c.restore()
      rect(0,235,256,4,'#8c939e6a');rect(0,240,256,2,'#04060c')
    }else{
      const col=[white,hot,'#ffd579',light][i-12]
      const sign=c.createLinearGradient(0,0,256,250)
      sign.addColorStop(0,col+'7a');sign.addColorStop(.23,'#0e1520');sign.addColorStop(.78,'#131626')
      sign.addColorStop(1,col+'40')
      rect(0,0,256,256,'#090c13');rect(0,0,256,256,sign)
      rect(0,3,256,9,col);rect(0,239,256,5,col)
      rect(14,28,37,7,col);rect(55,28,8,7,col)
      c.textAlign='left';c.fillStyle='#fff'
      c.font='900 24px sans-serif';c.fillText(['EAST','NORTH','WEST','SOUTH'][i-12],70,48,145)
      c.font='italic 900 72px sans-serif'
      c.save();c.translate(12,69);c.scale(1,1.97);c.fillStyle=col
      c.fillText(s.name[0]+' / 0'+(i-11),0,54,226);c.restore()
      for(let x=16;x<244;x+=6)rect(x,200,rnd()*4+1,18,col+'c6')
    }
    // Dirt accumulates beneath every gasket. The atlas is shared, so this
    // costs zero extra sampler reads regardless of district size.
    c.setTransform(1,0,0,1,i%4*256,Math.floor(i/4)*256)
    if(i!==4){
      for(let j=0;j<22;j++)rect(rnd()*256,0,1+rnd()*8,256,'#06132017')
      for(let j=0;j<56;j++)rect(rnd()*256,rnd()*256,.5+rnd(),rnd()*95,'#d9eaf215')
      const ao=c.createLinearGradient(0,0,0,256)
      ao.addColorStop(0,'#060a157a');ao.addColorStop(.19,'#05091400')
      ao.addColorStop(.83,'#03071000');ao.addColorStop(1,'#02060e94')
      rect(0,0,256,256,ao)
    }
  }
  const tex=texture(c)
  tex.anisotropy=2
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
    glow.addColorStop(0,color+'88');glow.addColorStop(.32,color+'45');glow.addColorStop(1,color+'00')
    fill(-1,-1,2,2,glow);c.restore()
  }
  if(id===1)fill(-size,-size,size*2,size*2,'#649fc41a')
  if(id===2)fill(-size,-size,size*2,size*2,'#ab452419')
  // Rubber bands and worn shoulders are stable in world space so the
  // track reads as a road even at the lowest framebuffer resolution.
  const rng=random(1078+id)
  const lane=(x,z,w,d)=>{
    c.save();c.translate(x,z)
    fill(-w/2,-d/2,w,d,'#10132258')
    for(const side of [-1,1]){
      const u=w*.5*side
      fill(u-.13,-d/2,.26,d,white+'b7')
      fill(u+side*.67-.33,-d/2,.66,d,'#05070bb5')
      for(let j=0;j<16;j++){
        const off=side*(w*.235+rng()*1.35)
        fill(off,-d/2,.1+rng()*.35,d,'#03050e11')
      }
      fill(u+.41*side-.055,-d/2,.11,d,paint+'ab')
      fill(u-1.67*side,-d/2,.14,d,white+'3d')
      for(let t=-d/2+1;t<d/2;t+=5){
        fill(u+side*.79-.19,t,.38,1.48,'#070814a6')
        fill(u+side*.79-.19,t,.38,.35,white+'ab')
        fill(u-1.65*side,t,.24,.8,paint+'6f')
      }
    }
    for(let street=-d/2+11;street<d/2;street+=27){
      for(const sign of [-1,1]){
        const off=sign*(w*.5+1.48)
        border(off-1.21,street-3,2.42,6,white+'42',.18)
        fill(off-1.04,street-2.81,2.08,5.62,'#0b0e19b2')
        for(let row=0;row<9;row++){
          fill(off-.95,street-2.61+row*.6,1.9,.24,'#000312ae')
          fill(off-.95,street-2.61+row*.6,1.9,.11,white+'82')
        }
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
      if(id===0){
        const depth=sign*rects[0][1]-(axis===0?6:-11)
        fill(-rects[0][0],depth-1.6,rects[0][0]*2,3.2,'#08091d66')
      }
    }
    c.restore()
  }
  for(let i=0;i<48;i++){
    const x=(rng()-.5)*size*1.8,z=(rng()-.5)*size*1.8
    const r=4+17*rng(),start=rng()*tau,end=start+.34+rng()*1.65
    c.strokeStyle='#07071342'
    for(let trail=0;trail<4;trail++){
      c.beginPath();c.arc(x,z,r+trail*.11,start,end)
      c.lineWidth=.132;c.stroke()
    }
  }
  for(const [x,z,w,d] of rects){
    const left=x-w*.5,top=z-d*.5
    for(let i=8;i>0;i--)fill(left-i*.35-1,top-i*.35-1,w+i*.7,d+i*.7,'#01041219')
    const length=id===0?34:id===1?9:15
    for(let j=0;j<4;j++){
      const dx=length*(id===0?.86:.64)+j*.69,dz=length*(id===0?.51:.76)+j*.91
      c.fillStyle=id===1?'#081e3533':'#07071b2b'
      c.beginPath();c.moveTo(left,top+d);c.lineTo(left-dx,top+d-dz)
      c.lineTo(left-dx,top-dz);c.lineTo(left+w-dx,top-dz)
      c.lineTo(left+w,top);c.lineTo(left,top);c.fill()
    }
    for(let phase=0;phase<2;phase++){
      c.save();c.translate(x,z);c.rotate(phase*Math.PI)
      c.font='900 2.3px sans-serif';c.textAlign='center'
      c.fillStyle=white+'83'
      c.fillText(id===0?'TRANSIT':id===1?'ICE': 'HOT',0,-d*.5-3.4,w)
      c.restore()
    }
    for(let i=5;i>0;i--)border(left-i*.22,top-i*.22,w+i*.44,d+i*.44,paint+'15',i*.48)
    border(left-.7,top-.7,w+1.4,d+1.4,paint+'b5',.21)
    c.setLineDash([.62,.54]);border(left-1.3,top-1.3,w+2.6,d+2.6,amber+'b0',.48);c.setLineDash([])
    for(const sign of [-1,1]){
      fill(x-w*.21,z+sign*(d/2+2.1),w*.42,.23,white+'ad')
      fill(x+sign*(w/2+2.1),z-d*.21,.23,d*.42,white+'ad')
      wash(x,z+sign*d*.5,w*.88,9,paint)
      wash(x+sign*w*.5,z,9,d*.88,paint)
      for(const end of [-1,1]){
        wash(x+end*w*.5,z+sign*d*.5,4,4,css(s.bright))
        wash(x+end*(w*.5+.8),z+sign*d*.5,.78,6,css(s.bright))
        wash(x+end*w*.5,z+sign*(d*.5+.8),6,.78,css(s.bright))
      }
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
    const i=pos.length/3,x=(tile%4)*.25,y=Math.floor(tile/4)*.25
    vertex(a,x+.004,y+.246,color,shade);vertex(b,x+.246,y+.246,color,shade)
    vertex(c,x+.246,y+.004,color,top)
    indices.push(i,i+1,i+2)
    if(d){vertex(d,x+.004,y+.004,color,top);indices.push(i,i+2,i+3)}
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
    if(y>3.5&&Math.min(w,d)>.44)face(p[3],p[2],p[1],p[0],tile===0?color:roof,0,.55)
  }
  function drum(x,y,z,r,h,color,tile=0,r2=r,n=10){
    const p=i=>[x+r*Math.cos(tau*i/n),y,z-r*Math.sin(tau*i/n)]
    const q=i=>[x+r2*Math.cos(tau*i/n),y+h,z-r2*Math.sin(tau*i/n)]
    for(let i=0;i<n;i++){
      const shade=.81+.19*Math.cos((i+.5)*tau/n+.72)
      face(p(i),p(i+1),q(i+1),q(i),color,tile,shade*(h>2?.62:1),shade)
      if(h>1.5)face(q(i),q(i+1),[x,y+h,z],null,tile===0?color:hull)
    }
  }
  function mesh(material){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setAttribute('tone',new T.BufferAttribute(Uint8Array.from(paint,v=>Math.round(Math.min(1,v)*255)),3,true))
    g.setIndex(indices)
    const obj=new T.Mesh(g,material)
    obj.matrixAutoUpdate=false;obj.frustumCulled=false
    return obj
  }
  return {face,box,drum,mesh}
}

function foundation(b,[x,z,w,d],s,stage,index){
  const {box,face}=b
  const corners=[[x-w/2,z+d/2],[x+w/2,z+d/2],[x+w/2,z-d/2],[x-w/2,z-d/2]]
  box(x,0,z,w,3.3,d,white,8+stage,s.steel)
  box(x,3.3,z,w,.16,d,s.light)
  box(x,3.46,z,w,.06,d,black)
  // Cantilevered service cabinets and ventilated cast-metal fenders.
  for(let j=0;j<4;j++){
    const [a,c]=corners[j],[A,C]=corners[(j+1)%4]
    const len=Math.abs(a-A)+Math.abs(c-C),dx=(A-a)/len,dz=(C-c)/len
    const pos=(u,v,y)=>[a+dx*u+dz*v,y,c+dz*u-dx*v]
    const plane=(u,v,width,y,h,tile=0,color=white,shade=1)=>{
      face(pos(u,v,y),pos(u+width,v,y),pos(u+width,v,y+h),pos(u,v,y+h),color,tile,shade,1)
    }
    const metal=(u,v,w,y,h,d,color,tile)=>box(...pos(u,v,y),j%2?d:w,h,j%2?w:d,color,tile)
    const n=Math.max(1,Math.floor(len/8))
    for(let i=0;i<n;i++){
      const cx=(i+.5)*len/n
      const width=Math.min(2.1,len*.31)
      metal(cx,-.075,width,.28,2.82,.15,black)
      plane(cx-width*.46,-.161,width*.92,.31,2.68,2)
      plane(cx-width*.42,-.17,width*.84,2.54,.14,0,s.pale)
      if(len>6&&i===0){
        const tile=stage===0?4:12+(index+j)%4
        plane(cx+.95,-.073,Math.min(len*.29,2.75),1.21,1.34,tile)
      }
    }
    for(const end of [0,len]){
      const sign=end===0?1:-1
      const u=end+sign*.24
      metal(u,0,.41,0,3.36,.36,hull)
      plane(u-.11,-.192,.22,1.19,1.8,0,s.bright)
      plane(u-.084,-.196,.168,.32,.54,0,0xffc15d)
      face(pos(u-.23,-.18,.95),pos(u+.23,-.18,.95),pos(u+.23,-.35,0),pos(u-.23,-.35,0),s.steel,0,.56,.81)
    }
  }
}

function tower(b,[x,z,w,d],s,i){
  const {box}=b
  const ht=[25,36,31,22,55,30,42,49][i],rw=w*.81,rd=d*.81
  // Recessed screens, anodized fins and a glazed concourse at eye level.
  box(x,3.51,z,w-.32,4,d-.32,white,5)
  box(x,7.5,z,w,.37,d,0x151827)
  box(x,7.89,z,w-.05,.106,d-.05,s.light)
  for(let level=0;level<ht;level+=10){
    const h=Math.min(10,ht-level)
    box(x,8+level,z,rw,h,rd,white,1)
    box(x,8+level,z,rw+.55,.49,rd+.55,hull)
    box(x,8.51+level,z,rw+.52,.071,rd+.52,s.pale)
  }
  for(const sign of [1,-1]){
    const u=x+sign*rw*.42,v=z+sign*rd*.42
    box(x,3.73,z+sign*(d*.5-.13),w*.79,3.31,.22,white,12+i%4)
    box(x+sign*(w*.5-.13),3.73,z,.22,3.31,d*.79,white,12+i%4)
    box(u,8,v,.88,ht+.72,rd*.34,s.steel)
    box(u-.085,8,v,.14,ht+.78,rd*.36,i%2?s.bright:s.light)
    box(x+sign*rw*.51,8,z,.57,ht*.76,rd*.11,s.steel)
    box(x+sign*rw*.515,8,z,.61,ht*.75,.14,s.pale)
    for(const t of [-1,1]){
      const S=sign*w*.46,T=t*d*.46
      box(x+S,3.52,z+T,.66,5.56,.66,black)
      box(x+S,3.65,z+T,.068,5.17,.685,s.light)
      box(x+S,8.89,z+T,.69,.15,.69,s.bright)
    }
  }
  box(x,ht+8,z,rw+.3,.49,rd+.3,s.steel)
  box(x,ht+8.5,z,rw*.68,2.4,rd*.65,white,2)
  box(x,ht+11,z,.18,5.1,.18,alloy)
  box(x,ht+16,z,.38,.48,.38,0xff466a)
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

function furnace(b,[x,z,w,d],s,index,lamp){
  const {box,drum}=b
  const across=w>d,len=Math.max(w,d),thick=Math.min(w,d)
  const n=Math.max(1,Math.round(len/(thick*1.22)))
  box(x,3.51,z,w*.98,2.78,d*.98,white,6)
  box(x,6.29,z,w,.24,d,s.light)
  for(let i=0;i<n;i++){
    const p=(i+.5)*len/n-len/2,X=x+(across?p:0),Z=z+(across?0:p)
    const r=Math.min(thick,len/n)*.45
    const h=7+((index+i*7)%5)*1.6+(index>=12?13:0)
    drum(X,6.5,Z,r,h,white,i%3===1?6:7,r*.87)
    drum(X,6.5+h*.4,Z,r*1.025,.84,hull)
    drum(X,7.36+h*.4,Z,r*1.022,.14,s.pale)
    drum(X,h+6.5,Z,r,.65,s.steel)
    drum(X,h+7.15,Z,r*.83,2.38,0x4c3937,0,r*.54)
    drum(X,h+9.53,Z,r*.61,.36,s.bright)
    lamp(X,h+9.74,Z,s.light,r*1.76,2.7,.72)
    for(let k=0;k<4;k++)lamp(X,h+9.74,Z,white,4,5,.52,1.1+k*.25+(index+i)*1.431)
  }
}

function perimeter(b,id,size,s){
  const {box,drum}=b,rnd=random(271+id)
  for(let side=0;side<4;side++){
    const swap=side%2,sign=side<2?1:-1
    const along=(x,y,z)=>swap?[z*sign,y,x]:[x,y,z*sign]
    const base=size+15
    span(b,...(swap?[base*sign,-base,base*sign,base]:[-base,base*sign,base,base*sign]),6.8,s,true)
    for(let i=0;i<12;i++){
      const t=(i+rnd()*.6)/12*2*base-base
      const [x,,z]=along(t,0,size+32+rnd()*25)
      const ht=8+Math.pow(rnd(),2)*45
      if(id===0){
        const w=7+rnd()*15,d=8+rnd()*12
        box(x,0,z,w,ht,d,white,1)
        box(x,0,z,w+.12,6,d+.12,white,8)
        box(x,ht,z,w*.72,2.1,d*.6,s.steel)
        box(x,ht-.76,z,w+.25,.2,d+.25,s.light)
        if(i%2===0){
          box(x,ht,z,.18,9,.18,hull);box(x,ht+9,z,.58,.45,.58,0xff4252)
          box(x,ht*.28,z,w+.1,2.2,d+.1,white,5)
        }
      }else if(id===2&&i%2===0){
        const [X,,Z]=along(t,0,size+10)
        drum(X,0,Z,3.6,ht,white,6,2.1,8)
        for(let j=1;j<3;j++)drum(X,ht-j*1.72,Z,2.67,.49,s.light,0,2.67,8)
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

function architecture(s,facade,near,track=0){
  return new T.ShaderMaterial({
    defines:track?{TRAIN:1}:{},
    uniforms:{
      facade:{value:facade},near,height:{value:1},mist:{value:new T.Color(s.mist).convertLinearToSRGB()},
      track:{value:track},clock:{value:0}
    },
    vertexShader:`
      attribute vec3 tone;
      uniform float height,track,clock;
      varying float across;
      varying vec3 wp;
      varying vec3 light;
      varying vec2 st;
      varying float depth;
      void main(){
        wp=position;
        #ifdef TRAIN
          wp.x+=sign(position.z)*(mod(clock*23.4+position.z*.6,2.*track)-track);
        #endif
        vec4 p=viewMatrix*vec4(wp.x,wp.y*height,wp.z,1.);
        st=uv;
        light=tone;
        depth=-p.z;across=p.x;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 light;
      varying vec2 st;
      varying float depth;
      varying vec3 wp;
      uniform vec3 mist;
      varying float across;
      uniform float near;
      uniform sampler2D facade;
      void main(){
        // A corner sweep can put the trailing camera inside a building.
        // Cut away geometry behind the bike, never the surfaces ahead.
        vec3 tex=texture2D(facade,st,-.4).rgb;
        vec3 eye=normalize(cameraPosition-wp);
        vec3 normal=normalize(cross(dFdx(wp),dFdy(wp)));
        // Narrow the cutaway to the sightline between the camera and
        // the rear wheel, retaining architecture alongside the pilot.
        if(depth<near&&depth<near*(1.-smoothstep(.2,.56,abs(across)/max(.1,depth))))discard;
        float edge=1.-max(.0,dot(eye,normal));
        float hemi=.5+.5*dot(normal,vec3(.744,.47,.475));
        float ao=smoothstep(.01,.81,wp.y);
        float facing=dot(reflect(-eye,normal),vec3(.84,.185,.51));
        float glint=smoothstep(.96,1.,facing);
        float haze=.112*smoothstep(5.,74.,depth)+.57*smoothstep(59.,224.,depth);
        vec3 albedo=light*tex;
        vec3 col=albedo*(.82+.32*hemi)*(.48+.52*ao);
        col+=mist*(.26*edge*edge+.045*hemi)*ao+vec3(.81,.66,.492)*glint*.29;
        gl_FragColor=vec4(mix(col,mist,haze),1.);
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

// Small optical glows and wind-blown stack exhaust share a premultiplied
// particle draw. Only hot stacks pay for texture reads. Nothing is simulated
// on the CPU and haze never crosses the riding surface.
// Elevated landmarks at the end of the long streets. Geometry sits either
// off the playable deck or above the highest passing vehicle. A single
// atlas and the existing structure batch also handle the emissive trim.
function landmark(b,fx,stage,size,s){
  for(const side of [-1,1]){
    const z=side*(size+7)
    if(stage===1){
      // A partially excavated radio telescope, aimed towards the far peak.
      const n=32
      const at=(i,r,depth)=>{
        const a=tau*i/n,y=r*Math.sin(a)
        return [Math.cos(a)*r,23+y*.76+depth*.65,z-side*(depth*.76-y*.65-9)]
      }
      const face=(a,b0,c,d,color,shade=.8)=>{
        if(side<0)b.face(d,c,b0,a,color,0,shade,1)
        else b.face(a,b0,c,d,color,0,shade,1)
      }
      b.drum(0,0,z+side*12,5,22,s.steel,6,3.2,12)
      for(let i=0;i<n;i++){
        for(let j=0;j<4;j++){
          const low=j*3.35,high=low+3.28,inner=low*low*.029,outer=high*high*.029
          face(at(i,low,inner),at(i+1,low,inner),at(i+1,high,outer),at(i,high,outer),
            j===3&&i%8<2?s.bright:(i%4===0?0x6689ab:0xd3dfe8),.45+.25*Math.cos(tau*i/n))
        }
        face(at(i,13.4,5.21),at(i+1,13.4,5.21),at(i+1,13.9,5.38),at(i,13.9,5.38),s.steel)
        if(i%8===0){
          const line=[at(i-.08,13.8,5.38),at(i+.08,13.8,5.38),at(i+.87,.78,10),at(i-.87,.78,10)]
          face(...line,black);face(...line.reverse(),black)
        }
      }
      const [x,y,Z]=at(0,0,10)
      b.box(x,y-.81,Z,1.61,1.61,1.61,s.steel)
      b.box(x,y-.35,Z-side*.85,.74,.7,.23,s.bright)
      fx.lamp(x,y,Z-side*1.03,s.bright,4.3,2.8,.9)
    }else{
      // Nova's hollow train hub and Core's containment coils share a
      // profile, with independently ribbed faces and bolted housings.
      const radius=stage===0?15:19
      const y=stage===0?21:24
      const p=(i,r,d)=>[r*Math.cos(tau*i/40),y+r*Math.sin(tau*i/40),z+d]
      for(let i=0;i<40;i++){
        const a=i+.034,h=i+.966
        for(const d of [-1,1]){
          const plate=(r,t,u,color,tile=0)=>{
            const q=[p(a,r,u*d),p(a,t,u*d),p(h,t,u*d),p(h,r,u*d)]
            if(d<0)q.reverse()
            b.face(...q,color,tile,.71,1)
          }
          plate(radius,radius+3.2,2.16,white,stage===0?5:6)
          plate(radius-.44,radius,2.21,s.bright)
          plate(radius+3.24,radius+3.47,2.23,s.pale)
          if(i%4===0)plate(radius+.24,radius+3.16,2.56,s.light)
        }
        b.face(p(a,radius,-2.14),p(h,radius,-2.14),p(h,radius,2.14),p(a,radius,2.14),s.steel)
        if(i%4===0){
          const [x,Y,Z]=p(i+.5,radius-.33,-side*2.64)
          fx.lamp(x,Y,Z,s.bright,4.6,3.37,.79)
        }
      }
      for(const sign of [-1,1]){
        b.box(sign*(radius+2),0,z,4,y+1.3,6,white,2)
        b.box(sign*(radius+2),y+1.3,z,4.24,.45,6.21,s.bright)
      }
    }
  }
}

function optics(grain,near,stage){
  const xyz=[],uv=[],colors=[],params=[],indices=[]
  function lamp(x,y,z,color,w,h,power=1,smoke=0){
    const n=xyz.length/3
    for(const side of [-1,1])for(const u of [-1,1]){
      xyz.push(x,y,z);uv.push(u,side)
      colors.push((color>>16)/255*power,(color>>8&255)/255*power,(color&255)/255*power)
      params.push(w,h,smoke)
    }
    indices.push(n,n+1,n+2,n+2,n+1,n+3)
  }
  function mesh(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setAttribute('tint',new T.Float32BufferAttribute(colors,3))
    g.setAttribute('params',new T.Float32BufferAttribute(params,3))
    g.setIndex(indices)
    const m=new T.ShaderMaterial({
      transparent:true,depthWrite:false,premultipliedAlpha:true,
      uniforms:{grain:{value:grain},clock:{value:0},near,climate:{value:stage}},
      vertexShader:`
        uniform float clock, near, climate;
        attribute vec3 tint,params;
        varying vec3 colorV;
        varying vec2 frag;
        varying float smoke,age;
        void main(){
          vec4 p=viewMatrix*vec4(position,1.);
          smoke=params.z;
          vec2 size=params.xy;
          float life=1.;
          age=0.;
          if(smoke<0.){
            // Camera-relative wrapping with world-locked drift, including
            // the crosswind on the exposed glacier. Fade at wrap bounds.
            bool rain=climate<.5;
            vec3 velocity=rain?vec3(2.,-12.,.8):climate>1.5?vec3(1.72,1.88,.64):vec3(-2.2,-1.48,.46);
            vec3 rel=mod(position+clock*velocity-cameraPosition+vec3(32.,4.,32.),vec3(64.,16.,64.))-vec3(32.,4.,32.);
            p=viewMatrix*vec4(cameraPosition+rel,1.);
            life=(1.-smoothstep(21.,31.,length(rel)))*smoothstep(.05,.93,cameraPosition.y+rel.y);
            p.x+=uv.y*size.y*(rain?-.17:.37);
          }
          if(smoke>0.){
            age=fract(clock*.145+smoke);
            p.xy+=vec2(age*age*8.+sin(age*7.+smoke)*age*1.8,age*15.);
            size*=.56+age*1.27;
            life=smoothstep(0.,.16,age)*(1.-smoothstep(.44,1.,age));
          }
          p.xy+=size*uv;
          colorV=tint*life*smoothstep(smoke<0.?3.:near,smoke<0.?6.:near+2.,-p.z)*(1.-smoothstep(80.,286.,-p.z));
          frag=uv;
          gl_Position=projectionMatrix*p;
        }`,
      fragmentShader:`
        uniform sampler2D grain;
        varying vec3 colorV;
        varying vec2 frag;
        varying float smoke,age;
        void main(){
          float d=dot(frag,frag);
          float soft=max(0.,1.-d);
          if(smoke<0.)gl_FragColor=vec4(colorV*soft,0.);
          else if(smoke>0.){
            vec2 pos=vec2(frag.x*.017+smoke,frag.y*.022+age*.018);
            float drift=texture2D(grain,pos).r*.66+texture2D(grain,pos*3.1).r*.34;
            float opacity=smoothstep(.22,.91,soft*.72+drift*.61)*soft;
            gl_FragColor=vec4(vec3(.185,.131,.164),1.)*(colorV.r*opacity);
          }else{
            float halo=soft*soft/(1.+13.*d);
            float glint=max(0.,1.-abs(frag.y)*20.)*soft;
            gl_FragColor=vec4(colorV*(halo+.50*glint),0.);
          }
        }`
    })
    const glow=new T.Mesh(g,m)
    glow.frustumCulled=false
    return glow
  }
  return {lamp,mesh,count:()=>indices.length}
}

// A pair of elevated tracks follow the outside service road. Use a single
// draw for all actual cars and their lights, with a shared time uniform.
function transit(size,s,facade,near){
  const b=batch()
  for(const side of [-1,1]){
    const z=side*(size+15)
    for(let j=0;j<5;j++){
      const x=j*10.45*side
      b.box(x,8.08,z,10,.31,2.2,black)
      b.box(x,8.4,z,10,2.27,2.42,white,8)
      b.box(x,10.68,z,10,.163,2.46,s.pale)
      b.box(x,10.85,z,9.6,.39,2.1,hull)
      if(j===4)b.box(x+side*5.1,8.47,z,.2,.46,2.38,s.bright)
    }
  }
  return b.mesh(architecture(s,facade,near,size+74))
}

// Braced steam ducts join pairs of neighboring exchangers high above the
// chase camera. The walkable gap below still matches the shared physics.
function ducts(b,left,right,s){
  const [x,z]=left,[X,Z]=right
  const length=X-x,height=11.9
  const point=(along,angle,r)=>[x+along,height+Math.sin(angle)*r,z+(Z-z)*(along/length)+Math.cos(angle)*r]
  function pipe(start,end,r,color){
    for(let i=0;i<8;i++){
      const a=tau*i/8,c=a+tau/8
      const shade=.71+.26*Math.sin(a+.4)
      b.face(point(start,a,r),point(end,a,r),point(end,c,r),point(start,c,r),color,0,shade,shade+.07)
    }
  }
  pipe(0,length,.86,0x785449)
  const n=Math.round(length/4)
  for(let i=1;i<n;i++){
    const v=i*length/n
    pipe(v-.22,v+.22,.965,hull)
    pipe(v-.064,v+.064,.97,i%3?s.light:s.pale)
  }
}

function build(stage,size,mobile,near,grain){
  const s=themes[stage],rects=obstaclesFor(stage,size),base=batch(),top=batch(),hubs=[]
  const facade=atlas(s),road=pavement(stage,size,rects,s,mobile)
  const mat=architecture(s,facade,near),fx=optics(grain,near,stage)
  rects.forEach((r,i)=>{
    foundation(base,r,s,stage,i)
    if(stage===0)tower(top,r,s,i)
    else if(stage===1)polar(top,r,s,i,hubs)
    else furnace(top,r,s,i,fx.lamp)
    const [x,z,w,d]=r
    for(const a of [-1,1])for(const b of [-1,1]){
      fx.lamp(x+a*(w*.5+.21),2.65,z+b*(d*.5+.21),s.bright,2.28,1.36,.41)
      fx.lamp(x+a*(w*.5+.21),.56,z+b*(d*.5+.21),0xffb339,1.25,.72,.39)
    }
    if(stage===1){
      fx.lamp(x,hubs[i][1],z+Math.sign(-z)*1.85,s.pale,2.58,1.29,.48)
      for(const a of [-1,1]){
        const X=x+a*(w*.5-.9),Z=z+a*(d*.5-1.3)
        top.box(X,10.9,Z,.165,4.26,.165,alloy)
        top.box(X,15.14,Z,.32,.29,.32,0xff3e35)
        fx.lamp(X,15.38,Z,0xff3e35,1.72,1.31,.72)
      }
    }
  })
  if(stage===0){
    const [x,z]=rects[0]
    for(const sign of [-1,1]){
      span(top,-x,sign*z,x,sign*z,13,s)
      span(top,sign*x,-z,sign*x,z,19,s)
    }
  }
  if(stage===2)for(const index of [0,1,2,3]){
    const pair=[rects[index],rects[index+4]].sort((a,b)=>a[0]-b[0])
    ducts(top,pair[0],pair[1],s)
  }
  perimeter(top,stage,size,s)
  landmark(top,fx,stage,size,s)
  for(const sign of [-1,1])for(const end of [-12,12]){
    fx.lamp(end,19.63,sign*(size+4),0xff6137,2.87,2.29,.86)
    fx.lamp(sign*(size+4),19.63,end,0xff6137,2.87,2.29,.86)
  }
  const group=new T.Group(),foot=base.mesh(mat),high=top.mesh(mat)
  group.add(foot,high)
  const staticCount=fx.count()
  const wind=random(6718+stage)
  for(let i=0;i<(mobile?430:660);i++){
    const r=.012+wind()*.037
    fx.lamp(wind()*64,wind()*16,wind()*64,stage===2?0xff914a:stage===1?white:0xb5d8ff,
      stage===0?.016:r,stage===0?.176:stage===1?r*1.3:r*1.92,stage===0?.19:stage===1?.6:.83,-1)
  }
  const moving=[fx.mesh()]
  if(hubs.length)moving.push(turbines(hubs))
  if(stage===0)moving.push(transit(size,s,facade,near))
  group.add(...moving)
  return {stage,size,group,high,moving,road,mat,staticCount,dispose(){
    group.removeFromParent()
    foot.geometry.dispose();high.geometry.dispose()
    mat.dispose();facade.dispose();road.dispose()
    for(const obj of moving){obj.geometry.dispose();obj.material.dispose();obj.dispose?.()}
  }}
}

export function district(scene,mobile,road,grain){
  const near={value:0},point=new T.Vector3()
  let current=null
  function update(stage,size,menu,camera,hero,t,compact=false){
    if(menu){
      if(current)current.group.visible=false
      return
    }
    if(!current||current.stage!==stage||current.size!==size){
      current?.dispose()
      current=build(stage,size,mobile,near,grain)
      scene.add(current.group)
      road.value=current.road
    }
    const overhead=camera.position.y>22
    current.mat.uniforms.height.value=overhead?.22:1
    current.group.visible=true
    current.high.visible=!overhead
    current.moving[0].geometry.setDrawRange(0,compact?current.staticCount:Infinity)
    for(const obj of current.moving){
      obj.visible=!overhead
      obj.material.uniforms.clock.value=t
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
