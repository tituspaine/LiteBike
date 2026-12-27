import {bearing,wrap} from "./heading.js"
import {startHold} from './boost-hold.js'

// Touch the wings for a zero-wait turn. Starting a gesture in the middle
// reserves it for swiping, so a boost never makes a second steering input.
export function bindSteering(surface,{enabled,swipeAnywhere,act,closePings,width=()=>innerWidth}){
  const points=new Map()
  let lastTap=null
  function begin(e){
    if(e.button>0||!enabled()||closePings())return
    const fraction=e.clientX/width()
    if(e.pointerType==='mouse'||!swipeAnywhere()&&(fraction<1/3||fraction>2/3)){
      act(fraction<.5?'left':'right')
      return
    }
    points.set(e.pointerId,{x:e.clientX,y:e.clientY})
    if(surface.hasPointerCapture?.(e.pointerId)===false){
      try{surface.setPointerCapture(e.pointerId)}catch{}
    }
  }
  function move(e,final){
    const start=points.get(e.pointerId)
    if(!start)return
    const dx=e.clientX-start.x,dy=e.clientY-start.y
    const across=Math.abs(dx)
    let action
    if(Math.abs(dy)>20&&Math.abs(dy)>across)action=dy<0?'boost':'block'
    else if(across>17&&across>=Math.abs(dy))action=dx<0?'left':'right'
    else if(final&&Math.abs(dy)<24){
      const now=e.timeStamp??performance.now()
      if(lastTap&&now-lastTap.at<=300&&Math.hypot(start.x-lastTap.x,start.y-lastTap.y)<56)action='fire'
      else lastTap={...start,at:now}
    }
    if(action)lastTap=null
    if(final||action)points.delete(e.pointerId)
    if(action&&enabled())act(action)
  }
  surface.onpointerdown=begin
  surface.onpointermove=e=>move(e,false)
  surface.onpointerup=e=>move(e,true)
  surface.onpointercancel=surface.onlostpointercapture=e=>points.delete(e.pointerId)
  return ()=>{points.clear();lastTap=null}
}

