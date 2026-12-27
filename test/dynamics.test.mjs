import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Chase} from '../src/dynamics.js'
import {Pacing} from '../src/pacing.js'
import {View} from '../src/net.js'

const live=()=>({id:3,deaths:0,x:0,z:0,dir:0,speed:30,steering:0,boost:0})

test('steady camera covers full forward distance, then damps a sub-metre correction',()=>{
  const c=new Chase(),p=live()
  c.reset(p)
  for(let i=0;i<120;i++){
    p.z-=.5
    c.step(p,1/60)
    assert.equal(c.z,p.z)
  }
  p.x=.75;p.z-=.5
  c.step(p,1/60)
  assert.ok(c.x>0&&c.x<.3)
  for(let i=0;i<30;i++){p.z-=.5;c.step(p,1/60)}
  assert.ok(Math.abs(p.x-c.x)<.001)
  p.x+=4
  c.step(p,1/60)
  assert.equal(c.x,p.x)
})

test('cornering takes the short path at north and bank resets after a crash',()=>{
  const c=new Chase(),p=live()
  p.dir=3.99;c.reset(p)
  p.steering=1;p.dir=.01
  c.step(p,1/60)
  assert.ok(Math.abs(c.yaw+2*Math.PI)<.02&&c.bank<0)
  for(let i=0;i<22;i++)c.step(p,1/30)
  assert.ok(c.bank<-.5&&c.bank>-.62)
  p.deaths++;p.z=20;p.steering=0;p.dir=1
  c.step(p,1/60)
  assert.equal(c.x,p.x);assert.equal(c.z,p.z);assert.equal(c.bank,0)
  assert.equal(c.yaw,-Math.PI/2)
  p.steering=1;p.boost=1
  c.step(p,1/60,true)
  assert.equal(c.bank,0);assert.equal(c.fork,0)
})

test('adaptive resolution reacts to seven consecutive misses and ignores tab suspension',()=>{
  const p=new Pacing()
  let t=100,limit=p.frame(t,1.28,1.52)
  for(let i=0;i<6;i++)limit=p.frame(t+=33,limit,1.52)
  assert.equal(limit,1.28)
  limit=p.frame(t+=33,limit,1.52)
  assert.ok(limit<1.28)
  assert.equal(p.fps,30);assert.equal(p.p95,33);assert.equal(p.drops,7)
  assert.equal(p.frame(t+4000,limit,1.52),limit)
})

test('curved trail journal reuses static geometry and invalidates it on clear',()=>{
  const v=new View('multiplayer')
  const packet={id:2,add:[],remove:[],moves:[],tick:30,size:110,round:1,roundEnd:5400,
    lines:Array.from({length:800},(_,i)=>[i%2+1,i%2,i,i+1,i,4,i+1,4]),events:[]}
  v.apply(packet,1000)
  assert.equal(v.frame(1000).trails.length,800)
  let writes=0
  const record=v.segment.bind(v)
  v.segment=(...args)=>{writes++;record(...args)}
  v.frame(1016)
  assert.equal(writes,0)
  v.apply({...packet,id:undefined,tick:31,lines:[[2,1,801,802,2,3,4,5]]},1033)
  assert.equal(v.frame(1033).trails.length,801)
  assert.equal(writes,1)
  v.apply({...packet,id:undefined,tick:32,lines:[],clears:[1]},1066)
  const f=v.frame(1066)
  assert.equal(f.trails.length,401)
  assert.ok(f.trails.every(l=>l.id===2))
})
