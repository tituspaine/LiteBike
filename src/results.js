import {drawHighlight} from './highlight.js'
import {COLORS} from './render.js'
import {BREAK,PODIUM} from './sim.js'

const $=id=>document.getElementById(id)
const el=(type,cls,label)=>{
  const n=document.createElement(type)
  n.className=cls
  if(label!=null)n.textContent=label
  return n
}
const stamp=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
const victory=(r,m)=>r.id===m.id||!!(r.team&&r.team===m.team)
const name=(p,m)=>p.id===m.id?m.name:p.name
const wins=n=>n+' ROUND'+(n===1?'':'S')
const label=(k,d)=>k+' KO   /   '+d+' DOWN'
const light=(n,p)=>n.style.setProperty('--paint',COLORS[p.color])

function stand(list,me,display){
  const box=$('steps')
  box.replaceChildren()
  box.classList.toggle('duel',list.length===2)
  list.slice(0,3).forEach((p,i)=>{
    const slot=el('div','step place'+(i+1))
    light(slot,p)
    const art=el('canvas','medalBike')
    display.portrait(art,p)
    const data=el('div','podiumData')
    const marker=el('span','placeNumber','0'+(i+1))
    const words=el('div','riderMedal')
    const n=el('div','medalName',name(p,me))
    words.append(n,el('div','medalStats',label(p.matchKos,p.matchDeaths)))
    data.append(marker,words)
    if(i===0)slot.append(el('span','mvpTag','MVP'))
    slot.append(art,data)
    box.append(slot)
  })
}
function recap(list,me,teamNames){
  const ranked=[...list].sort((a,b)=>b.kos-a.kos||a.deaths-b.deaths||b.matchKos-a.matchKos)
  const best=ranked[0]
  if(!best)return
  light($('aces'),best)
  $('awardLabel').textContent=best.kos?'MOST KOs':'FEWEST CRASHES'
  $('roundAce').textContent=name(best,me)
  $('roundLine').textContent=label(best.kos,best.deaths)
  const table=$('heatTable')
  table.replaceChildren()
  table.classList.toggle('duel',list.length===2)
  const row=(cls,items)=>{
    const n=el('div',cls)
    for(const value of items)n.append(el('span','',value))
    table.append(n)
    return n
  }
  row('sheetHead',['RIDER','KO','DOWN',me.team?'TEAM':'WINS'])
  for(const p of ranked.slice(0,6)){
    const n=row('sheetRider'+(p.id===me.id?' mine':''),[name(p,me),p.kos,p.deaths,p.team?teamNames[p.team]:p.roundWins])
    light(n,p)
  }
}
export function makeResults({teamNames,motor}){
  const hud=$('hud'),box=$('results')
  let key='',start=0,film=null,frameTime=0,beat=-1
  function close(){
    if(!key)return
    key='';film=null;box.hidden=true
    hud.classList.remove('finished')
    $('steps').replaceChildren()
    $('killCam').width=1
    motor.hold(false)
  }
  function enter(f,display,t,modeName,rewarded){
    const r=f.result,m=f.me,final=r.phase==='podium',list=r.standings||r.podium||[]
    const champ=list[0],won=victory(r,m),draw=!r.id&&!r.team
    start=t;beat=-1;film=null;frameTime=-1
    key=r.phase+'-'+r.round
    hud.classList.add('finished')
    hud.classList.remove('down')
    $('fade').hidden=$('return').hidden=true
    $('pings').hidden=true
    $('banner').textContent=''
    motor.hold(true)
    motor.fx(final?'podium':'round')
    box.classList.toggle('podium',final)
    box.hidden=false
    $('endCaption').textContent=final?'MATCH COMPLETE':'ROUND '+r.round+'  /  '+modeName.toUpperCase()
    const leader=(r.team?teamNames[r.team]:r.name||'').toUpperCase()
    $('verdict').textContent=draw?'DRAW':won?(final?'VICTORY':'ROUND WON'):leader+' WINS'
    $('verdict').classList.toggle('won',won)
    const rounds=f.roundWins||[0,0]
    const matchLead=[...list].sort((a,b)=>b.roundWins-a.roundWins||b.points-a.points||b.matchKos-a.matchKos)[0]
    const standing=matchLead?name(matchLead,m)+'  ·  '+wins(matchLead.roundWins):''
    $('series').textContent=m.team?'DAWN  '+rounds[0]+' – '+rounds[1]+'  DUSK':final?modeName.toUpperCase():'LEADER    '+standing
    const you=list.find(p=>p.id===m.id)
    const yours=you?'YOU   /   '+you.matchKos+' KO   ·   '+(meWins(you,f)):'SPECTATING'
    $('summaryLine').textContent=yours+(final&&rewarded?'   +100 CR':'')
    if(final){
      film=r.replay||null
      $('film').hidden=!film
      if(film){
        const other=film.roster?.find(p=>p[0]===film.victim)
        $('clipCaption').textContent=other?'KO  /  '+(other[0]===m.id?m.name:other[1]):''
        $('killCam').setAttribute('aria-label','Best knockout by '+name(champ,m))
      }
      box.classList.toggle('noClip',!film)
      stand(list,m,display)
    }else recap(list,m,teamNames)
  }
  function meWins(p,f){
    return p.team?wins(f.roundWins?.[p.team-1]||0):wins(p.roundWins)
  }
  function show(f,display,t,modeName,rewarded){
    const r=f.result,final=r.phase==='podium'
    if(key!==r.phase+'-'+r.round)enter(f,display,t,modeName,rewarded)
    const secs=Math.max(1,Math.ceil(f.restart))
    if(secs!==beat){
      if(secs<=3)motor.fx('tick')
      beat=secs
      $('upNext').textContent=(final?'NEXT MATCH':f.remaining<=f.restart?'RESULTS':'ROUND '+(r.round+1))+' IN '+secs+'s'
    }
    const left=Math.max(0,Math.ceil(f.remaining))
    if(!final){
      const actual='ROUND '+r.round+'   /   '+stamp(left)+' LEFT'
      if($('endCaption').textContent!==actual)$('endCaption').textContent=actual
    }
    $('nextBar').style.transform='scaleX('+Math.min(1,Math.max(0,f.restart/(final?PODIUM:BREAK)))+')'
    if(film && t-frameTime>=.031){
      frameTime=t
      drawHighlight($('killCam'),film,t-start)
    }
  }
  return {show,close,get active(){return !!key}}
}
