import test from 'node:test'
import assert from 'node:assert/strict'
import { World, tune, tier, CAPACITY, HZ, SHIELD, BOOST_TIME, RECHARGE, HEAT, MIN_RIDERS, TTL } from '../src/sim.js'
import { View, Game } from '../src/net.js'

function rider(w,x,z,dir=0) {
  return Object.assign(w.join('A'+w.nextId,w.nextId%6), {x,z,dir,x0:x,z0:z,t0:w.tick,shieldEnd:w.tick})
}
function step(w,n) { for(let i=0;i<n;i++) w.step() }

test('controls use rider-relative quarter turns and rate-limit repeated turns',()=>{
  const w = new World(), p=rider(w,0,0)
  w.command(p,1)
  w.command(p,-1)
  step(w,3)
  assert.deepEqual([p.x,p.z,p.dir],[3,0,1])
  w.step()
  assert.deepEqual([p.x,p.z,p.dir],[3,-1,0])
  assert.equal(w.command(p,9),false)
})
test('a crossing gives exactly one KO, and the loser is moving again on the next tick',()=>{
  const w = new World(), p=rider(w,-3,0,1), q=rider(w,0,5)
  step(w,5)
  assert.deepEqual([p.kos,q.deaths,p.streak],[1,1,1])
  const e=w.packet().events[0]
  assert.deepEqual([e.x,e.z,e.id,e.killer],[0,0,q.id,p.id])
  assert.equal(q.shieldEnd,w.tick+SHIELD*HZ)
  const {x,z}=q
  w.step()
  assert.equal(Math.abs(x-q.x)+Math.abs(z-q.z),1)
  assert.equal(w.riders.size,2)
})
test('ties crash both riders regardless of iteration order',()=>{
  for (const reversed of [true,false]) {
    const w=new World(), span=reversed ? -1 : 1
    const p=rider(w,-span,0,span===1 ? 1 : 3),q=rider(w,span,0,span===1 ? 3 : 1)
    w.step()
    assert.deepEqual([p.deaths,q.deaths,p.kos,q.kos],[1,1,0,0])
  }
})
test('a boost never tunnels through a one-cell trail and cannot stack',()=>{
  const w=new World(), a=rider(w,-2,0,1)
  step(w,3)
  const b=rider(w,0,1)
  w.command(b,2); w.step()
  assert.equal(a.kos,1)
  assert.equal(b.deaths,1)
  const c=rider(w,20,50)
  const start=w.tick
  w.command(c,2); w.command(c,2)
  step(w,BOOST_TIME*HZ+1)
  assert.equal(c.z,50-BOOST_TIME*HZ*2-1)
  assert.equal(c.ready,start+RECHARGE*HZ)
})
test('self crash and outer wall cost deaths but never award a KO',()=>{
  const w=new World(), p=rider(w,0,0)
  for (let i=0;i<4;i++) { step(w,5); w.command(p,1) }
  w.step()
  assert.equal(p.kos,0)
  assert.equal(p.deaths,1)
  const q=rider(w,w.size-1,0,1)
  w.step()
  assert.equal(q.deaths,1)
  assert.equal(q.kos,0)
})
test('ghost protection allows maneuvers without drawing an invisible hazard',()=>{
  const w=new World(), p=rider(w,0,1)
  p.shieldEnd=p.t0=5
  w.expires[w.index(0,0)]=100
  w.step()
  assert.equal(p.deaths,0)
  step(w,4)
  assert.equal(w.expires[w.index(0,-4)],0)
  w.step()
  assert.equal(w.expires[w.index(0,-5)],w.tick+TTL)
})
test('expired trail cells and disconnected pilots cannot score',()=>{
  const w=new World(), p=rider(w,-1,0,1)
  step(w,3); w.leave(p)
  step(w,TTL)
  const q=rider(w,0,1)
  w.step()
  assert.equal(q.deaths,0)
})
test('heat restarts without removing players and reports the winner once',()=>{
  const w=new World(), p=rider(w,0,0), q=rider(w,20,20)
  q.kos=10
  w.roundEnd=2
  step(w,2)
  assert.equal(w.riders.size,2)
  assert.equal(w.roundEnd,HEAT*HZ+2)
  const e=w.packet().events[0]
  assert.deepEqual([e.type,e.id,e.kos],['winner',q.id,10])
  assert.equal(w.packet().events.length,0)
  assert.equal(p.kos+q.kos,0)
})
test('bot backfill yields to humans and the capacity cap is enforced',()=>{
  const w=new World()
  w.addHuman(' <test> ',42)
  assert.equal(w.riders.size,MIN_RIDERS)
  assert.equal(w.humans,1)
  assert.equal(w.riders.get(1).name,'test')
  assert.equal(w.riders.get(1).color,0)
  for (let i=1;i<CAPACITY;i++) w.addHuman('Rider'+i,i%6)
  assert.equal(w.riders.size,CAPACITY)
  assert.equal(w.humans,CAPACITY)
  assert.equal(w.addHuman('Full',1),null)
})
test('journal extrapolates exact rider positions through boosts, deaths, relaunch and joins',()=>{
  const w=new World(), p=w.addHuman('Test',1), v=new View()
  w.packet()
  v.apply(w.packet(p.id),0)
  for (let i=1;i<=950;i++) {
    if (!(i%41)) w.command(p,i%2 ? 1 : -1,i)
    if (!(i%113)) w.command(p,2,i)
    if (i===183) w.addHuman('Next',2)
    w.step()
    if (i%3) continue
    const t=i*1000/HZ
    v.apply(JSON.parse(JSON.stringify(w.packet())),t)
    const f=v.frame(t,'live',0)
    assert.equal(f.players.length,w.riders.size)
    assert.equal(f.humans,w.humans)
    for (const a of f.players) {
      const b=w.riders.get(a.id)
      assert.ok(Math.abs(a.x-b.x)+Math.abs(a.z-b.z)<.0001)
      assert.equal(a.dir,b.dir)
      assert.equal(a.kos,b.kos)
      assert.equal(a.deaths,b.deaths)
    }
    for (const l of f.trails) assert.ok(l.life>0 && l.life<=1 && (l.x===l.x2 || l.z===l.z2))
  }
})
test('practice starts with active traffic and input response before a network tick',()=>{
  const game = new Game({name:'Pilot',color:5,offline:true})
  const f = game.frame(), dir=f.me.dir
  assert.equal(f.me.color,5)
  assert.equal(f.status,'practice')
  assert.equal(f.players.length,MIN_RIDERS)
  assert.ok(f.trails.length>0)
  assert.ok(game.input('right'))
  assert.equal(game.frame().me.dir,(dir+1)%4)
  game.close()
})

