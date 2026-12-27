// Reproducible bot pressure probe. Run node test/bot-pressure.mjs [samples=120].
// This simulates a pilot who moves but never fires. It is a stress case,
// not a forecast of human scores. Each seed gets the same map and paint
// on both builds. Count all deaths, including collisions with the arena.
import assert from 'node:assert/strict'
import {Ground,isGround} from '../src/ground.js'
import {World} from '../src/sim.js'

const samples=Number(process.argv[2]||120)
assert.ok(Number.isSafeInteger(samples)&&samples>0)

function move(w,p,trial,frame){
  if(w.ground){
    if(!p.hp)return
    const angle=Math.atan2(-p.x,p.z)+.6*Math.sin(w.tick*.028+trial)
    let x=Math.sin(angle),z=-Math.cos(angle)
    if(w.relay){
      x=Math.max(-1,Math.min(1,((angle/(Math.PI/2)-p.dir+6)%4-2)*2))
      z=0
    }else if(Math.hypot(p.x,p.z)<6){
      x=Math.sin(w.tick*.021)
      z=.7*Math.cos(w.tick*.021)
    }
    assert.ok(w.command(p,'I'+[frame+1,Math.round(x*64),Math.round(z*64),0,0,0].join(',')))
    return
  }
  if(w.result||!w.alive(p)||w.tick%Math.round(w.hz*.33))return
  const gap=(turn,range)=>w.ray(p.x,p.z,(p.dir+turn)%4,range,p.id)
  if(gap(0,w.hz)<.62*w.hz)w.command(p,gap(1,24)>gap(3,24)?1:-1)
  else if((w.tick+trial)%11===0)w.command(p,Math.sin(w.tick)>.3?1:-1)
}

function measure(mode){
  let deaths=0,early=0,all=0,stacked=0
  for(let i=0;i<samples;i++){
    let seed=(i+1)*31181
    Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
    const Simulation=isGround(mode)?Ground:World
    const w=new Simulation(mode,{map:i%3,pregame:false})
    w.populate()
    const pilot=w.addHuman('Probe',i%6,0,0,1)
    let life=0
    for(let n=0;n<60*w.hz&&(!w.ground||w.phase==='live');n++){
      move(w,pilot,i,n)
      if((w.ground?pilot.hp:w.alive(pilot))&&!w.result){
        life++
        let pressure=0
        for(const p of w.riders.values()){
          if(p.bot&&(w.ground?p.hp&&p.focus===pilot.id:w.alive(p)&&p.hunt===pilot.id))pressure++
        }
        if(pressure>1)stacked+=1/w.hz
      }else life=0
      w.step()
      const events=w.ground?w.events:w.changes.events
      for(const e of events){
        if(e.type!=='ko'&&e.type!=='crash')continue
        all++
        if((w.ground?e.victim:e.id)!==pilot.id)continue
        deaths++
        if(life<w.hz*4)early++
      }
      events.length=0
    }
  }
  const mean=n=>Number((n/samples).toFixed(3))
  return {mode,samples,deaths:mean(deaths),before4s:mean(early),allDeaths:mean(all),multiTargetSeconds:mean(stacked)}
}
const random=Math.random
try{
  console.table(['strike','outpost','solo','snipers','relay','war','multiplayer','easy'].map(measure))
}finally{Math.random=random}
