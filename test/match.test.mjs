import test from 'node:test'
import assert from 'node:assert/strict'
import { World, MODES, LIVES, TEAM_LIVES, HEAT, BREAK, PODIUM, SOLO_TARGET, TEAM_TARGET } from '../src/sim.js'
import { View } from '../src/net.js'

const step=(w,n=1)=>{while (n-->0) w.step()}
const add=(w,x,z,dir,team=0)=>Object.assign(w.join(null,w.nextId%6,false,0,0,team),
  {x,z,x0:x,z0:z,dir,t0:0,shieldEnd:0})
const wire=(w,id)=>JSON.parse(JSON.stringify(w.packet(id)))

test('fifth solo KO closes a round, refreshes lives and walls, and consumes five match seconds',()=>{
  for(const mode of ['easy','multiplayer','fast','hyper','ranked']) {
    const w=new World(mode),v=new View(mode)
    const a=add(w,-3,0,1),b=add(w,0,5,0)
    a.kos=a.matchKos=SOLO_TARGET-1
    w.packet()
    v.apply(wire(w,a.id),0)
    step(w,4)
    assert.equal(w.result,null)
    w.step()
    v.apply(wire(w),w.tick*1000/w.hz)
    const f=v.frame(w.tick*1000/w.hz,'live',0)
    assert.equal(f.result.phase,'round')
    assert.equal(f.result.id,a.id)
    assert.equal(f.result.kos,5)
    assert.equal(f.result.replay,null)
    assert.equal(f.result.podium[0].kos,5)
    assert.equal(f.result.podium[0].roundWins,1)
    assert.equal(f.events.filter(e=>e.type==='winner').length,0)
    assert.equal(f.me.roundWins,1)
    assert.equal(f.me.matchKos,5)
    assert.equal(f.restart,5)
    assert.equal(f.round,1)
    assert.equal(w.roundEnd,HEAT*w.hz)
    step(w,BREAK*w.hz)
    v.apply(wire(w),w.tick*1000/w.hz)
    const next=v.frame(w.tick*1000/w.hz,'live',0)
    assert.equal(next.result,null)
    assert.equal(next.round,2)
    assert.equal(next.me.lives,LIVES)
    assert.equal(next.me.kos,0)
    assert.equal(next.me.matchKos,5)
    assert.equal(next.trails.length,0)
    assert.equal(b.deaths,0)
    assert.equal(b.matchDeaths,1)
    assert.ok(Math.abs(next.remaining-(175-5/w.hz))<1e-6)
    if (mode==='ranked') assert.equal(next.me.rating,1000)
  }
})

test('every team mode counts enemy KOs separately from objective score and resets at eight',()=>{
  for (const mode of ['hardpoint','ctf','frontline','war']) {
    const w=new World(mode),v=new View(mode)
    const a=add(w,-3,0,1,1),b=add(w,0,5,0,2),c=add(w,-70,50,0,1)
    w.teamKills=[TEAM_TARGET-1,2]
    w.matchKills=w.teamKills.slice()
    w.objective.scores=[3,7]
    step(w,5)
    assert.equal(w.result.team,1)
    assert.equal(w.result.phase,'round')
    assert.equal(w.result.kos,8)
    assert.equal(c.roundWins,1)
    assert.equal(b.roundWins,0)
    const scores=w.objective.scores.slice()
    step(w,BREAK*w.hz)
    v.apply(wire(w,a.id),0)
    const f=v.frame(0,'live',0)
    assert.deepEqual(f.teamKills,[0,0])
    assert.deepEqual(f.roundWins,[1,0])
    assert.deepEqual(f.matchKills,[8,2])
    assert.deepEqual(f.matchScores,scores)
    assert.deepEqual(f.objective.lives,[TEAM_LIVES,TEAM_LIVES])
    assert.deepEqual(f.objective.scores,[0,0])
    w.objective.scores=[0,100]
    w.roundEnd=w.tick+1
    w.step()
    assert.equal(w.result.phase,'podium')
    assert.equal(w.result.team,mode==='war'?1:2)
  }
})

test('match deadline interrupts an intermission once and resets every match counter after twelve seconds',()=>{
  const w=new World()
  const a=add(w,-3,0,1),b=add(w,0,5,0)
  a.kos=a.matchKos=4
  w.roundEnd=10
  step(w,5)
  assert.equal(w.result.phase,'round')
  assert.equal(w.restartAt,10)
  step(w,5)
  assert.equal(w.result.phase,'podium')
  assert.equal(w.restartAt,10+12*w.hz)
  assert.equal(w.packet().events.filter(e=>e.type==='winner').length,1)
  step(w,PODIUM*w.hz-1)
  assert.equal(w.result.phase,'podium')
  assert.equal(w.packet().events.length,0)
  w.step()
  assert.equal(w.result,null)
  assert.equal(w.round,1)
  assert.equal(w.roundEnd,w.tick+180*w.hz)
  assert.deepEqual([a.kos,b.deaths,a.roundWins,a.matchKos,b.matchDeaths],[0,0,0,0,0])
  assert.equal(a.best,null)
  assert.equal(w.tape.length,0)
})

