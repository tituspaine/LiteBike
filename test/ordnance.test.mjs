import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Ground} from '../src/ground.js'
import {obscured} from '../src/ordnance.js'
import {tape} from '../src/film.js'

function game(mode='strike'){
  const w=new Ground(mode,{pregame:false,map:0})
  const a=w.addHuman(null,0,0,0,1,0),b=w.addHuman(null,1,0,0,2,0)
  Object.assign(a,{x:0,z:0,shieldEnd:0})
  Object.assign(b,{x:0,z:-14,shieldEnd:0})
  return {w,a,b}
}
function run(w,n){while(n-->0)w.step()}
function press(w,p,action,yaw=0,pitch=0,shot=0){
  return w.command(p,'I'+[p.ack+1,0,0,yaw,shot,0,0,pitch,action].join(','))
}

test('frag uses a server fuse and falloff, protects allies and records a tactical replay',()=>{
  const {w,a,b}=game()
  const ally=w.addHuman(null,2,0,0,1,0),far=w.addHuman(null,3,0,0,2,0)
  Object.assign(ally,{x:0,z:-14,shieldEnd:0})
  Object.assign(far,{x:4,z:-14,shieldEnd:0})
  const reel=tape()
  press(w,a,8)
  assert.equal(a.frag,0)
  press(w,a,6)
  assert.equal(a.mine,1)
  for(let t=1;t<=63;t++){
    w.step()
    const f=w.packet()
    reel.capture({...f,me:f.players[0]},t/30)
    if(t===62){
      assert.equal(b.hp,100)
      assert.equal(f.devices.length,1)
      assert.equal(f.devices[0].kind,'frag')
    }
    if(t===63){
      const blast=f.events.find(e=>e.type==='explode')
      assert.ok(blast.damage>=130)
      assert.equal(blast.hits.length,2)
      assert.equal(f.events.find(e=>e.type==='ko').kind,'frag')
      assert.equal(f.devices.length,0)
    }
  }
  assert.equal(a.kos,1)
  assert.equal(b.hp,0)
  assert.ok(far.hp<100&&far.hp>0)
  assert.equal(ally.hp,100)
  assert.equal(reel.clip.label,'FRAG GRENADE')
  assert.ok(reel.clip.frames.some(f=>f.devices.some(d=>d[2]==='frag')))
  assert.equal(reel.clip.frames.at(-1).blasts[0][2],'frag')
  press(w,a,8);w.step()
  assert.equal(w.packet().devices.length,0)
})

test('a trip mine sticks to glass and a player behind glass is safe until they cross to the same side',()=>{
  const {w,a,b}=game()
  Object.assign(a,{x:13,z:0})
  Object.assign(b,{x:17.8,z:0})
  press(w,a,6,1000)
  run(w,11)
  const {devices:[mine]}=w.packet()
  assert.equal(mine.stuck,true)
  assert.equal(mine.nx,-1)
  assert.equal(mine.armed,false)
  run(w,20)
  assert.equal(w.packet().devices[0].armed,true)
  assert.equal(b.hp,100)
  b.x=16.1
  w.step()
  const f=w.packet()
  assert.equal(b.hp,0)
  assert.equal(a.hp,100)
  assert.equal(f.events.find(e=>e.type==='ko').kind,'mine')
  assert.ok(f.broken.includes(16))
  assert.equal(f.devices.length,0)
})

test('aiming down places a mine nearby, a bullet can disarm it before approach',()=>{
  const {w,a,b}=game()
  press(w,a,6,0,-800)
  run(w,32)
  const d=w.packet().devices[0]
  assert.ok(d.z<0&&d.z>-2&&d.ny===1&&d.armed&&d.y<.1)
  a.x=4
  const pitch=Math.round(1000*Math.atan2(d.y-1.55,d.z-b.z))
  press(w,b,0,2000,pitch,2)
  w.step()
  const f=w.packet()
  assert.equal(f.devices.length,0)
  assert.equal(f.events.filter(e=>e.type==='disarm').length,1)
  assert.equal(f.events.filter(e=>e.type==='explode').length,0)
})

