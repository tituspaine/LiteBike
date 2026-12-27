// A bounded tactical replay. Capture only positions, map geometry and
// confirmed game events. No DOM, chat, identity, sound or device recording.
import {covers} from './ground.js'
import {dx,dz} from './heading.js'
const ink=['#c2ff36','#ff53b3','#6ae0ff','#ba9bff','#ff8470','#f8cb6a']
export function tape(){
  let last=-10,ring=[],best=null,weight=-1,tail=0
  function capture(f,t){
    const me=f.me,own=me.id
    let label='',score=0,hero=own,target=0
    const rays=[],blasts=[]
    for(const e of f.events){
      if(e.type==='shot'){
        if(e.rays)for(const a of e.rays)rays.push(a.slice(0,4))
        else rays.push([e.x,e.z,e.x2,e.z2])
      }
      if(e.type==='explode')blasts.push([e.x,e.z,e.kind])
      let points=0,what='',who=0,other=0
      if(e.type==='ko'||e.type==='crash'&&e.killer){
        who=e.killer||e.id;other=e.victim||e.id
        what=e.kind==='mine'?'TRIP MINE':e.kind==='frag'?'FRAG GRENADE':e.head?'HEADSHOT':e.trail||e.cause==='wall'?'TRAIL TAKEDOWN':'TAKEDOWN'
        points=(who===own?9:other===own?4:2)+(e.head?2:0)
      }else if(e.type==='relay'&&['delivery','intercept','charge','assist'].includes(e.kind)){
        who=e.id;what=e.kind.toUpperCase()
        points=(who===own?13:5)+(e.kind==='delivery'?1:0)
      }else if(e.id===own&&(e.type==='breach'||e.type==='shot'&&e.impacts?.some(i=>i.broke))){
        who=e.id;what='BREACH';points=6
      }
      if(points>score){score=points;label=what;hero=who;target=other}
    }
    if(t-last<.083&&!score&&!rays.length&&!blasts.length)return
    last=t
    // Sample distant action less often. Cap any trail geometry independent of age.
    const tracks=[]
    if(f.relay)for(const a of f.relay.trails)tracks.push([a.color,a.points.slice(-120)])
    else if(f.trails){
      const start=Math.max(0,f.trails.length-120)
      for(let i=start;i<f.trails.length;i++){
        const p=f.trails[i];tracks.push([p.color,[p.x,p.z,p.x2,p.z2]])
      }
    }
    const snap={t,players:f.players.map(p=>[p.id,p.x,p.z,p.dir,p.color,p.dead||p.out,p.bike??!f.phase]),rays,blasts,
      devices:f.devices?.map(d=>[d.x,d.z,d.kind,d.armed])||[],
      clouds:f.clouds?.map(d=>[d.x,d.z,d.r])||[],
      tracks,core:f.relay?[f.relay.core.x,f.relay.core.z]:null,broken:f.broken?.slice()||[]}
    ring.push(snap)
    while(ring.length>60||ring[0].t<t-3.35)ring.shift()
    if(score&&score>=weight){
      weight=score
      const actor=f.players.find(q=>q.id===hero)||me
      const subject=f.players.find(q=>q.id===target)||actor
      best={frames:ring.slice(),t,label,hero,target,own,size:f.size||32,x:subject.x,z:subject.z,
        walls:f.phase?covers(f.map):f.obstacles||[],zoom:f.phase?38:87}
      tail=t+.64
    }else if(best&&t<tail)best.frames.push(snap)
  }
  return {capture,get clip(){return best}}
}
function rounded(c,x,y,r){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
function draw(c,clip,elapsed){
  const {frames,t,hero,target,own,zoom,label,walls}=clip,first=frames[0].t
  const now=Math.min(frames.at(-1).t,first+elapsed*.76)
  let j=0
  while(j<frames.length-1&&frames[j+1].t<=now)j++
  const f=frames[j],next=frames[j+1]||f,u=Math.min(1,(now-f.t)/Math.max(.001,next.t-f.t))
  const actor=f.players.find(p=>p[0]===hero)||f.players[0]
  const k=480/zoom,cx=actor[1]*.38+clip.x*.62,cy=actor[2]*.38+clip.z*.62
  c.fillStyle='#080e18';c.fillRect(0,0,960,480)
  c.save();c.translate(480-cx*k,240-cy*k);c.scale(k,k)
  const s=clip.size
  c.fillStyle='#162134';c.fillRect(-s,-s,2*s,2*s)
  c.lineWidth=1/k;c.strokeStyle='#bedbff1b';c.beginPath()
  for(let i=-s;i<=s;i+=5){c.moveTo(i,-s);c.lineTo(i,s);c.moveTo(-s,i);c.lineTo(s,i)}
  c.stroke()
  walls.forEach(([x,z,w,d,,mat],i)=>{
    if(f.broken.includes(i))return
    c.fillStyle=mat==='glass'?'#5acee9':mat==='panel'?'#ce672b':'#415166'
    c.fillRect(x-w/2,z-d/2,w,d)
    c.fillStyle='#ffffff26';c.fillRect(x-w/2,z-d/2,w,2/k)
  })
  for(const [color,a] of f.tracks){
    c.beginPath();c.strokeStyle=ink[color];c.lineWidth=2.5/k
    for(let i=0;i<a.length;i+=2)c.lineTo(a[i],a[i+1])
    c.stroke()
  }
  for(const [id,x,z,dir,color,dead,bike] of f.players){
    if(dead&&id!==target)continue
    const p=next.players.find(a=>a[0]===id)
    const a=p&&!dead&&!p[5]?u:0
    c.save();c.translate(x+(p?p[1]-x:0)*a,z+(p?p[2]-z:0)*a);c.scale(1/k,1/k)
    c.fillStyle=dead?'#ff8355':ink[color]
    if(id===hero||id===own){c.strokeStyle=id===own?'#fff':'#ffe289';c.lineWidth=2;c.beginPath();c.arc(0,0,17,0,Math.PI*2);c.stroke()}
    if(bike){
      c.beginPath();c.rotate(dir*Math.PI/2);c.moveTo(0,-14);c.lineTo(10,10);c.lineTo(0,5);c.lineTo(-10,10);c.fill()
    }else{
      rounded(c,0,0,8);c.strokeStyle='#fff';c.lineWidth=3;c.beginPath();c.moveTo(0,0);c.lineTo(dx(dir)*15,dz(dir)*15);c.stroke()
    }
    c.restore()
  }
  if(f.core){c.fillStyle='#ffc166';rounded(c,...f.core,8/k)}
  for(const [x,z,r] of f.clouds){c.fillStyle='#99b0cdc4';rounded(c,x,z,r)}
  for(const [x,z,kind,armed] of f.devices){
    c.fillStyle=kind==='smoke'?'#85e2ff':armed?'#ff4c4c':'#ffbc56'
    rounded(c,x,z,6/k)
    if(armed){c.lineWidth=1/k;c.strokeStyle='#ff6359a3';c.beginPath();c.arc(x,z,3,0,Math.PI*2);c.stroke()}
  }
  for(let i=j;i>=0&&frames[i].t>now-.42;i--)for(const [x,z,kind] of frames[i].blasts){
    const u=(now-frames[i].t)/.42
    c.lineWidth=(1-u)*6/k;c.strokeStyle=kind==='smoke'?'#96cdf7':'#ff8741'
    c.beginPath();c.arc(x,z,Math.sqrt(u)*(kind==='mine'?4.8:kind==='frag'?6:3),0,Math.PI*2);c.stroke()
  }
  for(let i=j;i>=0&&frames[i].t>now-.15;i--)for(const [x,z,xx,zz] of frames[i].rays){
    c.beginPath();c.lineWidth=3/k;c.strokeStyle='#ffe2a5';c.moveTo(x,z);c.lineTo(xx,zz);c.stroke()
  }
  if(now>=t){c.strokeStyle='#ffae69';c.lineWidth=4/k;c.beginPath();c.arc(clip.x,clip.z,(19+65*(now-t))/k,0,Math.PI*2);c.stroke()}
  c.restore()
  c.fillStyle='#050914e5';c.fillRect(0,0,960,54);c.fillRect(0,430,960,50)
  c.fillStyle='#ffae69';c.font='italic 800 28px Ox, sans-serif';c.fillText('BIKER LITE',24,37)
  c.textAlign='right';c.fillStyle='white';c.font='700 20px Ox, sans-serif';c.fillText('TACTICAL REPLAY   /   '+label,937,35)
  c.textAlign='left';c.font='700 18px Ox, sans-serif';c.fillText('WHITE RING   /   YOU',24,461)
  c.fillStyle='#ffae69';c.fillRect(0,475,960*Math.min(1,elapsed*.76/Math.max(.1,frames.at(-1).t-first)),5)
}
function download(blob,name){
  const a=document.createElement('a'),url=URL.createObjectURL(blob)
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
export function player(canvas,clip,save,share,status){
  let start=performance.now(),raf,rec,closed=false,handle
  const c=canvas.getContext('2d')
  const duration=(clip.frames.at(-1).t-clip.frames[0].t)/.76+.8
  const play=ms=>{
    if(closed)return
    draw(c,clip,((ms-start)/1000)%duration)
    raf=requestAnimationFrame(play)
  }
  play(start)
  const ready=(blob,name)=>{
    if(!blob||closed)return
    handle=new File([blob],name,{type:blob.type})
    save.disabled=false;save.textContent='Save replay'
    share.hidden=!navigator.canShare?.({files:[handle]})
    status.textContent='Ready to save on this device.'
  }
  const still=()=>{
    draw(c,clip,(clip.t-clip.frames[0].t)/.76+.05)
    canvas.toBlob(blob=>ready(blob,'Biker-Lite-highlight.png'))
    status.textContent='Preparing a still highlight.'
  }
  share.onclick=async()=>{try{await navigator.share({files:[handle],title:'Biker Lite'})}catch(e){if(e.name!=='AbortError')status.textContent='Use Save to keep the file.'}}
  save.onclick=()=>{
    if(handle){download(handle,handle.name);return}
    save.disabled=true
    try{
      const type=['video/mp4','video/webm;codecs=vp8','video/webm'].find(v=>MediaRecorder.isTypeSupported(v))
      if(!type||!canvas.captureStream)return still()
      const chunks=[],stream=canvas.captureStream(24)
      rec=new MediaRecorder(stream,{mimeType:type})
      rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
      rec.onstop=()=>{
        stream.getTracks().forEach(t=>t.stop())
        if(closed)return
        if(chunks.length)ready(new Blob(chunks,{type:type.split(';')[0]}),type.startsWith('video/mp4')?'Biker-Lite.mp4':'Biker-Lite.webm')
        else still()
      }
      start=performance.now();draw(c,clip,0)
      rec.start()
      setTimeout(()=>{if(rec.state==='recording')rec.stop()},duration*1000)
      status.textContent='Preparing silent video…'
    }catch{still()}
  }
  return ()=>{closed=true;cancelAnimationFrame(raf);if(rec?.state==='recording')rec.stop()}
}