test('alias isolation and direct relay enforce recipient, source, burst and byte limits',async()=>{
  const { Arena }=await import('../src/arena.js')
  const a=new Arena()
  const user=()=>{
    const sent=[], ws={readyState:1,send:m=>sent.push(m)}
    const p=a.world.addHuman(null,0)
    const st={p,signalAt:Date.now(),signalBudget:10}
    a.clients.set(ws,st); a.peers.set(p.id,ws)
    return {ws,st,sent}
  }
  a.world=new World()
  const src=user(),dst=user(),off=user()
  const relay=(payload,to=dst.st.p.id)=>a.onMessage(src.ws,src.st,'S'+JSON.stringify({to,from:off.st.p.id,payload}))
  assert.match(src.st.p.name,/^Pilot-[0-9]+$/)
  relay({kind:'offer'})
  assert.deepEqual(JSON.parse(dst.sent[0].slice(1)),{from:src.st.p.id,payload:{kind:'offer'}})
  relay('é'.repeat(8200))
  relay('x',src.st.p.id)
  relay('x',-1)
  assert.equal(dst.sent.length,1)
  for(let i=0; i<12; ++i) relay('tiny')
  assert.equal(dst.sent.length,7)
  assert.equal(src.sent.length,0)
  assert.equal(off.sent.length,0)
})

