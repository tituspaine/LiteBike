import {selectRider} from './target.js'
import {tracer} from './highlight.js'
import {riderTag,signalLight} from './effects.js'

// A GPU-independent view of the same race, with world north always up.
const colors=['#c2ff36','#27f1ff','#578aff','#b879ff','#ff419c','#ff833b']
const pi=Math.PI

function dock(c,w,h,color,isolated=false) {
  const mobile=w<=h, x=w*(mobile?.5:.697),y=h*(mobile?.386:.544)
  const k=Math.max(.03,Math.min((mobile?.85:.54)*w,(mobile?.53:1.18)*h)/620)
  const floor=y-29*k, sunset=y-220*k
  function gradient(from,to,...tones){
    const g=c.createLinearGradient(0,from,0,to)
    tones.forEach((a,i)=>g.addColorStop(i/(tones.length-1),a))
    return g
  }
  function box(fill,x,y,w,h){c.fillStyle=fill;c.fillRect(x,y,w,h)}
  function disc(fill,x,y,r,line=0) {
    c.beginPath();c.arc(x,y,r,0,pi*2)
    if(line){c.strokeStyle=fill;c.lineWidth=line;c.stroke()}
    else {c.fillStyle=fill;c.fill()}
  }
  let seed=7
  const rnd=()=> (seed=seed*16807%2147483647)/2147483647
  if(!isolated){
  box(gradient(0,floor,'#171532','#843878','#ff918c'),0,0,w,floor)
  for(let i=0;i<200;i++)box('#ffcefd85',rnd()*w,rnd()*floor,1.5,1.5)
  c.shadowColor='#ff6f9e';c.shadowBlur=60*k
  disc(gradient(sunset-90*k,sunset+95*k,'#fffee4','#ffe7ac','#ff6975'),x,sunset,92*k)
  c.shadowBlur=0
  for(let j=0;j<3;j++){
    for(let i=0;i<w;){
      const b=(12+rnd()*44)*k,d=(40+rnd()*(100+Math.min(160,Math.abs(i-x)/k*.6)))*(1-j*.18)*k
      const shade=['#6c346ab0','#331e53','#150f2a'][j]
      const light=rnd()>.5?'#f89bb687':'#9faaff7a'
      box(shade,i,floor-d,b,d)
      box(shade,i+b*.2,floor-d-12*k,b*.5,13*k)
      box(shade,i+b*.25,floor-d-43*k,k,43*k)
      box('#ff537d',i+b*.25,floor-d-43*k,2*k,2*k)
      box(light,i+3*k,floor-d,k,d*.56)
      for(let v=6*k;v<d;v+=6*k)for(let u=7*k;u<b-2*k;u+=6*k)
        if(rnd()<.3)box(light,i+u,floor-d+v,k*3,k*1.4)
      i+=b+rnd()*9*k
    }
  }
  box(gradient(floor,h,'#363161','#130e26','#080818'),0,floor,w,h-floor)
  c.strokeStyle='#b7b4ff2e';c.lineWidth=1;c.beginPath()
  for(let i=-25;i<26;i++){c.moveTo(x+i*39*k,floor);c.lineTo(x+i*w*.28,h)}
  c.stroke()
  for(let i=0;i<20;i++) box('#afa2ff40',0,floor+3*k*i*i,w,1)
  box('#aeaaff',0,floor,w,k*2)
  c.translate(x-310*k,y-150*k);c.scale(k,k)
  }else{c.translate(10,6);c.scale(1,1)}
  const jet='#100e1c',metal=gradient(53,193,'#bec6ea','#46475c',jet,'#71748a')
  const p=(col,d)=>{c.fillStyle=col;c.fill(new Path2D(d))}
  const glow=col=>{c.shadowColor=col;c.shadowBlur=col?14*k:0}
  function bike(){
    for(const a of [99,521]){
      disc(jet,a,205,75,38);disc('#4f4d65',a,205,89,3)
      disc('#73697e',a,205,63,13)
      glow(color);disc(color,a,205,76,5);disc(color,a,205,53,6);glow()
      for(let i=0;i<20;i++)disc('#f4af7e',a+65*Math.cos(i*pi/10),205+65*Math.sin(i*pi/10),1.8)
    }
    p(jet,'M130 231L154 137L65 128L134 81L206 58L233 99L332 117L457 117L547 62L554 99L403 161L485 230L549 251L488 262L363 243L228 262L182 199L183 145L155 242Z')
    p(metal,'M83 119L164 81L206 60L235 98L384 131L539 77L392 179L252 244L188 202L182 141ZM362 218L502 246L537 252L488 253Z')
    p(color,'M74 125L203 99L295 125L155 138ZM200 141L340 161L233 234L199 202ZM391 137L556 62L512 99ZM222 250L371 232L342 250L232 257Z')
    p('#d97b40','M153 146H162L144 209H135ZM407 170L429 153L384 223L368 216Z')
    p(metal,'M122 222L138 190L155 193L146 225ZM390 156L455 114L531 92L458 139ZM441 234L526 238L537 251L499 245Z')
    for(const [a,b] of [[138,222],[515,244],[275,162]]){
      disc(jet,a,b,10);disc('#bc8159',a,b,7,2);disc('#686579',a,b,3)
    }
    c.font='italic 900 34px sans-serif';c.fillStyle=jet;c.fillText('07',225,188)
    p('#25223a','M228 40Q307 -21 380 75L437 130L324 188L404 223L330 216L284 179L351 119L283 83L307 122L187 115L209 96L264 89Z')
    p(metal,'M280 31Q332 15 396 108L359 103ZM217 101L273 95L299 114Z')
    disc(jet,239,48,43)
    p(metal,'M195 44Q217 -22 277 26L254 38ZM303 169L389 122L330 183Z')
    p(color,'M195 41L268 32L260 38L194 47ZM197 69L258 54L222 76ZM280 42L328 69L298 65ZM226 102L258 98L279 111Z')
    disc('#383548',259,52,10);disc(color,259,52,5)
    p(jet,'M192 115L201 103L233 107L233 117ZM349 210L405 223L377 225L330 218Z')
    p(color,'M305 172L366 137L320 172ZM357 221L400 225L368 228Z')
    glow('#aceaff');p('#fff','M64 127L139 120L86 133Z')
    glow('#ff185f');box('#ff1747',543,79,14,7);glow()
  }
  c.save();c.translate(0,484);c.scale(1,-.59);c.globalAlpha=.18;bike();c.restore()
  c.fillStyle='#020313bf';c.beginPath();c.ellipse(310,298,280,12,0,0,pi*2);c.fill()
  bike()
}

