import test from 'node:test'
import assert from 'node:assert/strict'
import {Ground, covers} from '../src/ground.js'
import {GroundView} from '../src/ground-view.js'
const match=(capacity=2,map=0)=>new Ground('relay',{capacity,map,pregame:false})
const advance=(w,n)=>{for(let i=0;i<n;i++)w.step()}
const place=(p,x,z,dir=1)=>Object.assign(p,{x,z,dir,path:[x,z],mx:0,mz:0})
const input=(w,p,action,x=0,z=0,yaw=1000,fire=0)=>w.command(p,'I'+[p.ack+1,x,z,yaw,fire,0,0,0,action].join(','))
const goal=(w,p)=>w.packet().players.find(q=>p.id===q.id).goal.label

test('Relay runs a complete dock, charge, remount and delivery with validated inputs',()=>{
  const w=match()
  const p=w.addHuman('Rider',2,3,2,1,0)
  assert.equal(goal(w,p),'Take core')
  assert.equal(w.command(p,'I1,0,0,0,0,0,0,0,9'),false)
  input(w,p,1);w.step()
  assert.equal(p.transferAt,0)
  place(p,-.1,0)
  w.step()
  assert.equal(w.relay.core.id,p.id)
  assert.equal(goal(w,p),'Enemy dock')
  place(p,26,10,0)
  p.path=[24,14,26,10]
  assert.equal(goal(w,p),'Dismount')
  const {model,kit,canSwap}=w.packet().players[0]
  assert.deepEqual({model,kit,canSwap},{model:3,kit:2,canSwap:true})
  input(w,p,1)
  assert.equal(w.packet().players[0].transfer,.5)
  for(let i=0;i<14;i++){input(w,p,1,100,0,1000,1);w.step()}
  assert.equal(p.bike,true)
  assert.equal(p.z,10)
  assert.equal(p.rounds[0],28)
  w.step()
  assert.equal(p.bike,false)
  assert.equal(p.speed,0)
  assert.deepEqual(p.park,{x:26,z:10,dir:0})
  assert.equal(w.packet().relay.trails.length,1)
  assert.equal(goal(w,p),'Charge core')
  p.x=28;p.z=5
  input(w,p,1);w.step()
  assert.equal(p.transferAt,0)
  for(let i=0;i<15;i++){input(w,p,0,0,-95,0);w.step()}
  assert.equal(w.relay.core.charged,true)
  assert.equal(goal(w,p),'Find bike')
  p.x=26;p.z=10
  assert.equal(goal(w,p),'Mount')
  input(w,p,1);advance(w,15)
  assert.equal(p.bike,true)
  assert.equal(p.park,null)
  assert.equal(goal(w,p),'Deliver')
  place(p,-26,-10)
  w.step()
  const packet=w.packet()
  assert.deepEqual(w.scores,[1,0])
  assert.equal(packet.relay.core.id,0)
  assert.equal(packet.relay.core.charged,false)
  assert.equal(packet.players[0].deliveries,1)
  assert.ok(packet.events.some(e=>e.kind==='delivery'))
})

test('Relay steering and independent shot aim are predicted on the client and traced by the server',()=>{
  const w=match()
  const p=w.addHuman('Rider',0,0,0,1,0)
  place(p,-3,0)
  const v=new GroundView()
  v.apply(w.packet(p.id),0)
  v.frame(0,'practice',0)
  Object.assign(v.stick,{x:.5,z:0,dir:3})
  const predicted=v.frame(1000/30,'practice',0)
  input(w,p,0,50,0,3000,2)
  w.step()
  const f=w.packet()
  assert.ok(f.events.find(e=>e.type==='shot').x2<p.x)
  assert.equal(f.players[0].aim,3)
  assert.ok(p.dir>1&&p.dir<1.1)
  assert.ok(Math.abs(predicted.me.dir-p.dir)<.001)
  assert.ok(Math.hypot(predicted.me.x-p.x,predicted.me.z-p.z)<.01)
  input(w,p,2)
  w.step()
  const first=p.boostUntil
  assert.ok(w.packet().players[0].boost>0)
  input(w,p,2);w.step()
  assert.equal(p.boostUntil,first)
  input(w,p,0,0,100)
  w.step()
  assert.ok(p.speed<3)
})

test('an enemy trail intercepts the core, fades after death, and never grants a delivery',()=>{
  const w=match()
  const a=w.addHuman(null,0,0,0,1,0),b=w.addHuman(null,1,0,0,2,0)
  place(a,-.18,0);place(b,1,10,2)
  a.path=[-3,0,-.18,0]
  b.path=[0,-2,0,2,1,10]
  a.shieldEnd=b.shieldEnd=0
  w.relay.core={id:a.id,team:1,x:a.x,z:0,charged:true}
  w.step()
  const f=w.packet()
  assert.ok(f.events.some(e=>e.type==='ko'&&e.trail))
  assert.ok(f.events.some(e=>e.kind==='intercept'&&e.id===b.id))
  assert.equal(f.relay.trails.find(t=>t.id===a.id).fade,.5)
  assert.equal(f.relay.core.id,0)
  assert.equal(b.intercepts,1)
  assert.deepEqual(f.scores,[0,0])
  advance(w,15)
  assert.ok(!w.packet().relay.trails.some(t=>t.id===a.id))
  advance(w,285)
  assert.ok(a.bike&&a.hp===100)
})

