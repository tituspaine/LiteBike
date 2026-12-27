import test from 'node:test'
import assert from 'node:assert/strict'
import { View } from '../src/net.js'
import { World, DX, DZ } from '../src/sim.js'
import { Room } from '../src/arena.js'

function straight() {
  const w=new World()
  const p=Object.assign(w.join(null,0),{x:0,x0:0,z:110,z0:110,t0:0,dir:0,shieldEnd:0})
  const v=new View()
  w.packet()
  v.apply(w.packet(p.id),19)
  return {w,p,v}
}

// 38 ms nominal round trip. Replay early arrivals and a queued burst
// following a 202 ms packet delay. TCP preserves packet order throughout.
function replay(fps,turns=[]) {
  const {w,p,v}=straight()
  const jitter=[19,4,52,8,70,5,202,15,8,20]
  const queue=[]
  let last=19,command=0,sent=0,heading=0,wrong=0
  const steps=[], lateral=[]
  let prior=null
  for(let frame=0;frame<=fps*5;frame++) {
    const t=19+frame*1000/fps
    while ((w.tick+1)*1000/w.hz<=t) {
      while (sent<turns.length && turns[sent][0]+19<(w.tick+1)*1000/w.hz) {
        w.command(p,turns[sent][1],sent+1)
        sent++
      }
      w.step()
      if (w.tick%3===0) {
        last=Math.max(last,w.tick*1000/w.hz+jitter[(w.tick/3)%10])
        queue.push({at:last,d:w.packet()})
      }
    }
    while(queue.length && queue[0].at<=t) {
      const {d,at}=queue.shift()
      v.apply(d,at)
    }
    while (command<turns.length && turns[command][0]<=t) {
      const [at,action]=turns[command++]
      v.pending.push({seq:command,at,action,tick:v.time(at)})
      heading=(heading+action+4)%4
    }
    const {me,trails}=v.frame(t,'live',38)
    for (let i=0;i<trails.length;i++) {
      const l=trails[i], next=trails[i+1] || me
      assert.ok(l.x===l.x2 || l.z===l.z2)
      assert.ok(Math.abs(l.x2-next.x)+Math.abs(l.z2-next.z)<1e-6)
    }
    if(me.dir!==heading) wrong++
    if (prior && prior.dir===me.dir) {
      const x=me.x-prior.x,z=me.z-prior.z
      steps.push((x*DX[me.dir]+z*DZ[me.dir])*fps/w.hz)
      lateral.push(Math.abs((x*DZ[me.dir]-z*DX[me.dir])*fps/w.hz))
    }
    prior={x:me.x,z:me.z,dir:me.dir}
  }
  return {min:Math.min(...steps),max:Math.max(...steps),wrong,
    sideways:Math.max(...lateral),stalls:steps.filter(s=>s<=0).length,
    rms:Math.sqrt(steps.reduce((sum,s)=>sum+(s-1)**2,0)/steps.length)}
}

const turns=[[319,1],[742,-1],[1295,1],[1610,-1],[2045,1],[2410,-1],[3145,1],[3360,-1],[3770,1],[4195,-1]]
test('10 Hz journal with bursts keeps straight travel continuous at 30, 60 and 120 fps',()=>{
  for (const fps of [30,60,120]) {
    const {min,max,rms,stalls}=replay(fps)
    assert.equal(stalls,0)
    assert.ok(min>.91 && max<1.09 && rms<.03)
  }
})

test('predicted turns take effect on the first frame and ACKs never reverse travel',()=>{
  for (const fps of [30,60,120]) {
    const {min,max,wrong,stalls,sideways}=replay(fps,turns)
    assert.equal(wrong,0)
    assert.equal(stalls,0)
    assert.ok(min>.45 && max<1.63,JSON.stringify({fps,min,max}))
    assert.ok(sideways<.5)
  }
})

test('a network stall holds the prediction until acknowledged, then catches up',()=>{
  const {v,w,p}=straight()
  v.pending.push({seq:1,action:1,at:50,tick:v.time(50)})
  for(let t=50;t<1300;t+=16) assert.equal(v.frame(t,'live',38).me.dir,1)
  w.command(p,1,1)
  for(let i=0;i<39;i++) w.step()
  v.apply(w.packet(),1319)
  const f=v.frame(1319,'live',38)
  assert.deepEqual([f.me.x,f.me.z,f.me.dir],[p.x,p.z,p.dir])
  assert.equal(v.pending.length,0)
})

test('accepted turns reach the wire on their tick ahead of the next idle update',()=>{
  const {w,p}=straight()
  const room=new Room()
  const sent=[]
  const ws={send:text=>sent.push(JSON.parse(text)),readyState:1,bufferedAmount:0}
  Object.assign(room,{world:w,hz:w.hz,interval:3,due:Date.now()+100})
  room.clients.set(ws,{p,sentAck:0,seen:Date.now()})
  w.command(p,1,5)
  try {
    room.run()
    assert.equal(sent.length,1)
    assert.equal(sent[0].tick,1)
    assert.equal(sent[0].moves[0][13],5)
  } finally {clearTimeout(room.timer)}
})

import {GroundView} from '../src/ground-view.js'
test('15 Hz remote ground snapshots move evenly at 60 Hz and turn over north by the short arc',()=>{
  const view=new GroundView()
  const push=(tick,x,dir,extra={})=>view.apply({tick,id:tick?undefined:1,phase:'ready',mode:'strike',events:[],map:0,
    players:[{id:1,x:5,z:0,dir:0},{id:2,x,z:0,dir,...extra}]},tick*1000/30)
  push(0,0,3.95)
  view.frame(0,'live',100)
  const samples=[]
  for(let i=4;i<=24;i++){
    if(i%4===0)push(i/2,i*.1,.05)
    const p=view.frame(i*1000/60,'live',100).players[1]
    if(i===6)assert.ok(p.dir<.001||p.dir>3.999)
    if(samples.length)assert.ok(Math.abs(p.x-samples.at(-1)-.1)<1e-5)
    samples.push(p.x)
    assert.ok(p.history.length<=6)
  }
  assert.ok(Math.abs(view.frame(1100,'live',100).players[1].x-samples.at(-1)-.4)<1e-8)
  push(36,-15,2)
  assert.equal(view.frame(1200,'live',100).players[1].x,-15)
})