// Each thumb owns its pointer until release, including a drag across the
// midline. Start on a printed pad or place a floating stick anywhere else.
export function bindRiding(surface,fire,{enabled,swipeAnywhere,act,closePings,input,aimAt,stick,boostReady,
  reverse=()=>false,pads=()=>null,pick=()=>null,analog=()=>false,sensitivity=()=>1,width=()=>innerWidth,clock=()=>performance.now(),timers=globalThis}){
  const gestures={}
  const clearGestures=bindSteering(gestures,{enabled:()=>true,swipeAnywhere:()=>true,act,closePings:()=>false,width})
  const held=new Set()
  let drive,gun,lastKind='steer',lastValue=0,lastAt=-Infinity,sight=null
  // Sample both held controls even if the browser skips paints.
  // Run only during a hold. The regular frame path wins when it is fresh,
  // and Game.input still enforces cooldowns and pending acknowledgements.
  let timer=null,lastSample=-Infinity
  function releaseTimer(){
    if(timer!==null)timers.clearInterval(timer)
    timer=null
  }
  function watchHold(){
    if(timer!==null)return
    timer=timers.setInterval(()=>{
      const now=clock()
      if(now-lastSample>=28)update(now)
    },32)
  }
  function send(kind,value,now){
    if(kind===lastKind&&value===lastValue)return
    const neutral=kind==='steer'&&value===0
    if(!neutral&&kind===lastKind&&now-lastAt<44&&!(kind==='steer'&&lastValue===0))return
    if(input(kind,value)){lastKind=kind;lastValue=value;lastAt=now}
  }
  function place(p,x,y){
    const dx=x-p.cx,dy=y-p.cy,d=Math.hypot(dx,dy)
    const limit=39/Math.max(39,d)
    p.x=x;p.y=y;p.ax=dx*limit
    const live=d>=(p.angle==null?7:4)
    p.angle=live?bearing(dx,dy):null
    if(live)p.moved=true
    stick(p===drive?'steering':'aiming',p.cx,p.cy,live?dx*limit:0,live?dy*limit:0)
  }
  function shoot(p,now,released=false){
    // Defer a centre press by a few frames so a deliberate drag sends its
    // first round down the stick, never a stray forward round on touch-down.
    if(!p.active&&!released&&p.angle==null&&now-p.at<58)return
    p.active=true
    const target=p.moved?null:p.target
    const a=target?target.dir:(p.mouse||(!p.onBase&&!p.moved))?aimAt(p.x,p.y):
      p.angle==null?null:aimAt(null,null,p.angle)
    sight=a??'forward'
    if(a==null)input('fire')
    else input('aim',a,target?.color)
  }
  function update(now=clock()){
    if(!enabled()){
      if(timer!==null||drive||gun||held.size||lastKind!=='steer'||lastValue)clear()
      return
    }
    lastSample=now
    if(gun||held.has('KeyE')||drive&&boostReady&&!drive.boosted)watchHold()
    else releaseTimer()
    const keys=Number(held.has('KeyD'))-Number(held.has('KeyA'))
    if(!keys&&drive&&analog()){
      // Analog steering uses horizontal travel only. Small deflections
      // make fine course corrections, the rim turns at full speed.
      const v=drive.ax, magnitude=Math.min(1,Math.max(0,(Math.abs(v)-3.5)/34))
      const power=magnitude*(.58+.42*magnitude)*sensitivity()
      send('steer',Math.round(Math.sign(v)*Math.min(1,power)*100)/100||0,now)
    }else if(!keys&&drive?.angle!=null){
      // Anchor north at grab time so the chase camera can't feed its own
      // rotation back into the stick. Holding east settles at one heading.
      const value=Math.round(wrap(drive.north+drive.angle)*500)%2000/500
      send('heading',value,now)
    }else send('steer',keys,now)
    if(boostReady)startHold(drive,now,boostReady,boost)
    sight=null
    if(gun)shoot(gun,now)
    else if(held.has('KeyE')){sight='forward';input('fire')}
  }
  function boost(){return input('boostStart')}
  function releaseDrive(){
    const p=drive
    drive=null
    if(p?.boosted)input('boostStop')
  }
  function down(e,button=false){
    if(e.button>0||!enabled()||closePings())return
    const x=e.clientX,y=e.clientY,mouse=e.pointerType==='mouse'&&!button
    const isLeft=!button&&!mouse&&((x<width()*.5)!==!!reverse())
    const pad=isLeft&&pads(true)
    const inDrive=pad&&Math.hypot(x-pad.x,y-pad.y)<=pad.r+6
    const target=button||inDrive?null:pick(x,y)
    const left=isLeft&&!target&&!drive
    if(!left&&gun){
      if(target)input('aim',target.dir,target.color)
      return
    }
    const el=button?fire:surface
    if(e.pointerType==='touch'||button)e.preventDefault?.()
    if(left&&swipeAnywhere()){
      gestures.onpointerdown(e)
    }else{
      if(left?drive:gun)return
      const base=!mouse&&!button&&!target&&(left?pad:pads(false))
      const onBase=button||!!(base&&Math.hypot(x-base.x,y-base.y)<=base.r+6)
      const p={id:e.pointerId,x,y,mouse,target,at:clock(),active:button||mouse||!!target,
        cx:onBase&&base?base.x:x,cy:onBase&&base?base.y:y,onBase,angle:null}
      if(left){
        p.north=aimAt(null,null,0)??0
        drive=p
      }else gun=p
      if(!mouse)place(p,x,y)
      update()
    }
    try{el.setPointerCapture(e.pointerId)}catch{}
  }
  function move(e){
    if(!enabled())return
    const p=drive?.id===e.pointerId?drive:gun?.id===e.pointerId?gun:null
    if(!p){gestures.onpointermove(e);return}
    if(p.mouse){p.x=e.clientX;p.y=e.clientY;p.target=pick(p.x,p.y);return}
    place(p,e.clientX,e.clientY)
    update()
  }
  function end(e){
    const up=e.type==='pointerup'&&enabled()
    const p=drive?.id===e.pointerId?drive:gun?.id===e.pointerId?gun:null
    if(!p){
      if(up)gestures.onpointerup(e)
      else gestures.onpointercancel(e)
      return
    }
    const left=p===drive
    if(left){
      if(up&&analog()&&!p.moved&&!p.onBase&&clock()-p.at<260)input('aim',aimAt(p.x,p.y))
      releaseDrive()
    }
    else{
      if(up&&!p.active){
        place(p,e.clientX,e.clientY)
        shoot(p,clock(),true)
      }
      gun=null
    }
    stick(left?'steering':'aiming')
    update()
  }
  function clear(){
    releaseTimer();clearGestures();held.clear();releaseDrive();gun=sight=null
    if(lastKind!=='steer'||lastValue)input('steer',0)
    lastKind='steer';lastValue=0;lastAt=-Infinity
    stick('steering');stick('aiming')
  }
  for(const el of [surface,fire]){
    el.onpointerdown=e=>down(e,el===fire)
    el.onpointermove=move
    el.onpointerup=el.onpointercancel=el.onlostpointercapture=end
  }
  fire.onclick=e=>{if(!e.detail&&enabled())act('fire')}
  return {update,clear,get sight(){return sight},key(code,pressed){
    if(!['KeyA','KeyD','KeyE'].includes(code))return false
    if(pressed&&enabled())held.add(code)
    else held.delete(code)
    update()
    return true
  }}
}

// Safari can synthesize a page gesture even when two fingers land on
// different canvases or controls. Only take ownership of the game surface.
export function guardGestures(doc,surface,hud,playing){
  const stop=e=>{if(e.cancelable)e.preventDefault()}
  const options={capture:true,passive:false}
  for(const type of ['gesturestart','gesturechange','gestureend']){
    doc.addEventListener(type,e=>{
      if(playing()||surface.contains(e.target))stop(e)
    },options)
  }
  for(const type of ['touchstart','touchmove']){
    doc.addEventListener(type,e=>{
      if(e.touches.length<2)return
      if(playing()&&(surface.contains(e.target)||hud.contains(e.target)))stop(e)
      else if(surface.contains(e.target))stop(e)
    },options)
  }
  surface.addEventListener('touchend',e=>{if(playing())stop(e)},options)
  surface.addEventListener('dblclick',e=>{if(playing())stop(e)},options)
  surface.addEventListener('contextmenu',e=>{if(playing())stop(e)})
}