test('riding through a friendly trail or shooting one clears it without damaging teammates',()=>{
  const w=match(4)
  const a=w.addHuman(null,0,0,0,1,0),b=w.addHuman(null,1,0,0,1,0)
  for(const shoot of [false,true]){
    place(a,shoot?-4:-.1,0);place(b,1,10,2)
    b.path=[0,-2,0,2,1,10]
    a.shieldEnd=b.shieldEnd=0
    input(w,a,0,0,0,1000,shoot?2:0)
    w.step()
    assert.equal(b.path.length,2)
    assert.equal(b.hp,100)
    assert.equal(a.hp,100)
  }
  place(a,-.1,0)
  a.path=[0,-2,0,2,-1,1,-.1,0]
  w.step()
  assert.equal(a.path.length,2)
  assert.equal(a.hp,100)
})

test('riding straight into the end of a ribbon counts but clearing a long ribbon by half a metre is safe',()=>{
  for(const [trail,hit] of [[[0,0,3,0],true],[[0,.5,0,30],false]]){
    const w=match()
    const a=w.addHuman(null,0,0,0,1,0),b=w.addHuman(null,1,0,0,2,0)
    place(a,-.18,0)
    place(b,1,10,2)
    b.path=trail
    a.shieldEnd=0
    w.step()
    assert.equal(!a.hp,hit)
  }
})

test('a breach assist is earned by opening the route actually used on the scoring run',()=>{
  const w=match(4)
  const a=w.addHuman(null,0,0,0,1,3),b=w.addHuman(null,1,0,0,1,0)
  place(a,13,0)
  place(b,16.2,0)
  w.relay.core={id:b.id,team:1,x:b.x,z:b.z,charged:true}
  input(w,a,0,0,0,1000,2)
  advance(w,4)
  assert.ok(w.broken.includes(16))
  place(b,-26,-10)
  w.step()
  assert.equal(b.deliveries,1)
  assert.equal(a.assists,1)
  assert.deepEqual(w.scores,[1,0])
})

test('15 seconds of overtime only when the trailing team has possession',()=>{
  for(const [scores,tick] of [[[1,1],false],[[0,1],true],[[1,0],false]]){
    const w=match()
    const p=w.addHuman(null,0,0,0,1,0)
    place(p,0,0)
    w.scores=scores;w.until=1
    w.step()
    assert.equal(w.relay.ot,tick)
    if(tick){
      assert.equal(w.packet().remaining,15)
      assert.equal(w.phase,'live')
      advance(w,450)
    }
    assert.equal(w.phase,'end')
  }
  const w=match()
  w.until=1;w.scores=[0,2]
  w.step()
  assert.equal(w.phase,'end')
  assert.equal(w.winner,2)
})

test('training puts a nonfiring moving target behind a real breakable panel and resets it',()=>{
  const w=new Ground('range',{pregame:false})
  w.populate()
  const a=w.addHuman(null,1,0,0,1,3),b=[...w.riders.values()].find(p=>p.bot)
  assert.equal(w.riders.size,2)
  const {x}=b
  input(w,a,0,0,0,0,2)
  w.step()
  assert.ok(b.x!==x)
  assert.ok(w.broken.some(i=>covers(w.map)[i][5]==='panel'))
  assert.ok(b.hp<100)
  advance(w,60)
  assert.ok(w.packet().events.every(e=>e.id!==b.id))
  assert.equal(a.hp,100)
  w.reset()
  assert.equal(w.broken.length,0)
  advance(w,90)
  assert.equal(w.phase,'live')
  assert.equal(b.shieldEnd,0)
})

test('bots can play Relay on all three maps without simulation shortcuts',()=>{
  let seed=1234
  const random=Math.random
  Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  try{
    let deliveries=0
    for(let map=0;map<3;map++){
      const w=match(6,map)
      w.populate()
      const kinds=new Set()
      for(let i=0;i<5851&&w.phase==='live';i++){
        w.step()
        for(const e of w.events)if(e.kind)kinds.add(e.kind)
        w.events=[]
      }
      assert.equal(w.phase,'end')
      for(const kind of ['pickup','dock','charge','mount'])assert.ok(kinds.has(kind),kind+' map '+map)
      if(kinds.has('delivery'))deliveries++
    }
    assert.ok(deliveries>=2)
  }finally{Math.random=random}
})

