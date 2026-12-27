import test from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/sim.js'
import { View, Game } from '../src/net.js'
import { gun, BLOCK_TIME, BLOCK_RECHARGE } from '../src/combat.js'

function rider(w,x,z,dir=1,team=0,weapon=0,tuning=0) {
  return Object.assign(w.join(null,w.nextId%6,false,0,0,team,weapon,tuning),
    {x,z,dir,x0:x,z0:z,t0:w.tick,shieldEnd:w.tick})
}
function step(w,n=1) {while (n-->0)w.step()}
function press(w,p,action) {assert.ok(w.command(p,action,5));w.step()}

test('server enforces all three firing lanes, reaches, cooldowns and ranked tuning',()=>{
  for(const [weapon,offset,distance,hit] of [
    [0,1,52,true],[0,0,53,false],[0,2,40,false],
    [1,0,90,true],[1,1,25,false],[1,0,91,false],
    [2,5,25,true],[2,6,30,true],[2,0,35,false]
  ]) {
    const w=new World(),a=rider(w,0,0,1,0,weapon),b=rider(w,distance,offset,2)
    press(w,a,3)
    const [shot]=w.packet().events
    assert.equal(shot.type,'shot')
    assert.equal(shot.rays.length,weapon===2?3:1)
    assert.equal(shot.rays.some(r=>r[4]===b.id),hit)
    assert.equal(a.matchKos,+hit)
    assert.equal(b.deaths,+hit)
    assert.equal(a.fireReady,Math.round(w.hz*gun(weapon).cooldown))
    press(w,a,3)
    assert.ok(!w.packet().events.some(e=>e.type==='shot'))
  }
  for(const weapon of [0,1,2]){
    const [base,fast,long]=[0,1,2].map(t=>gun(weapon,t))
    assert.ok(fast.range<base.range && base.range<long.range)
    assert.ok(fast.cooldown<base.cooldown && base.cooldown<long.cooldown)
    const w=new World('ranked'),p=rider(w,0,0,1,0,weapon,2)
    assert.equal(p.tuning,0)
    assert.equal(p.weapon,weapon)
  }
  const w=new World(),a=rider(w,0,0,1,0,99,99)
  assert.deepEqual([a.weapon,a.tuning],[0,0])
})

test('shield, pregame, cover and the rider’s own wall protect against shot exploits',()=>{
  for(const guard of ['shooter','victim','cover','self','pregame']){
    const w=new World(),a=rider(w,0,0),b=rider(w,25,0)
    if (guard==='shooter') a.shieldEnd=w.hz
    if (guard==='victim') b.shieldEnd=w.hz
    if (guard==='cover') w.blocked[w.index(8,0)]=1
    if (guard==='self') {
      const k=w.index(8,0)
      w.owners[k]=a.id
      a.cells.push(k)
    }
    if (guard==='pregame') w.pregame={phase:'team',until:w.hz}
    press(w,a,3)
    assert.deepEqual([a.kos,b.deaths],[0,0])
    assert.equal(a.fireReady===0,guard==='shooter'||guard==='pregame')
    if (guard==='self') assert.equal(w.owners[w.index(8,0)],a.id)
  }
})

test('teammate shots clean direct riders and walls without self-clearing or scoring',()=>{
  for(const direct of [true,false]) {
    const w=new World('ctf')
    const mate=rider(w,10,-4,2,1),shooter=rider(w,-4,0,1,1)
    step(w,direct?4:8)
    assert.equal(w.owners[w.index(10,0)],mate.id)
    press(w,shooter,3)
    const d=w.packet()
    assert.deepEqual(d.clears,[mate.id])
    assert.equal(w.owners[w.index(10,0)],0)
    assert.equal(w.owners[w.index(-3,0)],shooter.id)
    assert.deepEqual([mate.deaths,shooter.kos,shooter.matchKos],[0,0,0])
    assert.deepEqual(w.objective.lives,[12,12])
    assert.ok(!d.events.some(e=>e.type==='crash'))
  }
})

test('simultaneous teammates safely share a crossing and enemies still crash',()=>{
  const w=new World('war'),a=rider(w,-1,0,1,1),b=rider(w,1,0,3,1)
  w.step()
  assert.equal(a.deaths+b.deaths,0)
  assert.deepEqual(w.packet().clears.sort(),[a.id,b.id])
  const e=new World('war')
  const aa=rider(e,-1,0,1,1),bb=rider(e,1,0,3,1),c=rider(e,0,1,0,2)
  e.step()
  assert.equal(aa.deaths+bb.deaths+c.deaths,3)
})

