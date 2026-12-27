// The account and garage own persistence. Mirror only what's on the home screen.
import {profile} from './profile.js'
export function setupHome(){
  const get=id=>document.getElementById(id)
  const card=get('riderCard')
  function refresh(){
    get('callsign').textContent=get('pilot').value || profile.name || 'Rider'
    get('homeWallet').textContent=(profile.credits||0).toLocaleString()+' CR'
    get('identity').style.setProperty('--level-progress',((profile.xp||0)%100)+'%')
  }
  get('identity').onclick=()=>card.showModal()
  get('closeCard').onclick=()=>card.close()
  card.addEventListener('close',refresh)
  get('profile').addEventListener('click',()=>card.close(),true)
  const sync=new MutationObserver(refresh)
  for(const id of ['profileXP','garageName'])sync.observe(get(id),{childList:true})
  refresh()
}
