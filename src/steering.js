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

// Touch controls float under the fingers. The two pointer captures are
// independent, so releasing the gun never interrupts an arc (or vice versa).
export function bindRiding(surface,fire,{enabled,swipeAnywhere,act,closePings,input,aimAt,stick,
  width=()=>innerWidth,clock=()=>performance.now()}){
  const gestures={}
  const clearGestures=bindSteering(gestures,{enabled:()=>true,swipeAnywhere:()=>true,act,closePings:()=>false,width})
  const held=new Set()
  let drive,gun,sent=0,lastAt=-Infinity,sight=null
  function send(value,now){
    const n=Math.round(value*20)/20
    if(n===sent||n!==0&&sent!==0&&now-lastAt<43)return
    if(input('steer',n)){sent=n;lastAt=now}
  }
  function update(now=clock()){
    if(!enabled()){
      if(drive||gun||held.size||sent)clear()
      return
    }
    const keys=Number(held.has('KeyD'))-Number(held.has('KeyA'))
    send(keys||drive?.rate||0,now)
    sight=null
    if(gun?.active){
      const bearing=gun.mouse?aimAt(gun.x,gun.y):gun.angle==null?null:aimAt(null,null,gun.angle)
      sight=bearing??'forward'
      if(bearing==null)input('fire')
      else input('aim',bearing)
    }else if(held.has('KeyE')){
      sight='forward'
      input('fire')
    }
  }
  function down(e,button=false){
    if(e.button>0||!enabled()||closePings())return
    const x=e.clientX,y=e.clientY,r=x/width(),mouse=e.pointerType==='mouse'&&!button
    const el=button?fire:surface
    const p={id:e.pointerId,x,y,startX:x,startY:y,mouse,at:clock()}
    if(button||mouse||!swipeAnywhere()&&r>2/3){
      if(gun)return
      gun=p;gun.active=button||mouse
      update()
    }else if(!swipeAnywhere()&&r<1/3){
      if(drive)return
      drive=p
    }else gestures.onpointerdown(e)
    try{el.setPointerCapture(e.pointerId)}catch{}
    if(button)e.preventDefault()
  }
  function move(e){
    if(!enabled())return
    const p=drive?.id===e.pointerId?drive:gun?.id===e.pointerId?gun:null
    if(!p){gestures.onpointermove(e);return}
    p.x=e.clientX;p.y=e.clientY
    const x=p.x-p.startX,y=p.y-p.startY,d=Math.hypot(x,y)
    if(p.mouse)return
    if(!p.moved&&d<(p===drive?5:7))return
    p.moved=true
    if(p===drive){
      // A fine center range for tracing a curve and a fast outer edge
      // for evasive turns. Allow the neutral point to follow a long drag.
      if(Math.abs(x)>60)p.startX=p.x-60*Math.sign(x)
      const travel=Math.min(1,Math.max(0,(Math.abs(x)-2.5)/42))
      p.rate=Math.sign(x)*travel*(.62+.38*travel)
      stick('steering',p.startX,p.startY,p.rate*39,0)
    }else{
      p.active=true
      p.angle=d<6?null:Math.atan2(x,-y)*2/Math.PI
      const scale=39/Math.max(d,39)
      stick('aiming',p.startX,p.startY,x*scale,y*scale)
    }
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
    if(left)drive=null
    else gun=null
    stick(left?'steering':'aiming')
    if(up&&!p.moved&&!p.active&&clock()-p.at<440)act(left?'left':'right')
    update()
  }
  function clear(){
    clearGestures();held.clear();drive=gun=sight=null
    if(sent)input('steer',0)
    sent=0;lastAt=-Infinity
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