test('barriers deploy behind the bike, stop enemies and shots, and let allies pass',()=>{
  for(const team of [1,2]){
    const w=new World('war'),a=rider(w,0,0,1,1),b=rider(w,-20,0,1,team)
    press(w,a,4)
    const [bar]=w.packet().blocks
    assert.equal(bar.x,-9)
    assert.equal(Math.abs(bar.z2-bar.z),12)
    assert.equal(a.blockReady,BLOCK_RECHARGE*w.hz)
    if (team===2){
      press(w,b,3)
      assert.equal(a.deaths,0)
      assert.equal(w.packet().events[0].rays[0][2],-9)
    }
    step(w,11-w.tick)
    assert.deepEqual([b.deaths,a.matchKos,w.teamKills[0]],team===1?[0,0,0]:[1,1,1])
    if (team===2) {
      assert.equal(a.best.clip.cause,'block')
      assert.equal(a.best.clip.blocks[0].x,-9)
    }
    w.leave(a)
    assert.equal(w.combat.cells.size,0)
  }
})

test('barriers reject unsafe placement, expire and cannot be recharged early',()=>{
  const w=new World(),a=rider(w,0,0),b=rider(w,-8,0,3)
  press(w,a,4)
  assert.equal(a.blockReady,0)
  w.leave(b)
  press(w,a,4)
  assert.equal(w.combat.blocks.length,1)
  press(w,a,4)
  assert.equal(w.combat.blocks.length,1)
  step(w,BLOCK_TIME*w.hz)
  assert.equal(w.combat.cells.size,0)
  assert.equal(w.combat.blocks.length,0)
})

test('ranked and team kills, charges and shot geometry survive client and replay decoding',()=>{
  for (const mode of ['war','ranked']) {
    const w=new World(mode),v=new View(mode)
    const a=rider(w,0,0,1,1,1,2),b=rider(w,38,-4,2,2)
    if (w.ranked) w.match()
    w.packet()
    v.apply(w.packet(a.id),0)
    step(w,4)
    press(w,a,3)
    v.apply(w.packet(),w.tick*1000/w.hz)
    const f=v.frame(w.tick*1000/w.hz,'live',0)
    assert.equal(f.me.weapon,1)
    assert.equal(f.me.tuning,w.ranked?0:2)
    assert.ok(f.me.fireIn>0 && f.me.fireCharge<.1)
    assert.equal(f.me.fireIn,(Math.round(w.hz*gun(a.weapon,a.tuning).cooldown)-1)/w.hz)
    assert.equal(f.me.matchKos,1)
    assert.equal(f.me.dir,1)
    assert.ok(f.events.some(e=>e.type==='crash' && e.cause==='shot'))
    assert.ok(f.events.some(e=>e.type==='shot' && e.rays[0][4]===b.id))
    if(w.ranked) assert.equal(a.duel,3)
    else assert.deepEqual(f.teamKills,[1,0])
    w.finishMatch()
    const clip=w.result.replay
    assert.equal(clip.cause,'shot')
    assert.equal(clip.shots[0].rays[0][4],b.id)
    assert.ok(clip.shots[0].t<=clip.duration)
  }
})

test('live game transmits only the chosen presets and sequenced fire and block commands',()=>{
  const real={location:globalThis.location,WebSocket:globalThis.WebSocket},sent=[]
  globalThis.location=new URL('https://example.invalid/')
  globalThis.WebSocket=class {constructor(url){this.url=url;this.readyState=1}send(m){sent.push(m)}close(){}}
  let g
  try{
    g=new Game({weapon:2,tuning:1})
    assert.equal(g.ws.url.searchParams.get('weapon'),'2')
    assert.equal(g.ws.url.searchParams.get('tuning'),'1')
    const w=new World(),a=rider(w,0,0,1,0,2,1)
    g.ws.onmessage({data:JSON.stringify(w.packet(a.id))})
    assert.ok(g.input('fire'))
    assert.equal(g.input('fire'),false)
    assert.ok(g.input('block'))
    assert.equal(g.frame().me.dir,1)
    assert.deepEqual(sent,['F1','P2'])
  } finally {g?.close();Object.assign(globalThis,real)}
})
