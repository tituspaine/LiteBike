// The client requests a kit index. It cannot set current ammo or health.
export function respawnKit(p,mode,action){
  if(p.hp||p.bot||mode==='snipers'||mode==='range'||!Number.isInteger(action)||action<10||action>21)return false
  p.primary=Math.floor((action-10)/3)
  p.mod=(action-10)%3
  return true
}