test('online mode never transmits the device profile and preserves the public alias',()=>{
  const real={location:globalThis.location,WebSocket:globalThis.WebSocket}
  const outbound=[]
  globalThis.location=new URL('https://example.invalid/')
  globalThis.WebSocket=class {
    constructor(url){this.url=url;this.readyState=1;outbound.push(url.href)}
    send(m){outbound.push(m)}
    close(){}
  }
  let g
  try {
    g=new Game({name:'Private',color:4})
    const w=new World()
    const a=w.addHuman(null,4),b=w.addHuman(null,3)
    g.ws.onmessage({data:JSON.stringify(w.packet(a.id))})
    const f=g.frame()
    assert.equal(f.me.name,'Private')
    assert.equal(f.me.alias,a.name)
    assert.equal(f.players.find(p=>p.id===b.id).name,b.name)
    assert.ok(g.input('left'))
    assert.ok(g.signal(b.id,{kind:'hello'}))
    assert.ok(!g.signal(b.id,{msg:'x'.repeat(17000)}))
    assert.ok(!outbound.join('').includes('Private'))
    assert.ok(!new URL(outbound[0]).searchParams.has('name'))
    let received=null
    g.onsignal=(id,d)=>received=[id,d]
    g.ws.onmessage({data:'S'+JSON.stringify({from:b.id,payload:{kind:'ack'}})})
    assert.deepEqual(received,[b.id,{kind:'ack'}])
  } finally {
    g?.close()
    Object.assign(globalThis,real)
  }
})

test('all paces have the same wall-clock heat length and their own movement speed',()=>{
  for (const [mode,hz] of Object.entries({easy:20,multiplayer:30,fast:43,hyper:57,ranked:30})) {
    const w=new World(mode)
    const p=rider(w,0,0)
    assert.equal(w.roundEnd,180*hz)
    assert.equal(w.status().mode,mode)
    assert.equal(w.status().speed,hz)
    step(w,hz)
    assert.equal(p.z,-hz)
    assert.equal(w.status().remaining,179)
    const game=new Game({mode,offline:true})
    const f=game.frame()
    assert.equal(f.mode,mode)
    assert.equal(f.me.speed,hz)
    assert.ok(f.remaining>179)
    game.close()
  }
  assert.equal(new World('unknown').mode,'multiplayer')
})

test('rider visuals travel as validated preset IDs only',()=>{
  const w=new World()
  const a=w.addHuman(null,'2','3','0')
  const b=w.addHuman(null,'5','-1','4')
  const c=w.addHuman(null,4,2.5,'NaN')
  const v=new View()
  v.apply(w.packet(a.id),0)
  const f=v.frame(0,'live',0)
  assert.deepEqual([f.me.model,f.me.kit],[3,0])
  assert.deepEqual([b.model,b.kit,c.model,c.kit],[0,0,0,0])
  assert.equal(new Set(f.players.filter(p=>p.bot).map(p=>p.model)).size,4)
  assert.equal(new Set(f.players.filter(p=>p.bot).map(p=>p.kit)).size,4)
  const g=new Game({offline:true,model:2,kit:3})
  assert.deepEqual([g.frame().me.model,g.frame().me.kit],[2,3])
  g.close()
})

test('mode-specific URLs use allowlisted game values, and only those values',()=>{
  const real={location:globalThis.location,WebSocket:globalThis.WebSocket}
  globalThis.location=new URL('https://example.invalid/?profile=Private')
  globalThis.WebSocket=class { constructor(url){this.url=url} close(){} }
  try {
    for (const mode of ['easy','multiplayer','fast','hyper','ranked']) {
      const g=new Game({name:'Private',mode,model:1,kit:2,color:3})
      assert.deepEqual(Object.fromEntries(g.ws.url.searchParams),{mode,model:'1',kit:'2',color:'3'})
      g.close()
    }
  } finally { Object.assign(globalThis,real) }
})

test('server derives class stats and normalizes every ranked preset',()=>{
  for (const mode of ['easy','multiplayer','fast','hyper']) {
    const base=tune(mode,0), kestrel=tune(mode,1), bastion=tune(mode,2)
    const specter=tune(mode,3), apex=tune(mode,4)
    assert.ok(apex.boost>kestrel.boost && kestrel.boost>base.boost)
    assert.ok(apex.shield>bastion.shield && bastion.shield>base.shield)
    assert.ok(apex.recharge<specter.recharge && specter.recharge<base.recharge)
    assert.deepEqual(tune(mode,9999),base)
  }
  for (let model=0;model<5;model++) assert.deepEqual(tune('ranked',model),tune('ranked',0))
  const w=new World('multiplayer'), p=w.addHuman(null,0,4,99)
  assert.equal(p.model,4)
  assert.equal(p.kit,0)
  assert.equal(p.shieldEnd,47)
  w.command(p,2); w.step()
  assert.equal(p.boostEnd,26)
  assert.equal(p.ready,143)
  assert.equal(p.steps,2)
})