test('veteran bots must see a mine and react to it, novice bots get no detection',()=>{
  const {w,a,b}=game()
  press(w,a,6,0,-800)
  run(w,32)
  a.shieldEnd=w.tick+90
  Object.assign(b,{x:0,z:-7,dir:2,bot:true,skill:'novice'})
  assert.equal(w.ordnance.scan(w,b),null)
  b.skill='ace'
  assert.ok(w.ordnance.scan(w,b))
  b.dir=0
  assert.equal(w.ordnance.scan(w,b),null)
  b.dir=2
  w.ordnance.clouds.push({x:0,z:-4,y:1,r:2})
  assert.equal(w.ordnance.scan(w,b),null)
  w.ordnance.clouds=[]
  w.bot(b)
  assert.equal(b.held,false)
  run(w,22)
  const f=w.packet()
  assert.equal(f.devices.length,0)
  assert.ok(f.events.some(e=>e.type==='disarm'&&e.by===b.id))
})

test('a smoke screen masks targets for bots and aim assist but does not physically stop shots',()=>{
  const {w,a,b}=game()
  b.z=-20
  press(w,a,7);run(w,60)
  const f=w.packet()
  assert.ok(f.clouds[0].r>=4)
  assert.equal(obscured(f.clouds,f.players[0],f.players[1]),true)
  assert.equal(obscured(f.clouds,a,{x:9,z:2}),false)
  b.bot=true
  w.bot(b)
  assert.equal(b.focus,0)
  assert.equal(b.sighting,null)
  b.bot=false;b.mx=b.mz=0
  press(w,a,0,0,0,2);w.step()
  assert.equal(w.packet().events.find(e=>e.type==='shot').hit,b.id)
  run(w,219)
  assert.equal(w.packet().clouds.length,0)
  w.bot(b)
  assert.equal(b.focus,a.id)
})

test('dead input only changes the next kit, and a 10 second respawn restores inventory once',()=>{
  const {w,a,b}=game()
  press(w,b,6,1000)
  press(w,a,8);run(w,63)
  const f=w.packet()
  assert.equal(f.players[1].respawn,10)
  assert.equal(b.mine,0)
  const {x,z}=b
  assert.ok(w.command(b,'I2,100,100,0,2,1,1,0,15'))
  assert.ok(w.command(b,'I3,100,100,0,1,1,1,0,8'))
  assert.equal(w.command(b,'I4,100,100,0,1,1,1,0,22'),false)
  run(w,299)
  assert.ok(!b.hp&&!b.held&&!b.load&&!b.swap&&!b.speed)
  assert.deepEqual([b.x,b.z],[x,z])
  assert.equal(b.primary,1)
  assert.equal(b.mod,2)
  assert.equal(b.weapon,0)
  w.step()
  assert.equal(b.weapon,1)
  assert.equal(b.rounds[0],45)
  assert.equal(b.mine,1)
  assert.equal(b.frag,1)
  press(w,b,10)
  assert.equal(b.primary,1)
})

test('quick throws are bounded and mode restrictions cannot be bypassed through input',()=>{
  const {w,a}=game('snipers')
  press(w,a,6);press(w,a,8)
  assert.equal(w.packet().devices.length,0)
  press(w,a,7)
  assert.equal(w.packet().devices.length,1)
  w.leave(a)
  assert.equal(w.packet().devices.length,0)
  const relay=game('relay')
  press(relay.w,relay.a,8)
  assert.ok(relay.a.frag)
  const range=game('range')
  press(range.w,range.a,8)
  assert.equal(range.a.frag,0)
  run(range.w,150)
  assert.equal(range.a.frag,1)
  range.w.reset()
  assert.equal(range.w.packet().devices.length,0)
})
