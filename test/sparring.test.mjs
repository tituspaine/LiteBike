import test from 'node:test'
import assert from 'node:assert/strict'
import {Ground,isGround} from '../src/ground.js'
import {World} from '../src/sim.js'
import {Game} from '../src/net.js'
import {skillBand,bandHint} from '../src/sparring.js'

const bots=w=>[...w.riders.values()].filter(p=>p.bot)
const levels=w=>bots(w).map(p=>p.skill).sort()
const join=(w,team,band=0)=>w.addHuman(null,0,0,0,team,0,0,band)
const game=(mode,opts={})=>{
  const Simulation=isGround(mode)?Ground:World
  const w=new Simulation(mode,{...opts,map:0,private:true,pregame:false})
  w.populate()
  return w
}

test('default practice is novice-heavy in every playlist and explicitly Easy stays novice',()=>{
  for(const mode of ['multiplayer','ranked','easy','fast','hyper','war','ctf','hardpoint','frontline','outpost','strike','snipers','solo','relay']){
    const g=new Game({offline:true,mode})
    const bots=[...g.view.rows.values()].filter(p=>p.bot)
    assert.equal(bots.length,5)
    assert.ok(bots.every(p=>['novice','regular'].includes(p.skill)),mode)
    assert.ok(bots.filter(p=>p.skill==='novice').length>=3,mode)
    if(mode!=='easy')assert.ok(bots.some(p=>p.skill==='regular'))
    else assert.ok(bots.every(p=>p.skill==='novice'))
    assert.equal(g.localP.skill,undefined)
    const expert=new Game({offline:true,mode,skillRating:1400})
    assert.equal(levels(expert.local).includes('ace'),mode!=='easy')
    if(mode==='ranked')assert.equal(expert.localP.rating,1000)
  }
})

test('public bot mix adapts to the lower median of player skill hints, without changing ranked ratings',()=>{
  assert.deepEqual([null,Infinity,900,1000,1049,1050,1150,1250].map(skillBand),[0,0,0,0,0,1,2,3])
  assert.deepEqual(['1','2','3','4','-1','1000','ace','1.0',''].map(bandHint),[1,2,3,0,0,0,0,0,0])
  for(const mode of ['war','outpost','relay','ranked','solo']){
    const w=game(mode)
    const a=join(w,1,3)
    assert.ok(levels(w).includes('ace'))
    const b=join(w,2,0)
    assert.equal(levels(w).includes('ace'),false)
    if(mode==='ranked')assert.equal(a.rating,1000)
    w.leave(b);w.populate()
    assert.ok(levels(w).includes('ace'))
    const payload=JSON.stringify(w.packet(a.id))
    assert.equal(payload.includes('botBand'),false)
    assert.equal(payload.includes('skillRating'),false)
  }
})

test('explicit room rank selects mixed opponents and smaller rosters scale down cleanly',()=>{
  for(const mode of ['war','outpost','relay']){
    for(const [rank,wanted] of [['Bronze',['novice','novice','regular']],['Gold',['ace','novice','regular']],['Apex',['ace','ace','regular']]]){
      const w=game(mode,{botRank:rank})
      join(w,1,0);join(w,1,0)
      const opponent=bots(w).filter(p=>p.team===2).map(p=>p.skill).sort()
      assert.deepEqual(opponent,wanted)
      assert.equal(bots(w).filter(p=>p.team===1).length,1)
    }
    const duel=game(mode,{capacity:2})
    join(duel,1)
    assert.deepEqual(levels(duel),['novice'])
    assert.ok(join(duel,2))
    assert.deepEqual(levels(duel),[])
  }
  const range=game('range')
  join(range,1,3)
  assert.equal(bots(range)[0].skill,undefined)
})

test('novices take longer to aim, have less precision and hold fire less often on the ground',()=>{
  const random=Math.random
  try{
    Math.random=()=>.75
    const sample=[]
    for(const botRank of ['Silver','Gold','Apex']){
      const w=game('strike',{capacity:2,botRank})
      const hero=join(w,1),bot=bots(w)[0]
      Object.assign(hero,{x:-5,z:0,shieldEnd:0})
      Object.assign(bot,{x:5,z:0,shieldEnd:0})
      w.bot(bot)
      assert.equal(bot.focus,hero.id)
      sample.push({lock:bot.lock,aim:Math.abs(bot.aim-3),think:bot.nextThink})
      w.tick=100;w.bot(bot)
      assert.equal(bot.held,botRank!=='Silver')
    }
    for(const key of ['lock','think','aim'])assert.ok(sample[0][key]>sample[1][key]&&sample[1][key]>sample[2][key],key)
  }finally{Math.random=random}
})

test('novice bikes are slower to react and do not use the advanced intercept or boost',()=>{
  const random=Math.random
  try{
    Math.random=()=>.01
    const sample=[]
    for(const botRank of ['Silver','Gold','Apex']){
      const w=game('war',{capacity:2,botRank})
      const hero=join(w,1),bot=bots(w)[0]
      Object.assign(hero,{x:0,z:-50,dir:0,shieldEnd:0})
      Object.assign(bot,{x:0,z:10,dir:0,nextThink:0,shieldEnd:0,ready:0,queue:[]})
      w.tick=100
      w.driveBot(bot)
      assert.equal(bot.queue.some(([a])=>a===2),botRank!=='Silver')
      sample.push(bot.nextThink)
    }
    assert.ok(sample[0]>sample[1]&&sample[1]>sample[2])
  }finally{Math.random=random}
})
