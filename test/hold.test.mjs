import test from 'node:test'
import assert from 'node:assert/strict'
import {bindRiding} from '../src/steering.js'
import {World,MODES} from '../src/sim.js'
import {Room} from '../src/arena.js'
import {Game} from '../src/net.js'
import {Ground} from '../src/ground.js'
import {GroundView} from '../src/ground-view.js'

function controls(mirror=false,heading=false){
  let t=0,enabled=true,charged=true,watch
  const scene={},log=[]
  const pad=bindRiding(scene,{},{
    width:()=>800,clock:()=>t,enabled:()=>enabled,boostReady:()=>charged,
    swipeAnywhere:()=>false,closePings:()=>false,reverse:()=>mirror,analog:()=>!heading,
    timers:{setInterval(fn){watch=fn;return 1},clearInterval(){watch=null}},
    aimAt:(x,y,a)=>a??.4,stick(){},input:(...args)=>{log.push(args);return true}
  })
  const pointer=(time,type,id,x)=>{
    t=time
    scene['on'+type]({type,button:0,pointerType:'touch',pointerId:id,clientX:mirror?800-x:x,clientY:200})
  }
  return {pointer,log,advance(time){t=time;pad.update()},skip(time){t=time;watch?.()},
    disable(){enabled=false;pad.update()},charge(value){charged=value}}
}
test('the steering thumb owns boost across drags, firing, mirroring and skipped paints',()=>{
  for(const mirror of [false,true])for(const heading of [false,true]){
    const {pointer,log,advance,skip}=controls(mirror,heading)
    pointer(0,'pointerdown',1,100)
    pointer(70,'pointermove',1,144)
    pointer(120,'pointerdown',2,630)
    pointer(200,'pointermove',2,710)
    advance(299)
    assert.ok(!log.some(([k])=>k==='boostStart'))
    advance(300)
    pointer(360,'pointermove',1,44)
    pointer(390,'pointerup',2,710)
    skip(6500)
    assert.equal(log.filter(([k])=>k=== (heading?'heading':'steer')).length,2)
    assert.ok(log.some(([k])=>k==='aim'))
    const boosts=()=>log.filter(([k])=>k.startsWith('boost')).flat()
    assert.deepEqual(boosts(),['boostStart'])
    pointer(6700,'pointerup',1,44)
    pointer(6701,'lostpointercapture',1,44)
    assert.deepEqual(boosts(),['boostStart','boostStop'])
    assert.deepEqual(log.at(-1),['steer',0])
  }
})
test('quick taps shoot, canceled holds never launch, blur ends a charged hold exactly once',()=>{
  const {pointer,log,charge,advance,skip,disable}=controls()
  pointer(0,'pointerdown',1,125);pointer(100,'pointerup',1,125)
  pointer(150,'pointerdown',2,125);pointer(449,'pointercancel',2,125)
  skip(500)
  assert.deepEqual(log,[['aim',.4]])
  charge(false)
  pointer(600,'pointerdown',3,125)
  advance(901)
  assert.equal(log.length,1)
  charge(true);skip(965)
  disable();disable()
  assert.deepEqual(log.slice(1),[['boostStart'],['boostStop']])
})

