// Orbit the entire vehicle in world coordinates. Keep the scene lights and
// skyline fixed. Vertical drag moves the camera, and pinch changes the lens.
const clamp=(v,min,max)=>Math.max(min,Math.min(v,max))
const $=id=>document.getElementById(id)
export class Turntable{
  constructor(reduced=false){
    this.yaw=0;this.pitch=.153;this.zoom=1
    this.spin=!reduced;this.last=0;this.pauseUntil=0;this.speed=0
    this.points=new Map();this.inspect=false;this.changed=true
  }
  pauseFor(ms){this.pauseUntil=performance.now()+ms;this.changed=true}
  step(time){
    const dt=this.last?clamp((time-this.last)*.001,0,.06):0
    this.last=time
    if(!this.points.size){
      if(this.spin&&time>this.pauseUntil){
        this.yaw+=dt*.217
      }else if(Math.abs(this.speed)>.008){
        this.yaw+=dt*this.speed
        this.speed*=Math.exp(-dt*6.9)
      }
    }
    this.changed=false
  }
  move(horizontal,vertical){
    this.yaw+=horizontal
    this.pitch=clamp(this.pitch+vertical,.045,1.17)
    this.pauseFor(4800)
  }
  reset(){
    this.pitch=.153;this.zoom=1;this.yaw=0;this.speed=0;this.pauseFor(1400)
  }
  setZoom(z){
    this.zoom=clamp(z,.82,2.25);this.pauseFor(5000)
  }
}
export function showroomControls(surface,get,enabled){
  function spinLabel(turn){
    $('autoSpin').textContent=turn.spin?'Pause spin':'Auto spin'
    $('autoSpin').setAttribute('aria-pressed',String(turn.spin))
  }
  function expand(open){
    const turn=get()
    if(!turn)return
    turn.inspect=open
    turn.speed=0;turn.points.clear()
    document.body.classList.toggle('inspecting',open)
    $('showcase').hidden=!open
    if(open)spinLabel(turn)
    else{turn.zoom=1;turn.pitch=.153}
    turn.changed=true
  }
  let moved=false
  const dist=turn=>{
    const [a,b]=turn.points.values()
    return Math.max(8,Math.hypot(b.x-a.x,b.y-a.y))
  }
  surface.addEventListener('pointerdown',e=>{
    const turn=get()
    if(!turn||!enabled()||e.button>0||turn.points.size>=2)return
    if(turn.points.size===0)moved=false
    else moved=true
    turn.speed=0
    turn.points.set(e.pointerId,{x:e.clientX,y:e.clientY,prev:e.timeStamp,travel:0})
    turn.pauseFor(4800)
    try{surface.setPointerCapture(e.pointerId)}catch{}
    surface.classList.add('dragging')
  })
  surface.addEventListener('pointermove',e=>{
    const turn=get(),p=turn?.points.get(e.pointerId)
    if(!p||!enabled())return
    const dx=e.clientX-p.x,dy=e.clientY-p.y
    const old=turn.points.size===2?dist(turn):0
    const dt=clamp((e.timeStamp-p.prev)*.001,.006,.07)
    p.x=e.clientX;p.y=e.clientY;p.prev=e.timeStamp
    p.travel+=Math.hypot(dx,dy)
    if(p.travel>4)moved=true
    if(old){
      if(!turn.inspect){
        turn.inspect=true;document.body.classList.add('inspecting');$('showcase').hidden=false
        spinLabel(turn)
      }
      turn.setZoom(turn.zoom*dist(turn)/old)
    }else if(moved){
      const angle=dx*5.9/Math.min(800,innerWidth*(turn.inspect?.86:.54))
      turn.move(angle,-dy*1.72/Math.min(750,innerHeight))
      turn.speed=clamp(angle/dt,-3.2,3.2)
    }
  })
  const finish=e=>{
    const turn=get(),p=turn?.points.get(e.pointerId)
    if(!p)return
    turn.points.delete(e.pointerId)
    if(e.timeStamp-p.prev>85||e.type!=='pointerup')turn.speed=0
    if(!turn.points.size){
      surface.classList.remove('dragging')
      if(enabled()&&!moved&&e.type==='pointerup'&&!turn.inspect)expand(true)
    }
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(type,finish)
  surface.addEventListener('wheel',e=>{
    const turn=get()
    if(!turn?.inspect||!enabled())return
    e.preventDefault()
    turn.setZoom(turn.zoom*Math.exp(-.0011*clamp(e.deltaY,-350,350)))
  },{passive:false})
  document.addEventListener('keydown',e=>{
    const turn=get()
    if(!enabled()||!turn?.inspect)return
    if(e.code==='Escape')expand(false)
    else if(e.code==='ArrowLeft'||e.code==='ArrowRight')turn.move(e.code==='ArrowLeft'?-.13:.13,0)
    else if(e.code==='ArrowUp'||e.code==='ArrowDown')turn.move(0,e.code==='ArrowUp'?.055:-.055)
    else return
    e.preventDefault()
  })
  $('viewBike').onclick=()=>expand(true)
  $('viewDone').onclick=()=>expand(false)
  $('autoSpin').onclick=()=>{
    const turn=get()
    turn.spin=!turn.spin;turn.speed=0;turn.pauseUntil=0;spinLabel(turn)
  }
  $('viewReset').onclick=()=>get().reset()
  $('nearer').onclick=()=>get().setZoom(get().zoom*1.18)
  $('farther').onclick=()=>get().setZoom(get().zoom/1.18)
  return ()=>{expand(false);surface.classList.remove('dragging')}
}
