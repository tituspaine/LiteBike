import {guns,equipped} from './ground.js'
export const sites=['Meridian Dock','Frost Relay','Solar Forge']
export const battleModes=['outpost','strike','solo','snipers','relay']
export const playlists=['Hardpoint 3v3','Team clash','Free-for-all','Snipers only','Relay']
export const rules=['Hold the rotating beacon. First to 75 points.','3v3 • First team to 35 eliminations.','Six players. First to 20 eliminations.','3v3 • Atlas rifles only. First to 25.','Steal the core. Dock, charge it inside their station and ride home.']
export const loadouts=['Assault rifle','Submachine gun','Shotgun','Rail sniper','Sidearm']
const benefits=['Control medium lanes with rapid bursts.','Strafe through tight rooms at a high fire rate.','Clear a doorway with a close spread.','Punch through windows and light panels.']
export function armory(profile,save,mode,change,preview){
  const $=id=>document.getElementById(id),d=$('arsenal'),locked=mode==='snipers'
  let id=locked?3:profile.primary||0
  d.classList.add('spacesuit')
  const row=$('gunList')
  const mods=$('tuningList'),selections={...profile.magazines}
  mods.replaceChildren()
  $('hangar').hidden=true
  const refresh=()=>{
    const mod=locked?0:selections[id]||0
    const g=equipped(id,mod)
    Array.from(mods.children).forEach((b,i)=>b.setAttribute('aria-pressed',i===mod))
    Array.from(row.children).forEach((btn,i)=>btn.setAttribute('aria-pressed',i===id))
    $('gunStats').textContent=g.damage+' DMG   /   '+g.mag+' ROUNDS   /   '+g.range+' M   /   '+g.reload+' S RELOAD'
    $('gunHelp').textContent=(locked?'Atlas only. No sidearms. ':benefits[id]+' Talon sidearm included. ')+
      'Mastery  ·  '+(profile.mastery?.[id]||0)+' KOs'
    $('saveGear').textContent=locked?'READY':'EQUIP '+g.name.toUpperCase()
    preview(id)
  }
  row.replaceChildren()
  for(let i=0;i<4;i++){
    const btn=document.createElement('button')
    btn.className='gearPart';btn.textContent=guns[i].name
    const sub=document.createElement('small')
    sub.textContent=loadouts[i]
    btn.append(sub)
    btn.disabled=locked&&i!==3
    btn.onclick=()=>{id=i;refresh()}
    row.append(btn)
  }
  if(!locked)['Standard','Fast reload','Extended mag'].forEach((title,i)=>{
    const b=document.createElement('button')
    b.className='gearPart';b.textContent=title
    b.onclick=()=>{selections[id]=i;refresh()}
    mods.append(b)
  })
  $('saveGear').disabled=false
  $('saveGear').onclick=()=>{if(!locked){profile.primary=id;profile.magazines=selections}
    save();d.close()}
  $('closeGear').onclick=()=>d.close()
  d.addEventListener('close',()=>{
    d.classList.remove('spacesuit');$('hangar').hidden=false;preview(null);change()
  },{once:true})
  refresh();d.showModal()
}