test('ranked challenge pairs use adjacent ratings and do not break ongoing human matches',()=>{
  const w=new World('ranked')
  const a=w.addHuman(null,0,4)
  assert.ok(w.riders.get(a.rivalId).bot)
  const b=w.addHuman(null,1)
  assert.equal(a.rivalId,b.id)
  const c=w.addHuman(null,2)
  assert.ok(w.riders.get(c.rivalId).bot)
  assert.equal(a.rivalId,b.id)
  const d=w.addHuman(null,3)
  a.rating=800; b.rating=1212; c.rating=822; d.rating=1160
  w.match(true)
  assert.equal(a.rivalId,c.id)
  assert.equal(d.rivalId,b.id)
  w.leave(b); w.populate()
  assert.ok(w.riders.get(d.rivalId).bot)
  assert.equal(a.rivalId,c.id)
})

test('ranked KO duel outcome, tie breaks, client projection and session-limited scoring',()=>{
  const w=new World('ranked')
  const a=rider(w,-3,0,1),b=rider(w,0,5)
  w.match(true)
  const v=new View('ranked')
  v.apply(w.packet(a.id),0)
  w.packet()
  step(w,5)
  assert.equal(a.duel,3)
  assert.equal(b.duelDeaths,1)
  assert.equal(a.rating,1000)
  a.pairedAt=b.pairedAt=-200
  w.finishDuels()
  v.apply(w.packet(),5*1000/HZ)
  const f=v.frame(5*1000/HZ,'live',10)
  assert.equal(f.me.rating,1016)
  assert.equal(f.me.tier,'Silver')
  assert.equal(f.me.wins,1)
  assert.equal(f.rival.rating,984)
  assert.equal(f.me.duel,0)
  assert.equal(f.duelRemaining,30)
  assert.deepEqual(f.events.filter(e=>e.type==='duel').map(e=>[e.result,e.change,e.score,e.otherScore]),[['win',16,3,0]])
  a.duelDeaths=2
  w.finishDuels()
  assert.equal(a.rating,1016) // no awards for pairings under five seconds
  a.duelDeaths=2
  w.tick+=200; w.finishDuels()
  assert.ok(a.rating<1016 && b.rating>984)
  assert.equal(a.rating+b.rating,2000)
  assert.deepEqual([900,950,1050,1150,1250].map(tier),['Bronze','Silver','Gold','Platinum','Apex'])
  w.leave(a); const next=w.addHuman(null,0,4)
  assert.equal(next.rating,1000)
  assert.equal(next.wins,0)
})

test('a full 320-rider ranked bracket is reciprocal with no unpaired humans',()=>{
  const w=new World('ranked')
  for (let i=0;i<CAPACITY;i++) w.addHuman(null,0,i%5)
  assert.equal(w.riders.size,CAPACITY)
  for (const p of w.riders.values()) {
    const q=w.riders.get(p.rivalId)
    assert.ok(q && q!==p && !q.bot && q.rivalId===p.id)
  }
  w.leave(w.riders.get(w.riders.keys().next().value))
  w.populate()
  assert.equal(w.status().bots,1)
  assert.ok([...w.riders.values()].every(p=>w.riders.get(p.rivalId)?.rivalId===p.id))
})

test('non-command client traffic cannot set scores, speed or eligibility',async()=>{
  const { Arena }=await import('../src/arena.js')
  const arena=new Arena(), w=new World('ranked')
  const p=w.addHuman(null,0)
  const ws={close:code=>{ws.code=code}}
  const state={p,tokens:12,refill:Date.now(),signalAt:Date.now(),signalBudget:10}
  arena.world=w
  arena.clients.set(ws,state)
  arena.onMessage(ws,state,'{"rating":123456,"speed":123456}')
  assert.equal(ws.code,4008)
  assert.equal(p.rating,1000)
  assert.equal(p.queue.length,0)
  assert.equal(w.hz,30)
})

