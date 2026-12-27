import {bearing,wrap,dx,dz} from './heading.js'
import {covers,guns} from './ground.js'
const half=Math.PI/2,clamp=(n,a,b)=>Math.max(a,Math.min(b,n))

// Only choose silhouettes visible from the eye. A blind shot at a panel
// still follows the touched ray. The arena decides what the round penetrates.
export function visible(f,p){
  const m=f.me,x=p.x-m.x,z=p.z-m.z
  const plan=covers(f.map)
  for(let i=0;i<plan.length;i++){
    const [cx,cz,w,d,,mat]=plan[i]
    if(mat==='glass'||f.broken.includes(i))continue
    const a=p.x+m.x-2*cx,b=p.z+m.z-2*cz
    if(Math.abs(a)<=w+Math.abs(x)&&Math.abs(b)<=d+Math.abs(z)&&Math.abs(a*z-b*x)<=w*Math.abs(z)+d*Math.abs(x))return false
  }
  return true
}
export function screenShot(f,x,y,w,h,fov){
  const m=f.me,unit=h/(2*Math.tan(fov*Math.PI/360))
  const sn=dx(m.dir),cs=-dz(m.dir),sp=Math.sin(f.pitch),cp=Math.cos(f.pitch)
  let winner=Infinity,result
  for(const p of f.players){
    if(p.id===m.id||p.dead||m.team&&m.team===p.team)continue
    const rx=p.x-m.x,rz=p.z-m.z
    const front=rx*sn-rz*cs,side=rx*cs+rz*sn
    if(front<=.05)continue
    const screenY=dy=>h/2-unit*(dy*cp-front*sp)/(front*cp+dy*sp)
    const head=screenY(.27),feet=screenY(-1.51)
    const px=w/2+unit*side/Math.max(.1,front*cp-.41*sp)
    const r=clamp(.48*unit/front+9,17,84)
    const misses=((x-px)/r)**2+((y-clamp(y,head,feet))/Math.max(r*.7,14))**2
    const score=misses+front*.0001
    if(misses>1||score>=winner||!visible(f,p))continue
    winner=score
    const high=y<head+(feet-head)*.125&&y>=head-4
    result={dir:bearing(rx,rz),pitch:Math.atan2(high?.185:-.43,Math.hypot(rx,rz)),id:p.id}
  }
  if(result)return result
  const ux=(x-w/2)/unit,uy=(h/2-y)/unit,forward=cp-uy*sp
  return {dir:wrap(m.dir+Math.atan2(ux,forward)/half),pitch:clamp(Math.atan2(sp+uy*cp,Math.hypot(ux,forward)),-.9,.9)}
}
export function footControls(game,profile,frame,camera,enabled,preview){
  const $=id=>document.getElementById(id),surface=$('scene'),v=game.view.stick,held=new Set()
  const signal=new AbortController(),on=(node,type,fn)=>node.addEventListener(type,fn,{signal:signal.signal})
  let drive,look,trigger,epoch,auto=false,stickX=0,stickY=0,last=0,previous='',frozen=false
  const pose=()=>frame()?.me
  function motion(){
    const right=stickX+Number(held.has('KeyD'))-Number(held.has('KeyA'))
    const up=-stickY+Number(held.has('KeyW'))-Number(held.has('KeyS'))
    const sn=dx(v.dir),cs=-dz(v.dir),speed=(v.zoom?.68:1)/Math.max(1,Math.hypot(right,up))
    v.x=(right*cs+up*sn)*speed;v.z=(right*sn-up*cs)*speed
  }
  let lastPress=false,nextKick=0
  function send(tap=false,load=0,swap=0,force=false){
    const now=performance.now()
    motion()
    if(!force&&now-last<54)return
    const fire=tap?2:trigger||auto||held.has('Space')?1:0
    const str=[Math.round(v.x*100),Math.round(v.z*100),Math.round(1000*v.dir),Math.round(v.pitch*1000),fire].join()
    if(!force&&str===previous&&!v.x&&!v.z&&!fire&&now-last<500)return
    previous=str;last=now
    const m=pose()
    // Preview the first trigger pull. Sustained fire, impacts and damage
    // only use the authoritative events. Never advance the ammo here.
    if((tap||fire&&!lastPress)&&active()&&!m.reload&&m.ammo&&m.cooldown<=0&&now>=nextKick){
      nextKick=now+guns[m.weapon].delay*1000
      preview?.(m.weapon,now*.001)
    }
    lastPress=fire===1
    game.groundInput(fire,load,swap)
  }
  function active(){return enabled()&&frame()?.phase==='live'&&!pose()?.dead}
  function clear(){
    held.clear();drive=look=trigger=null;stickX=stickY=0;auto=v.zoom=false
    $('spaceStick').hidden=true
    $('scopeKey').setAttribute('aria-pressed','false')
    $('shootKey').classList.remove('held')
    if(!game.closed&&game.view.id)send(false,0,0,true)
  }
  function zoom(){
    if(!active())return
    v.zoom=!v.zoom
    $('scopeKey').setAttribute('aria-pressed',!!v.zoom)
    send(false,0,0,true)
  }
  function action(k){
    if(!active())return
    if(k==='aim')zoom()
    else send(false,+(k==='reload'),+(k==='swap'),true)
  }
  function rotate(mx,my,mouse=false){
    const scale=(profile.lookSpeed||1)*(v.zoom?(pose()?.weapon===3?.26:.59):1)
    const gain=(mouse?.0023:2.65/Math.max(300,innerHeight))*scale
    v.dir=wrap(v.dir+mx*gain/half)
    v.pitch=clamp(v.pitch-my*gain*.71,-.9,.9)
  }
  function aim(x,y){
    const f=frame(),c=camera()
    if(!c){
      const k=Math.min(innerWidth,innerHeight)/(v.zoom?32:69)
      v.dir=bearing(x-innerWidth/2,y-innerHeight/2)
      v.pitch=0
      let best=21
      for(const p of f.players){
        if(p===f.me||p.dead||p.team&&p.team===f.me.team||!visible(f,p))continue
        const gap=Math.hypot((p.x-f.me.x)*k+innerWidth/2-x,(p.z-f.me.z)*k+innerHeight/2-y)
        if(gap<best){best=gap;v.dir=bearing(p.x-f.me.x,p.z-f.me.z)}
      }
      return best<21
    }
    const ray=screenShot(f,x,y,innerWidth,innerHeight,c.fov)
    v.dir=ray.dir;v.pitch=ray.pitch
    return !!ray.id
  }
  function place(p,e){
    const x=e.clientX-p.x,y=e.clientY-p.y,len=Math.hypot(x,y),k=len<4?0:1/Math.max(37,len)
    stickX=x*k;stickY=y*k
    const el=$('spaceStick')
    el.hidden=false;el.style.left=p.x+'px';el.style.top=p.y+'px'
    el.firstElementChild.style.transform='translate('+stickX*36+'px,'+stickY*36+'px)'
    send()
  }
  function begin(e,button=false){
    if(!active())return
    if(!$('pings').hidden){$('pings').hidden=true;return}
    const mouse=e.pointerType==='mouse',locked=document.pointerLockElement===surface
    if(mouse&&e.button===2){zoom();return}
    if(e.button>0)return
    e.preventDefault()
    try{e.currentTarget.setPointerCapture(e.pointerId)}catch{}
    const x=e.clientX,y=e.clientY
    const p={id:e.pointerId,x,y,ox:x,oy:y,time:performance.now(),mouse}
    const pad=$('spaceBase').getBoundingClientRect()
    const cx=pad.x+pad.width/2,cy=pad.y+pad.height/2
    const onPad=!mouse&&!button&&Math.hypot(x-cx,y-cy)<=pad.width*.62
    if(button||locked){
      trigger=p;send(false,0,0,true);$('shootKey').classList.add('held');return
    }
    if(onPad&&!drive){
      drive=p;p.x=cx;p.y=cy;place(p,e);return
    }
    if(look)return
    look=p
    const oldDir=v.dir,oldPitch=v.pitch
    const target=aim(x,y)
    if(mouse||target){
      p.fired=auto=true
      send(false,0,0,true)
    }else{
      v.dir=oldDir;v.pitch=oldPitch
      p.walk=x<innerWidth*.42&&!drive
    }
  }
  function move(e){
    if(!active())return
    if(document.pointerLockElement===surface){rotate(e.movementX,e.movementY,true);return}
    if(drive?.id===e.pointerId){place(drive,e);return}
    const p=look?.id===e.pointerId?look:trigger?.id===e.pointerId?trigger:null
    if(!p)return
    if(!p.drag&&Math.hypot(e.clientX-p.ox,e.clientY-p.oy)<5)return
    p.drag=true
    if(p.walk&&!drive){drive=p;look=null;place(drive,e);return}
    if(!camera()&&p.fired)aim(e.clientX,e.clientY)
    else rotate(e.clientX-p.x,e.clientY-p.y,p.mouse)
    p.x=e.clientX;p.y=e.clientY
  }
  function end(e){
    if(drive?.id===e.pointerId){drive=null;stickX=stickY=0;$('spaceStick').hidden=true}
    else if(trigger?.id===e.pointerId){trigger=null;$('shootKey').classList.remove('held')}
    else if(look?.id===e.pointerId){
      const p=look;look=null;auto=false
      if(!p.drag&&!p.fired&&e.type==='pointerup'&&active()){
        aim(e.clientX,e.clientY);send(true,0,0,true);return
      }
    }else return
    send(false,0,0,true)
  }
  for(const el of [surface,$('shootKey')]){
    on(el,'pointerdown',e=>begin(e,el!==surface))
    on(el,'pointermove',move)
    for(const type of ['pointerup','pointercancel','lostpointercapture'])on(el,type,end)
  }
  // Safari can suppress the emulated click while the other thumb is down.
  for(const [key,fn] of [['scopeKey',zoom],['reloadKey',()=>action('reload')],['swapKey',()=>action('swap')]]){
    on($(key),'pointerdown',e=>{if(!e.button){e.preventDefault();fn()}})
    on($(key),'click',e=>{if(!e.detail)fn()})
  }
  on($('lockKey'),'click',()=>{try{surface.requestPointerLock()?.catch(()=>{})}catch{}})
  on(document,'pointerlockchange',()=>{clear();$('lockKey').hidden=!!document.pointerLockElement||!surface.requestPointerLock||navigator.maxTouchPoints>0})
  on(window,'blur',clear)
  on(document,'visibilitychange',clear)
  on(document,'keyup',e=>{if(held.delete(e.code))send(false,0,0,true)})
  on(document,'keydown',e=>{
    if(!active()||e.altKey||e.ctrlKey||e.metaKey||e.repeat)return
    if(['KeyA','KeyW','KeyD','KeyS','Space'].includes(e.code)){
      held.add(e.code);send(false,0,0,true);e.preventDefault()
    }else if(e.code==='KeyR')action('reload')
    else if(['Digit1','Digit2','KeyX'].includes(e.code))action('swap')
    else if(e.code==='KeyC')zoom()
    else if(e.code==='KeyL')$('lockKey').click()
  })
  function update(){
    if(epoch!==game.view.epoch){
      epoch=game.view.epoch;nextKick=0;clear()
    }
    if(!active()){
      if(document.pointerLockElement&&!enabled())document.exitPointerLock()
      if(!frozen){clear();frozen=true}
      return
    }
    frozen=false
    if(look&&!look.walk&&!look.drag&&!look.fired&&performance.now()-look.time>140){
      aim(look.x,look.y)
      look.fired=auto=true
    }
    send()
  }
  const timer=setInterval(update,64)
  return {update,clear,close(){
    clearInterval(timer);signal.abort();clear()
    if(document.pointerLockElement===surface)document.exitPointerLock()
  }}
}