test('a sprint breaches glass once, never a bulkhead or a reinforced wall',()=>{
  for(const [x,z,yaw,mx,mz,material,running] of [
    [15,0,1000,100,0,'glass',true],[15,0,1000,100,0,'glass',false],
    [11,5,2000,0,100,'panel',true],[13,9,1000,100,0,'solid',true]
  ]){
    const w=new Ground('strike',{pregame:false,map:0})
    const p=w.addHuman()
    place(p,x,z)
    for(let n=0;n<12;n++){input(w,p,running?4:0,mx,mz,yaw);w.step()}
    const f=w.packet(),burst=material==='glass'&&running
    assert.equal(f.players[0].sprint,running)
    assert.equal(f.broken.length,burst?1:0)
    assert.equal(f.events.length,burst?1:0)
    if(burst){
      const e=f.events[0]
      assert.equal(e.type,'breach')
      assert.equal(e.id,p.id)
      assert.equal(covers(f.map)[e.i][5],'glass')
      assert.equal(w.integrity[e.i],0)
      assert.ok(p.x>18)
    }else assert.ok(Math.hypot(p.x-x,p.z-z)<1.7)
    advance(w,11)
    assert.ok(!p.sprint&&!p.speed)
  }
})

test('jump has a physical arc, ignores midair retriggers and clears a Relay fence at its apex',()=>{
  const w=match(),a=w.addHuman(),b=w.addHuman()
  Object.assign(a,{x:-.14,z:0,bike:false,park:{x:-2,z:0},shieldEnd:0,path:[]})
  Object.assign(b,{x:3,z:4,dir:2,path:[0,-2,0,2,3,4]})
  for(let n=0;n<9;n++){
    input(w,a,3)
    w.step()
  }
  assert.ok(a.y>1.24&&a.y<1.28)
  input(w,a,5,100,0,1000,2)
  w.step()
  const f=w.packet()
  assert.ok(a.x>0&&a.hp===100&&!a.slide)
  assert.ok(f.players[0].eye>2.8)
  assert.equal(f.players[0].eye,f.events.find(e=>e.type==='shot').y)
  advance(w,11)
  assert.equal(a.y,0)
  assert.equal(a.vy,0)
  assert.equal(w.packet().players[0].eye,1.55)
})

test('a slide lowers the actual hitbox and muzzle, carries momentum and enforces a cooldown',()=>{
  const w=new Ground('strike',{capacity:2,map:0,pregame:false})
  const a=w.addHuman(),b=w.addHuman()
  Object.assign(a,{x:0,z:4,shieldEnd:0})
  Object.assign(b,{x:0,z:-4,shieldEnd:0})
  input(w,b,5)
  w.step()
  assert.equal(b.slide,0)
  input(w,b,5,0,100,2000,2)
  input(w,a,0,0,0,0,2)
  w.step()
  const f=w.packet()
  assert.equal(f.players[1].eye,.78)
  assert.equal(f.events.find(e=>e.id===a.id).hit,0)
  assert.equal(f.events.find(e=>e.id===b.id).hit,a.id)
  assert.equal(b.hp,100)
  const start=b.z
  for(let i=0;i<8;i++){input(w,b,3);w.step()}
  assert.equal(b.y,0)
  assert.ok(b.z-start>2)
  w.command(a,'I2,0,0,0,2,0,0,-230')
  w.step()
  assert.ok(b.hp<100)
  advance(w,9)
  assert.equal(b.slide,0)
  input(w,b,5,0,100)
  w.step()
  assert.equal(b.slide,0)
  assert.ok(b.slideIn>1)
  advance(w,60)
  input(w,b,5,0,100)
  w.step()
  assert.ok(b.slide>0)
})

test('jump and slide respond locally before a network update, then reconcile with the server',()=>{
  for(const action of [3,5]){
    const w=new Ground('strike',{capacity:2,map:0,pregame:false})
    const a=w.addHuman(),v=new GroundView()
    Object.assign(a,{x:0,z:3})
    v.apply(w.packet(a.id),0)
    v.frame(0,'live',70)
    v.stick.z=-1
    v.action(action)
    const first=v.frame(16,'live',70)
    assert.ok(action===3?first.me.y>0:first.me.slide>0)
    v.apply(w.packet(),20)
    const second=v.frame(32,'live',70)
    assert.ok(action===3?second.me.y>first.me.y:second.me.eye===.78)
    for(let i=1;i<35;i++){
      input(w,a,i===1?action:0,0,-100)
      w.step()
      const t=32+i*1000/30
      v.apply(w.packet(),t)
      v.frame(t,'live',70)
    }
    const end=v.frame(1200,'live',70)
    assert.equal(end.me.eye,1.55)
    assert.ok(Math.abs(a.z-end.me.z)<.9)
  }
})
