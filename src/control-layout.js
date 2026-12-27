const $=id=>document.getElementById(id)
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
// Coordinates are normalized distances from the aiming hand's edge and top.
// Recompute safe bounds when Safari expands, collapses or rotates its bars.
export function controlLayout(profile,save,labels){
  const dialog=document.createElement('dialog')
  dialog.id='layoutEditor'
  dialog.innerHTML=`<div class="layoutHead"><b>Drag fire and scope</b><span>Space War  /  Relay</span></div>
    <button id="layoutFire">Fire</button><button id="layoutAim">Scope</button>
    <div class="layoutFoot"><button id="layoutBack">Cancel</button><button id="layoutReset">Reset</button><button id="layoutSave">Save</button></div>`
  document.body.append(dialog)
  let config
  function place(raw,preview=false){
    const w=innerWidth,h=innerHeight,key=clamp(.115*h,43,64)
    const side=profile.leftHand?'left':'right',vars=getComputedStyle(dialog)
    const edge=Math.max(14,.022*w,(parseFloat(vars.getPropertyValue('--safe-'+side))||0)+7)
    const bottom=Math.max(11,h*.03,parseFloat(vars.getPropertyValue('--safe-bottom'))||0)
    const low=Math.max(.335*h,70+key*.8)
    const high=h-bottom-1.92*key
    const xf=clamp((raw?.[0]||0)*w,edge+.9*key,Math.max(edge+.9*key,.235*w))
    const yf=clamp(raw?.[1]?h*raw[1]:high,low,high)
    const xa=clamp(raw?.[2]?w*raw[2]:xf+1.56*key,edge+.6*key,Math.max(.328*w,edge+2.34*key))
    let ya=clamp(raw?.[3]?h*raw[3]:high,low,high)
    let x=xa
    if(Math.hypot(x-xf,ya-yf)<1.38*key){
      const dy=Math.sqrt((1.4*key)**2-(x-xf)**2)
      if(yf-dy>=low||yf+dy<=high)ya=yf-dy>=low?yf-dy:yf+dy
      else x=xf+1.42*key
    }
    const target=preview?dialog:$('hud')
    target.classList.toggle('southpaw',!!profile.leftHand)
    for(const [name,value] of [['fire-x',xf],['fire-y',yf],['ads-x',x],['ads-y',ya]])target.style.setProperty('--'+name,value+'px')
    return [xf/w,yf/h,x/w,ya/h]
  }
  function apply(){
    place(profile.touchButtons)
    if(dialog.open)config=place(config,true)
  }
  for(const [id,index] of [['layoutFire',0],['layoutAim',2]]){
    const button=$(id)
    button.onpointerdown=e=>{e.preventDefault();button.setPointerCapture(e.pointerId)}
    button.onpointermove=e=>{
      if(!button.hasPointerCapture(e.pointerId))return
      config[index]=(profile.leftHand?e.clientX:innerWidth-e.clientX)/innerWidth
      config[index+1]=e.clientY/innerHeight
      config=place(config,true)
    }
  }
  $('layoutKey').onclick=()=>{dialog.showModal();config=place(profile.touchButtons,true)}
  $('layoutBack').onclick=()=>dialog.close()
  $('layoutReset').onclick=()=>{config=place(null,true)}
  $('layoutSave').onclick=()=>{profile.touchButtons=config;save();dialog.close();apply()}
  $('handed').onclick=()=>{profile.leftHand=!profile.leftHand;save();labels();apply()}
  $('tapAds').onclick=()=>{profile.hipFire=!profile.hipFire;save();labels()}
  apply()
  return {apply,close:()=>dialog.close()}
}