export class Fallback {
  constructor(root,color){
    const el=document.createElement('canvas')
    root.replaceChildren(el)
    this.c=el.getContext('2d',{alpha:false})
    this.shots=[]
    this.tags=new Float32Array(18);this.near=[]
    this.tactical=false
    this.tint(color);this.resize()
  }
  portrait(canvas,entry){
    canvas.width=640;canvas.height=320
    dock(canvas.getContext('2d'),640,320,colors[entry.color],true)
  }
  setQuality(q){this.quality=q;this.resize()}
  pick(m,x,y){return selectRider(m,this.near,x,y)}
  resize(){
    this.w=innerWidth;this.h=innerHeight
    this.scale=Math.min(devicePixelRatio,this.quality==='Low'?1:2)
    this.c.canvas.width=this.w*this.scale
    this.c.canvas.height=this.h*this.scale
    this.docked=false
  }
  tint(color){this.color=colors[color];this.docked=false}
  draw(f,dt,t){
    const {c,w,h,scale}=this
    c.setTransform(scale,0,0,scale,0,0)
    if(!f?.me){
      this.shots.length=0
      if(!this.docked){c.save();dock(c,w,h,this.color);c.restore();this.docked=true}
      return
    }
    this.docked=false
    if(f.pregame||f.result)this.shots.length=0
    for(const e of f.events||[])if(e.type==='shot')this.shots.push({shot:e,time:t})
    while(this.shots.length&&t-this.shots[0].time>=.32)this.shots.shift()
    const {me,size}=f, far=this.tactical||me.out, zoom=Math.min(w,h)/(me.out?size*2.15:far?Math.min(246,size*2):88)
    c.fillStyle='#180e23';c.fillRect(0,0,w,h)
    const dx=w/2-(me.out?0:me.x*zoom),dy=h/2-(me.out?0:me.z*zoom)
    c.save();c.translate(dx,dy);c.scale(zoom,zoom)
    c.fillStyle='#101127';c.fillRect(-size,-size,size*2,size*2)
    c.lineWidth=1/zoom;c.beginPath()
    for(let i=-size;i<size;i+=8){c.moveTo(i,-size);c.lineTo(i,size);c.moveTo(-size,i);c.lineTo(size,i)}
    c.strokeStyle='#282849';c.stroke()
    c.strokeStyle='#ff3956';c.lineWidth=1;c.strokeRect(-size,-size,2*size,2*size)
    const tones=['#fff','#23e3ff','#ff577b']
    if(f.objective){
      for(const zone of f.objective.zones){
        c.fillStyle=tones[zone.team]+(zone.team?'33':'3')
        c.strokeStyle=tones[zone.team];c.lineWidth=1
        c.beginPath();c.arc(zone.x,zone.z,zone.radius,0,2*pi);c.fill();c.stroke()
      }
      for(const flag of f.objective.flags){c.fillStyle=tones[flag.team];c.fillRect(flag.x-3,flag.z-3,6,6)}
    }
    const accent=['#ff9566','#88cfff','#ff7256'][f.map]||'#ff9566'
    for(const [x,z,width,depth] of f.obstacles||[]){
      const left=x-width/2,top=z-depth/2
      c.fillStyle='#3b395b';c.fillRect(left,top,width,depth)
      c.strokeStyle=accent;c.lineWidth=Math.max(.45,1.2/zoom);c.strokeRect(left,top,width,depth)
      c.strokeStyle='#bfc0e595';c.lineWidth=.32;c.setLineDash([1.5,1])
      c.strokeRect(left+1,top+1,width-2,depth-2);c.setLineDash([])
      c.fillStyle='#18182d'
      for(let i=-2;i<=2;i++)c.fillRect(x-2.1,z+i*.78,4.2,.42)
    }
    c.lineCap='round'
    for(const l of f.trails){
      const {x,z,x2,z2}=l
      if(!me.out&&(Math.abs(x+x2-2*me.x)>w/zoom+Math.abs(x-x2)+5||Math.abs(z+z2-2*me.z)>h/zoom+Math.abs(z-z2)+5))continue
      c.strokeStyle=colors[l.color];c.beginPath();c.moveTo(x,z);c.lineTo(x2,z2)
      c.globalAlpha=.22;c.lineWidth=Math.max(2.3,4/zoom);c.stroke()
      c.globalAlpha=1;c.lineWidth=Math.max(.71,1.7/zoom);c.stroke()
      if(l.id===me.id){
        c.strokeStyle='#fff';c.lineWidth=Math.max(.27,.85/zoom)
        c.setLineDash([1.8,1.1]);c.stroke();c.setLineDash([])
      }
    }
    for(const b of f.blocks||[]){
      const col=colors[b.color]
      c.globalAlpha=b.life<.19?.56+.4*Math.cos(26*t):1
      c.lineCap='square';c.lineWidth=Math.max(1.85,3/zoom);c.strokeStyle=col
      c.beginPath();c.moveTo(b.x,b.z);c.lineTo(b.x2,b.z2);c.stroke()
      c.lineCap='butt';c.strokeStyle='#15162d';c.lineWidth=Math.max(1.22,1.6/zoom)
      c.setLineDash([.81,.72]);c.stroke();c.setLineDash([])
    }
    c.globalAlpha=1;c.lineCap='round'
    if(f.aim!=null&&!me.dead){
      const a=f.aim*pi/2
      c.save();c.translate(me.x,me.z);c.rotate(a)
      c.strokeStyle='#ffffffcf';c.lineWidth=1.4/zoom;c.setLineDash([.8,.65])
      c.beginPath();c.moveTo(0,-3);c.lineTo(0,-22);c.stroke();c.setLineDash([])
      c.beginPath();c.arc(0,-22,6/zoom,0,2*pi);c.stroke();c.restore()
    }
    for(const {shot,time} of this.shots){
      for(const [x,z,x2,z2,hit] of shot.rays)
        tracer(c,shot.weapon,colors[shot.color],x,z,x2,z2,Math.max(1.4,3.8/zoom),t-time,hit)
    }
    c.restore()
    this.near.length=0
    let tagged=0
    for(const p of f.players){
      if(p.dead||p.out)continue
      const x=p.x*zoom+dx,y=p.z*zoom+dy
      if(x<-25||y<-25||x>w+25||y>h+25)continue
      c.save();c.translate(x,y)
      const col=colors[p.color]
      const ally=!!me.team&&p.team===me.team
      if(p!==me){
        // This is a top-down camera. The same two signals are placed on
        // the playing surface, respecting each rider's original paint.
        signalLight(c,ally,0,0,far?28:51)
        const offset=far?14:24
        this.near.push({p,x,y:y-offset,bodyY:y})
        const floor=x<w*.21?Math.max(78,h*.25):Math.max(61,h*.15)
        if(y-offset>floor+6){
          c.font='bold 11px Ox, sans-serif';c.textAlign='center';c.textBaseline='middle'
          let label=!far&&!this.hideNames&&y-offset>floor+22?p.name:''
          const width=label?Math.ceil(c.measureText(label).width)+14:12
          if(x<width*.5+4||x>w-width*.5-4)label=''
          for(let i=0;label&&i<tagged;i+=3){
            if(Math.abs(y-this.tags[i+1])<27&&Math.abs(x-this.tags[i])<(width+this.tags[i+2])*.5+5)label=''
          }
          this.tags[tagged++]=x;this.tags[tagged++]=y;this.tags[tagged++]=label?width:12
          riderTag(c,ally,col,0,-offset,label,width,true)
        }
      }
      if(p===me||p.shield>0){
        c.strokeStyle=p.shield>0?'#37ecff':'#fff9';c.lineWidth=1.5
        c.beginPath();c.arc(0,0,far?12:19,0,2*pi);c.stroke()
      }
      c.rotate(p.dir*pi/2)
      const s=far?.6:1
      c.scale(s,s)
      if(p.boost>0){
        c.fillStyle=col;c.beginPath();c.moveTo(-5,5);c.lineTo(0,32+3*Math.cos(22*t));c.lineTo(5,5);c.fill()
      }
      c.beginPath();c.moveTo(0,-15);c.lineTo(-9,9);c.lineTo(0,5);c.lineTo(9,9);c.closePath()
      if(p!==me){c.strokeStyle=ally?'#fff':'#ff3141';c.lineWidth=4;c.stroke()}
      c.strokeStyle=p===me?'white':'#120f25';c.lineWidth=2;c.fillStyle=col;c.fill();c.stroke()
      c.restore()
    }
  }
}
