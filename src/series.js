import {MAPS} from './prematch.js'
import {sites} from './space-kit.js'
import {ended,shorten,trade} from './afterplay.js'
import {skillBand} from './sparring.js'

const $=id=>document.getElementById(id)
const teams=['','Dawn','Dusk']
const put=(n,v)=>{if(n&&n.textContent!==v)n.textContent=v}
const press=(n,v)=>{if(n.getAttribute('aria-pressed')!==String(v))n.setAttribute('aria-pressed',String(v))}
export function seriesControls({notify,recap,getRating}){
  const toolbar=document.createElement('div')
  toolbar.id='matchActions'
  toolbar.hidden=true
  toolbar.innerHTML=`
    <button id="matchReady">Rematch</button>
    <button id="matchKeep">Stay together</button>
    <button id="matchSwap">Switch sides</button>
    <button id="matchMap">Pick map</button>
    <button id="matchRecap">Recap</button>`
  $('hud').append(toolbar)
  const ready=$('matchReady'),keep=$('matchKeep'),swap=$('matchSwap'),pick=$('matchMap')
  const info=document.createElement('div')
  info.id='matchContinue'
  $('finishHead').append(info)
  let active,game,choice=false,teamInfo
  function close(){
    if(!active)return
    toolbar.hidden=true
    active=game=teamInfo=null
    $('hud').classList.remove('matchDone')
    choice=false
    info.textContent=''
  }
  function send(command){
    if(!active)return
    const w=game.local
    if(w&&ended(w)){
      if(command==='YX'){
        const me=game.localP
        const bot=[...w.riders.values()].find(p=>p.bot&&p.team!==me.team)
        trade(w,me,bot)
      }
      shorten(w,1)
      return
    }
    if(game.ws?.readyState===1&&game.status==='live')game.ws.send(command)
    else notify('Reconnecting to the match…')
  }
  ready.onclick=()=>send('YR')
  keep.onclick=()=>send('YK')
  swap.onclick=()=>send('YX')
  $('matchRecap').onclick=()=>recap?.()
  pick.onclick=()=>{
    if(active&&teamInfo&&teamInfo.captain===active.me.id)send('Y'+(3-active.map-teamInfo.next))
  }
  function play(f,instance){
    const bike=!!f.result,final=bike?f.result.phase==='podium':f.phase==='end'
    if(!final||f.mode==='range'||!f.me){
      close()
      if(bike&&['hardpoint','frontline','ctf'].includes(f.mode))put($('series'),'DAWN  '+f.matchScores.join(' – ')+'  DUSK  ·  PTS')
      return
    }
    if(!active){
      $('hud').classList.add('matchDone')
      toolbar.hidden=false
    }
    active=f;game=instance
    if(getRating){
      const level=skillBand(getRating())
      if(level!==game.botBand){
        if(game.local)game.localP.botBand=game.botBand=level
        else if(game.ws?.readyState===1&&game.status==='live'){
          game.ws.send('YD'+level)
          game.botBand=level
        }
      }
    }
    const a=f.afterplay,me=f.me,id=me.id,set=teamInfo=a?.set
    const local=!!game.local,total=f.humans||1
    const voted=a?.ready?.includes(id)
    ready.disabled=!!voted
    put(ready,voted?'Ready '+a.ready.length+'/'+total:'Rematch'+(total>1?' '+(a?.ready?.length||0)+'/'+total:''))
    keep.hidden=local||a?.private||total<2
    if(!keep.hidden){
      put(keep,'Stay together '+(a?.keep?.length||0)+'/'+total)
      press(keep,!!a?.keep?.includes(id))
    }
    swap.hidden=!me.team||!!(set&&!set.complete)
    if(!swap.hidden){
      const want=!!a?.swap?.includes(id)
      press(swap,want)
      put(swap,want?a.paired.includes(id)?'Swap paired':'Swap pending':'Switch sides')
    }
    let details=''
    pick.hidden=!set||set.captain!==id
    if(set){
      const [dawn,dusk]=set.score
      const ending=dawn===dusk?'TIED':(dawn>dusk?'DAWN':'DUSK')+' WINS'
      const map=bike?MAPS[set.next].name:sites[set.next]
      details=(set.complete?'SERIES '+ending:'GAME '+set.game+' / 3')+'   ·   '+dawn+' – '+dusk
      const hint=!set.captain?'AI':set.captain===id?'YOUR':teams[set.pick].toUpperCase()
      details+='   ·   '+hint+' PICK  '+map.toUpperCase()
      if(!pick.hidden)put(pick,'Change map')
    }
    if(bike){
      const objective=['hardpoint','ctf','frontline'].includes(f.mode)
      if(objective)put($('series'),'DAWN  '+f.matchScores.join(' – ')+'  DUSK  ·  PTS')
      put(info,(details?details+'\n':'')+$('summaryLine').textContent+'\n'+$('upNext').textContent)
    }else if(details)put($('opCaption'),details)
    if(!choice&&a?.keep?.includes(id)&&a.keep.length===total&&total>1){
      choice=true;notify('Group held for the next match.')
    }
  }
  return {play,close}
}