test('round leader wins match even if another rider has most KOs and earns the MVP clip',()=>{
  const w=new World(),v=new View()
  const mvp=add(w,-20,0,1),victim=add(w,0,95,0),winner=add(w,60,50,2),fourth=add(w,80,50,2)
  winner.roundWins=2
  fourth.matchDeaths=2
  w.roundEnd=96
  w.packet()
  v.apply(wire(w,mvp.id),0)
  step(w,95)
  assert.equal(w.result,null)
  assert.equal(mvp.matchKos,1)
  assert.equal(victim.matchDeaths,1)
  assert.ok(!JSON.stringify(wire(w,mvp.id)).includes('"frames"'))
  w.step()
  const d=wire(w)
  assert.equal(d.events.filter(e=>e.type==='winner').length,1)
  assert.equal(d.result.id,winner.id)
  assert.deepEqual(d.result.podium.map(p=>p.id),[mvp.id,winner.id,victim.id])
  const clip=d.result.replay
  assert.equal(clip.id,mvp.id)
  assert.equal(clip.victim,victim.id)
  assert.ok(clip.duration>2.8 && clip.duration<=3)
  assert.ok(clip.frames.length>=23 && clip.frames.length<=26)
  assert.equal(clip.frames[0].t,0)
  assert.equal(clip.frames.at(-1).t,clip.duration)
  assert.deepEqual(clip.frames.at(-1).riders.find(r=>r[0]===victim.id),[victim.id,0,0,0])
  assert.deepEqual([clip.x,clip.z],[0,0])
  assert.ok(clip.trails.some(([id,,x,z,x2,z2])=>id===mvp.id && x<=0 && x2>=0 && z===0 && z2===0))
  assert.ok(clip.trails.some(([id])=>id===victim.id))
  assert.ok(clip.trails.length<=128)
  assert.ok(clip.trails.every(l=>l[6]<=l[7] && l[7]<=clip.duration))
  v.apply(d,3200)
  w.step()
  const heartbeat=wire(w)
  assert.ok(!heartbeat.result)
  v.apply(heartbeat,3233)
  assert.deepEqual(v.frame(3233,'live',0).result.replay,clip)
  const late=new View(),newcomer=w.addHuman(null,4)
  late.apply(wire(w,newcomer.id),0)
  assert.deepEqual(late.frame(0,'live',0).result.replay,clip)
})

test('all modes use exactly one 180-second deadline across rounds in live simulation',()=>{
  for (const mode of Object.keys(MODES)) {
    const w=new World(mode)
    w.populate()
    step(w,w.hz*HEAT-1)
    assert.notEqual(w.result?.phase,'podium')
    w.step()
    assert.equal(w.result.phase,'podium')
    assert.equal(w.status().remaining,0)
    assert.equal(w.result.podium.length,3)
    assert.equal(w.result.standings.length,6)
    assert.deepEqual(w.result.podium,w.result.standings.slice(0,3))
    assert.ok(w.tape.length<=25)
    assert.equal(w.packet().events.filter(e=>e.type==='winner').length,1)
  }
})

test('friendly crossings erase the ally wall with no damage, XP, KO or replay',()=>{
  for (const mode of ['hardpoint','ctf','frontline','war']) {
    const w=new World(mode),a=add(w,-3,0,1,1),b=add(w,0,5,0,1)
    add(w,-50,-50,0,2)
    w.roundEnd=6
    step(w,6)
    assert.equal(b.deaths,0)
    assert.equal(a.matchKos,0)
    assert.equal(a.kos,0)
    assert.equal(a.best,undefined)
    assert.deepEqual(w.teamKills,[0,0])
    assert.deepEqual(w.matchKills,[0,0])
    assert.equal(w.result.replay,null)
    const d=w.packet()
    assert.deepEqual(d.clears,[a.id])
    assert.ok(!d.events.some(e=>e.type==='crash'))
    assert.deepEqual(w.objective.lives,[12,12])
  }
})

test('all six standings and one top streak clip survive into the match podium',()=>{
  const w=new World()
  const a=add(w,-3,0,1),b=add(w,0,5,0),c=add(w,1,7,0)
  for(let i=0;i<3;i++) add(w,-50-i,-50,0)
  a.kos=a.matchKos=3
  step(w,5)
  assert.equal(a.best.clip.victim,b.id)
  step(w,2)
  assert.equal(w.result.phase,'round')
  assert.equal(w.result.standings.length,6)
  assert.equal(a.best.clip.victim,c.id)
  assert.equal(w.result.replay,null)
  step(w,w.hz*BREAK)
  w.roundEnd=w.tick+1
  w.step()
  assert.equal(w.result.phase,'podium')
  assert.equal(w.result.replay.victim,c.id)
  assert.equal(w.result.standings.length,6)
  assert.equal(w.result.podium[0].matchKos,5)
  assert.equal(w.result.podium[0].kos,0)
})

test('objective and KO totals break ties between teams with equal round wins',()=>{
  const w=new World('ctf')
  add(w,-80,25,1,1);add(w,80,25,3,2)
  w.roundWins=[1,1]
  w.pastScores=[1,4]
  w.objective.scores=[2,0]
  w.matchKills=[7,3]
  w.finishMatch()
  assert.equal(w.result.team,2)
  w.resetRound()
  w.matchKills=[4,8]
  w.finishMatch()
  assert.equal(w.result.team,2)
})