function room(mode){
  const r=new Room(),w=r.world=new World(mode)
  const p=Object.assign(w.join(null,0),{x:0,z:0,x0:0,z0:0,dir:0,shieldEnd:0,t0:0})
  const state={p,tokens:20,refill:Date.now()},ws={close(code){this.code=code}}
  r.clients.set(ws,state)
  w.packet()
  return {w,p,r,ws,send:data=>r.onMessage(ws,state,data)}
}
test('charge, steering and firing use separate acknowledgements even when release beats the first reply',()=>{
  for(const mode of Object.keys(MODES)){
    const {w,p,send}=room(mode),g=new Game({offline:true,mode}),messages=[]
    const t=performance.now()
    g.view.apply(w.packet(p.id),t)
    g.local=null;g.status='live'
    g.ws={readyState:1,send(msg){messages.push(msg);send(msg)},close(){}}
    assert.ok(g.input('steer',.8))
    assert.ok(g.input('aim',1))
    assert.ok(g.input('boostStart'))
    assert.deepEqual(messages,['A1,80','G2,1000','U3,1'])
    assert.ok(g.view.frame(t+10,'live',0).me.boost>0)
    w.step()
    const d=w.packet(),ready=p.ready
    assert.ok(p.dir>0&&p.steps===2&&d.events.some(e=>e.type==='shot'),mode)
    assert.ok(g.input('boostStop'))
    assert.ok(g.input('steer',0))
    g.view.apply(d,t+1000/w.hz)
    const me=g.view.frame(t+1100/w.hz,'live',0).me
    assert.equal(me.boost,0)
    assert.deepEqual(g.view.pending.map(k=>k.seq),[4,5])
    w.step()
    g.view.apply(w.packet(),t+2000/w.hz)
    assert.equal(p.steps,1)
    assert.equal(p.ready,ready)
    assert.deepEqual(g.view.pending,[])
    send('U6,1');w.step()
    assert.equal(p.steps,1)
    g.close()
  }
})
test('release never cuts manual boost, grants recharge or lets a stand-in inherit the press',()=>{
  const {w,r,p,send}=room('multiplayer')
  send('U1,1');send('U2,0');w.step()
  assert.equal(p.ready,0)
  send('B3');w.step()
  const ready=p.ready
  send('U4,0');w.step()
  assert.equal(p.steps,2)
  assert.equal(p.ready,ready)
  w.spawn(p)
  send('U5,1');w.step()
  assert.ok(p.holdActive)
  r.substitute(p,true);w.step()
  assert.equal(p.steps,1)
  assert.equal(p.holdActive,false)
  r.substitute(p,false);w.spawn(p)
  send('U6,1');w.freeze(p);w.spawn(p);w.step()
  assert.equal(p.steps,1)
})
test('malformed boost packets are rejected and commands cannot choose a speed or duration',()=>{
  for(const value of ['U0,1','U2,2','U1,10','U1000000,1','U2,-1','U-1,1','U3,1,50']){
    const {send,ws}=room('easy')
    send(value)
    assert.equal(ws.code,4002,value)
  }
  const {p,w}=room('hyper')
  for(const a of [9,[9,2],[9,-1],[9,1,222],[9,'1']])assert.equal(w.command(p,a),false)
})
test('Relay releases preserve aim, fire and recharge, and cannot activate on foot',()=>{
  const r=new Room(),w=r.world=new Ground('relay',{capacity:2,pregame:false}),p=w.addHuman('A',0)
  const send=action=>w.command(p,'I'+[p.ack+1,40,0,3000,1,0,0,0,action].join(','))
  assert.ok(send(22))
  assert.ok(p.boostUntil>0&&p.held&&p.aim===3&&p.mx===.4)
  const ready=p.boostAt
  assert.ok(send(23))
  assert.equal(p.boostUntil,0)
  assert.equal(p.boostAt,ready)
  send(22);assert.equal(p.boostUntil,0)
  p.boostAt=0;send(2);send(23)
  assert.ok(p.boostUntil>0)
  w.spawn(p);send(22);r.substitute(p,true)
  assert.equal(p.boostUntil,0)
  w.spawn(p);p.bike=false;send(22)
  assert.equal(p.boostUntil,0)
  const feet=new Ground('strike',{pregame:false}),q=feet.addHuman(null,0)
  assert.equal(feet.command(q,'I1,0,0,0,0,0,0,0,22'),false)
})
test('Relay predicts both edges of the press through a delayed reply and a sequence wrap',()=>{
  const w=new Ground('relay',{capacity:2,pregame:false}),p=w.addHuman('A',0)
  const v=new GroundView()
  p.ack=999998
  v.apply(w.packet(p.id),0)
  v.predictBoost(22,999999,1)
  assert.ok(v.frame(10,'live',80).me.boost>0)
  v.apply(w.packet(),20)
  assert.ok(v.frame(22,'live',80).me.boost>0)
  v.predictBoost(23,1,25)
  w.command(p,'I999999,0,0,0,0,0,0,0,22')
  v.apply(w.packet(),50)
  assert.equal(v.frame(52,'live',80).me.boost,0)
  w.command(p,'I1,0,0,0,0,0,0,0,23')
  v.apply(w.packet(),80)
  assert.equal(v.boostInput,null)
  assert.ok(v.frame(82,'live',80).me.boostIn>0)
})
