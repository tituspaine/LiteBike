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