test('team requests are server-balanced and anonymous bot backfill stays even',()=>{
  for (const mode of ['hardpoint','ctf','frontline','war']) {
    const w=new World(mode)
    const a=w.addHuman(null,1,4,2,2),b=w.addHuman(null,0,0,0,2)
    assert.deepEqual([a.team,b.team],[2,1])
    w.leave(b);w.populate()
    const v=new View(mode)
    v.apply(w.packet(a.id),0)
    const f=v.frame(0,'live',0)
    assert.equal(f.me.team,2)
    assert.equal(f.players.filter(p=>p.team===1).length,11)
    assert.equal(f.players.filter(p=>p.team===2).length,11)
    assert.deepEqual(f.objective.scores,[0,0])
    assert.equal(f.objective.zones.length,{war:0,ctf:2,hardpoint:1,frontline:3}[mode])
  }
  assert.equal(new World().addHuman(null,0,0,0,1).team,0)
})

test('hardpoint and frontline need two seconds, block contested scoring and advance the line',()=>{
  for (const mode of ['hardpoint','frontline']) {
    const w=new World(mode),a=rider(w,0,0),o=w.objective
    const z=o.zones.find(z=>z.z===0)
    const advance=n=>{for(let i=0;i<n;i++){w.tick++;w.updateObjective()}}
    a.team=1
    advance(59)
    assert.equal(z.team,0)
    advance(1)
    assert.equal(z.team,1)
    assert.equal(o.scores[0],1)
    if(mode==='frontline')assert.equal(o.front,0)
    const b=rider(w,5,0)
    b.team=2
    advance(30)
    assert.equal(z.contested,true)
    assert.equal(o.scores[0],1)
    w.leave(a)
    advance(60)
    assert.equal(z.team,2)
    assert.equal(o.scores[1],1)
    if (mode==='frontline') {
      const c=rider(w,0,o.zones[2].z)
      c.team=2
      advance(60)
      assert.ok(o.front<0)
    }
  }
})

test('flag stealing requires no protection, delivery requires home flag, crash and disconnect return it',()=>{
  const w=new World('ctf'),o=w.objective
  const a=rider(w,o.zones[1].x,0,1)
  a.team=1
  a.shieldEnd=10
  w.tick=1;w.updateObjective()
  assert.equal(o.flags[1].carrier,0)
  w.tick=11;w.updateObjective()
  assert.equal(o.flags[1].carrier,a.id)
  const b=rider(w,o.zones[0].x,0,1)
  b.team=2;b.shieldEnd=0
  w.tick++;w.updateObjective()
  assert.equal(o.flags[0].carrier,b.id)
  a.x=o.zones[0].x
  w.tick++;w.updateObjective()
  assert.deepEqual(o.scores,[0,0])
  w.leave(b)
  w.tick++;w.updateObjective()
  assert.deepEqual(o.scores,[1,0])
  assert.equal(o.flags[1].carrier,0)
  a.x=o.zones[1].x
  w.tick++;w.updateObjective()
  a.x=w.size-1
  w.step()
  assert.equal(a.deaths,1)
  assert.equal(o.flags[1].carrier,0)
  a.x=o.zones[1].x;a.z=0;a.shieldEnd=0
  w.updateObjective()
  assert.equal(o.flags[1].carrier,a.id)
  w.leave(a)
  assert.equal(o.flags[1].carrier,0)
  assert.equal(o.flags[1].x,o.zones[1].x)
})

test('team war never rewards friendly crashes and heat winners carry team and scores',()=>{
  for (const team of [1,2]) {
    const w=new World('war'),a=rider(w,-3,0,1),b=rider(w,0,5)
    a.team=1;b.team=team
    step(w,5)
    assert.equal(a.kos,team===1?0:1)
    assert.equal(w.objective.scores[0],a.kos)
    w.newHeat()
    const e=w.packet().events.find(e=>e.type==='winner')
    assert.equal(e.team,team===1?0:1)
    assert.deepEqual(e.scores,[team===1?0:1,0])
    assert.deepEqual(w.objective.scores,[0,0])
  }
})
