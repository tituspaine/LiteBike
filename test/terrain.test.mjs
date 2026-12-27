import test from 'node:test'
import assert from 'node:assert/strict'
import {Ground,grounded,moveFoot,eyeHeight,sightBlocked} from '../src/ground.js'
import {GroundView} from '../src/ground-view.js'
import {SLAB,terrain,terrainRay,heightAt} from '../src/terrain.js'

const near=(x,y,d=.005)=>assert.ok(Math.abs(x-y)<d,x+' expected '+y)
function walk(map,p,x,z,length,sprint=false){
  const n=Math.round(length*30/(sprint?9.6:6.7))
  const start={...p}
  for(let i=0;i<n;i++)moveFoot(p,x,z,sprint,1/30,map)
  near(Math.hypot(p.x-start.x,p.z-start.z),length,.17)
}
test('all ramps join real walkable roofs and tunnels on both halves, at sprint and walk speed',()=>{
  for(const sign of [-1,1])for(const sprint of [false,true]){
    const a={x:31*sign,z:9}
    walk(0,a,-sign,0,14,sprint)
    near(a.y,5.6)
    walk(0,a,0,-1,18,sprint)
    near(a.y,5.6)
    walk(0,a,sign,0,14,sprint)
    near(a.y,0)
    const b={x:31,z:sign*8}
    walk(1,b,-1,0,31,sprint)
    near(b.y,4.8)
    walk(1,b,-1,0,31,sprint)
    near(b.y,0)
    const c={x:3.5,z:31.5*sign}
    walk(2,c,0,-sign,6.5,sprint)
    near(c.y,2.6)
    walk(2,c,1,0,5.5,sprint)
    walk(2,c,0,-sign,14,sprint)
    near(c.y,6.3)
    walk(2,c,-1,0,18,sprint)
    near(c.y,6.3)
    walk(2,c,0,sign,14,sprint)
    walk(2,c,1,0,5.5,sprint)
    near(c.y,2.6)
    walk(2,c,0,sign,6.5,sprint)
    near(c.y,0)
    assert.equal(grounded(c),true)
  }
})

test('lane beneath a deck stays open, low ceiling stops a jump, steep wedge sides block entry',()=>{
  const p={x:0,z:19}
  walk(2,p,0,1,6)
  p.jump=true
  let peak=0
  for(let i=0;i<30;i++){
    moveFoot(p,0,0,false,1/30,2)
    peak=Math.max(peak,p.y)
  }
  near(peak,2.6-SLAB-1.85)
  near(p.y,0)
  walk(2,p,0,1,5)
  const q={x:24,z:5}
  for(let i=0;i<60;i++)moveFoot(q,0,1,false,1/30,0)
  assert.ok(q.z<7)
  near(q.y,0)
  const flat={x:24,z:5}
  for(let i=0;i<30;i++)moveFoot(flat,0,1,false,1/30,0,[],undefined,false)
  assert.ok(flat.z>11)
  near(flat.y,0)
})

test('jump, slide and free fall use the roof as a floor on the server and in client prediction',()=>{
  const w=new Ground('strike',{map:1,pregame:false,capacity:2})
  const p=w.addHuman()
  Object.assign(p,{x:0,z:8,y:4.8,floor:4.8,shieldEnd:0})
  const v=new GroundView()
  v.apply(w.packet(p.id),0)
  v.frame(0,'live',0)
  v.action(3)
  assert.ok(v.frame(16,'live',0).me.y>4.8)
  w.command(p,'I1,0,0,0,0,0,0,0,3')
  for(let i=1;i<=28;i++){
    w.step()
    const t=i*1000/30
    v.apply(w.packet(),t)
    const f=v.frame(t,'live',0)
    near(f.me.floor,4.8)
    if(i===10)assert.ok(p.y>6&&f.me.y>6)
  }
  near(p.y,4.8)
  assert.ok(grounded(p))
  w.command(p,'I2,100,0,0,0,0,0,0,5')
  w.step()
  near(eyeHeight(p),5.58)
  assert.ok(p.slide)
  for(let i=0;i<25;i++)w.step()
  near(eyeHeight(p),6.35)
  for(let i=3;i<=42;i++){
    w.command(p,'I'+i+',0,-100,0,0,0')
    w.step()
    if(i===16)assert.ok(p.y>0&&p.y<4.8&&p.vy<0)
  }
  near(p.y,0)
  assert.ok(grounded(p))
})

test('solid surfaces stop blind fire through roofs and inclines, exposed ledges allow aimed return fire',()=>{
  const ramp=terrain(0).ramps.find(r=>r.x>0&&r.z>0)
  near(heightAt(ramp,25,9),2.8)
  near(terrainRay(0,31,9,1.55,-1,0,0),.5+1.55*11/5.6)
  near(terrainRay(1,0,8,1.55,0,1,2),(4.8-SLAB-1.55)/2)
  const w=new Ground('snipers',{map:1,capacity:2,pregame:false})
  const a=w.addHuman(),b=w.addHuman()
  const fire=(player,dir,pitch)=>{
    const hits=[]
    w.fire(player,dir,pitch,hits)
    return w.packet().events.find(e=>e.type==='shot')
  }
  Object.assign(a,{x:0,z:8,y:4.8,floor:4.8,shieldEnd:0})
  Object.assign(b,{x:0,z:0,shieldEnd:0})
  assert.equal(sightBlocked(1,[],a,b),false)
  assert.equal(fire(a,0,Math.atan2(-4.8,8)).hit,b.id)
  assert.equal(fire(b,2,Math.atan2(4.8,8)).hit,a.id)
  Object.assign(b,{x:-4,z:8})
  assert.equal(sightBlocked(1,[],a,b),true)
  const stopped=fire(a,3,Math.atan2(-4.8,4))
  assert.equal(stopped.hit,0)
  near(stopped.y2,4.8)
  assert.equal(fire(b,1,Math.atan2(4.8,4)).hit,0)
})

test('bot patrols reach a rooftop on each map by walking the ramp route',()=>{
  const random=Math.random
  let seed=42
  Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  try{
    for(let map=0;map<3;map++){
      const w=new Ground('strike',{map,pregame:false})
      w.populate()
      for(const p of w.riders.values())p.shieldEnd=500
      for(let i=0;i<240;i++)w.step()
      const roof=map===2?6.3:map===1?4.8:5.6
      assert.ok([...w.riders.values()].some(p=>p.floor===roof&&p.watchUntil>w.tick),'map '+map)
    }
  }finally{Math.random=random}
})
