import test from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'
import {build} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import WebSocket from 'ws'
import {Ground,covers,guns,isGround,moveGround} from '../src/ground.js'
import {modeOf} from '../src/sim.js'

const advance=(w,n)=>{while(n-->0)w.step()}
function duel(mode='strike',weapon=0){
  const w=new Ground(mode,{capacity:2,map:0,pregame:false})
  const a=w.addHuman(null,3,0,0,1,weapon),b=w.addHuman(null,3,0,0,2,0)
  Object.assign(a,{x:0,z:5,shieldEnd:0})
  Object.assign(b,{x:0,z:-5,shieldEnd:0})
  return {w,a,b}
}

test('ground modes reserve distinct rooms, private sides, unique paints and six seats',()=>{
  for(const mode of ['outpost','strike','solo','snipers']){
    assert.ok(isGround(mode))
    assert.equal(modeOf(mode),mode)
    for(const capacity of [2,4,6]){
      const w=new Ground(mode,{capacity,map:0})
      w.populate()
      const roster=Array.from({length:capacity},(_,i)=>w.addHuman(null,4,0,0,i<capacity/2?2:1,9))
      assert.equal(new Set(roster.map(p=>p.color)).size,capacity)
      assert.equal(w.addHuman(),null)
      for(const [i,p] of roster.entries()){
        assert.equal(p.team,mode==='solo'?0:i<capacity/2?2:1)
        assert.equal(p.weapon,mode==='snipers'?3:0)
      }
      w.leave(roster[0]);w.populate()
      assert.equal(w.packet().players.filter(p=>p.bot).length,1)
      assert.equal(w.addHuman(null,0,0,0,2).team,mode==='solo'?0:2)
    }
  }
  const w=new Ground('strike')
  w.populate()
  assert.notEqual(w.addHuman(null,0).team,w.addHuman(null,2).team)
  assert.equal(modeOf('constructor'),'multiplayer')
})

test('movement prediction uses the same slide collision, diagonal cap and glass breach as the server',()=>{
  const p={x:0,z:0}
  moveGround(p,1,1,.2,0)
  assert.ok(Math.abs(Math.hypot(p.x,p.z)-6.7*.2)<1e-8)
  Object.assign(p,{x:15,z:0})
  for(let i=0;i<4;i++)moveGround(p,1,0,.33,0)
  assert.ok(p.x<17)
  const panel=covers(0).findIndex(b=>b[0]===17&&b[5]==='glass')
  moveGround(p,1,0,.33,0,[panel])
  assert.ok(p.x>17)
  for(let i=0;i<90;i++)moveGround(p,1,0,1/30,0,[panel])
  assert.ok(p.x<32)
})

test('invalid input and stale controls cannot teleport, fire, or keep walking',()=>{
  const {w,a}=duel()
  for(const msg of ['I1,0,0,0,9,0','I0,0,0,0,0,0','I1,-101,0,0,0,0','I1,0,0,0,0,0,0,901',
    'I1,0,0,0,0,0,0,-901','I1,0,0,4000,1,1','F2','I1,0,0,0,1,1,1,0,9',null])
    assert.equal(w.command(a,msg),false)
  assert.equal(a.ack,0)
  assert.ok(w.command(a,'I999999,100,0,0,1,0'))
  assert.ok(w.command(a,'I1,100,0,0,1,0,0,0'))
  assert.ok(w.command(a,'I999998,0,0,0,0,0'))
  assert.equal(a.ack,1)
  advance(w,20)
  assert.ok(Math.abs(a.x-10*6.7/30)<.001)
  assert.equal(w.packet().events.length,4)
  advance(w,10)
  assert.equal(w.packet().events.length,0)
})

test('a quick released tap retains its original pitch, headshot and direction for one round',()=>{
  const {w,a,b}=duel()
  w.command(a,'I1,0,0,0,2,0,0,25')
  w.command(a,'I2,0,0,2000,0,0')
  advance(w,10)
  const events=w.packet().events
  assert.equal(events.length,1)
  assert.equal(events[0].head,true)
  assert.equal(events[0].hit,b.id)
  assert.ok(b.hp<100-guns[0].damage)
  const hp=b.hp
  w.command(a,'I3,0,0,0,2,0,0,240')
  w.step()
  assert.equal(w.packet().events[0].hit,0)
  assert.equal(b.hp,hp)
  b.team=1
  w.command(a,'I4,0,0,0,2,0')
  advance(w,4)
  assert.equal(w.packet().events[0].hit,0)
  assert.equal(b.hp,hp)
})

test('braced solids stop Atlas, glass breaks under fire and pierced panels reduce damage',()=>{
  const shot=(weapon,x,z,x2)=>{
    const {w,a,b}=duel('strike',weapon)
    Object.assign(a,{x,z});Object.assign(b,{x:x2,z})
    w.command(a,'I1,0,0,1000,2,0');w.step()
    return {w,a,b,e:w.packet().events[0]}
  }
  const wall=shot(3,12,10,23)
  assert.equal(wall.e.hit,0);assert.equal(wall.b.hp,100)
  assert.equal(wall.e.impacts[0].broke,false)
  const glass=shot(3,12,0,23)
  assert.equal(glass.e.impacts[0].broke,true)
  assert.equal(glass.e.hit,glass.b.id)
  assert.ok(glass.b.hp>0&&glass.b.hp<100)
  const panel=duel('strike',3)
  Object.assign(panel.a,{x:11,z:2});Object.assign(panel.b,{x:11,z:12})
  panel.w.command(panel.a,'I1,0,0,2000,2,0')
  panel.w.step()
  const pierced=panel.w.packet().events[0]
  assert.equal(pierced.hit,panel.b.id)
  assert.equal(covers(0)[pierced.impacts[0].i][5],'panel')
  assert.ok(pierced.damage<glass.e.damage)
  const {w,a,b,e}=shot(0,12,0,23)
  assert.equal(e.impacts[0].broke,false)
  for(let i=2;i<=3;i++){
    w.command(a,'I'+i+',0,0,1000,2,0');advance(w,3)
    if(i===2)assert.equal(w.packet().events[0].impacts[0].broke,true)
  }
  assert.equal(b.hp,100-guns[0].damage)
  assert.deepEqual(w.packet().broken,[e.impacts[0].i])
})

test('reloads and sidearm swaps preserve separate magazines, snipers never get a pistol',()=>{
  const {w,a}=duel()
  w.command(a,'I1,0,0,0,2,0');w.step()
  w.command(a,'I2,0,0,0,0,0,1');advance(w,10)
  assert.equal(a.weapon,4)
  w.command(a,'I3,0,0,0,2,0');advance(w,8)
  const me=()=>w.packet().players[0]
  assert.equal(me().ammo,guns[4].mag-1)
  w.command(a,'I4,0,0,0,0,0,1');w.step()
  assert.equal(me().ammo,guns[0].mag-1)
  w.command(a,'I5,0,0,0,0,1');w.step()
  assert.ok(me().reload>1)
  advance(w,50)
  assert.equal(me().ammo,guns[0].mag)
  const match=duel('snipers')
  match.w.command(match.a,'I1,0,0,0,0,0,1')
  match.w.step()
  assert.equal(match.a.weapon,3)
})

test('simultaneous sniper trades, dead controls, three-second spawn and protection',()=>{
  const {w,a,b}=duel('snipers')
  w.command(a,'I1,0,0,0,2,0');w.command(b,'I1,0,0,2000,2,0');w.step()
  assert.deepEqual(w.packet().scores,[1,1])
  assert.equal(a.hp+b.hp,0)
  advance(w,89);w.command(a,'I2,0,0,0,2,0')
  assert.equal(w.packet().players[0].dead,true)
  advance(w,2)
  const s=w.packet()
  assert.ok(s.players[0].shield>0)
  assert.equal(s.players[0].hp,100)
  assert.deepEqual(s.events,[])
})

test('only uncontested seconds win outpost even with more eliminations on the other team',()=>{
  const {w,a,b}=duel('outpost')
  a.z=0;b.z=1;b.kos=50
  advance(w,30)
  assert.equal(w.zone.contested,true)
  assert.deepEqual(w.scores,[0,0])
  b.z=9;advance(w,30)
  assert.deepEqual(w.scores,[1,0])
  advance(w,840)
  assert.equal(w.zone.z,-19)
  w.until=w.tick+1;w.step()
  assert.equal(w.phase,'end');assert.equal(w.winner,1)
  advance(w,270)
  assert.equal(w.phase,'ready')
  advance(w,90)
  assert.equal(w.phase,'live')
  assert.equal(w.packet().remaining,180)
  assert.deepEqual(w.scores,[0,0])
  assert.equal(b.kos,0)
})

test('bots investigate a blocked route, breach the panel and acquire the exposed enemy',()=>{
  const {w,a,b}=duel('outpost')
  Object.assign(a,{x:11,z:2,bot:true})
  Object.assign(b,{x:11,z:11})
  w.bot(a)
  assert.equal(a.focus,0)
  assert.equal(a.sighting,null)
  const cover=covers(w.map).findIndex(wall=>wall[5]==='panel'&&wall[0]>0&&wall[1]>0)
  w.broken.push(cover)
  w.bot(a)
  assert.equal(a.focus,b.id)
  const m=duel('outpost')
  Object.assign(m.a,{x:22,z:0,bot:true})
  Object.assign(m.b,{x:-25,z:22})
  advance(m.w,55)
  assert.ok(m.w.broken.length)
  assert.ok(m.a.x<17)
})

test('private ground websocket peers observe the same shot and voice setup stays directed',async t=>{
  const bundle=await build({entryPoints:['src/worker.js'],format:'esm',write:false,bundle:true,define:{__ASSETS__:'{}'}})
  const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:bundle.outputFiles[0].text,
    compatibilityDate:'2025-12-01',durableObjects:{GAME:{className:'Arena',useSQLite:true}},host:'127.0.0.1',port:0}))
  const all=[]
  t.after(async()=>{for(const w of all)w.terminate();await mf.dispose()})
  const origin=(await mf.ready).origin
  async function open(path){
    const s=new WebSocket(origin.replace('http:','ws:')+path,{origin})
    all.push(s)
    const packets=[]
    let error
    s.on('error',e=>{error=e})
    s.on('message',p=>packets.push(String(p).startsWith('S')?JSON.parse(String(p).slice(1)):JSON.parse(p)))
    async function receive(predicate){
      const end=Date.now()+12000
      while(Date.now()<end){
        if(error)throw error
        while(packets.length){
          const d=packets.shift()
          if(d.type==='error')assert.fail(d.message)
          if(predicate(d))return d
        }
        await wait(10)
      }
      assert.fail('socket packet timed out')
    }
    const first=await receive(()=>true)
    return {first,receive,send:d=>s.send(typeof d==='string'?d:JSON.stringify(d))}
  }
  const code=crypto.randomUUID().replaceAll('-',''),path='/party?party='+code
  const a=await open(path+'&create=1&mode=snipers&capacity=2&map=1')
  const b=await open(path)
  assert.equal(a.first.mode,'snipers')
  b.send({type:'ready',ready:true})
  await a.receive(d=>d.players.some(p=>p.ready))
  a.send({type:'start'})
  const [one,two]=await Promise.all([a,b].map(async lobby=>{
    const {ticket}=await lobby.receive(d=>d.type==='launch')
    return open('/play?party='+code+'&ticket='+ticket+'&mode=snipers&weapon=0&side=1')
  }))
  const id=one.first.id
  assert.notEqual(id,two.first.id)
  const peers=[one,two]
  const live=await Promise.all(peers.map(p=>p.receive(d=>d.phase==='live'&&!d.players.some(p=>p.bot))))
  const rows=live[0].players
  assert.deepEqual(rows.map(p=>p.team).sort(),[1,2])
  assert.ok(rows.every(p=>p.weapon===3))
  assert.equal(live[0].map,1)
  const from=rows.find(p=>p.id===id)
  one.send('S'+JSON.stringify({to:two.first.id,payload:{type:'ask'}}))
  const direct=await two.receive(d=>!!d.payload)
  assert.equal(direct.from,id)
  one.send('I1,'+(from.x<0?80:-80)+',0,1500,2,0,1,200')
  const shots=await Promise.all(peers.map(p=>p.receive(d=>d.events?.some(e=>e.id===id&&e.type==='shot'))))
  assert.deepEqual(shots[0],shots[1])
  const row=shots[0].players.find(p=>p.id===id)
  assert.deepEqual([row.ack,row.ammo,row.weapon,row.dir,row.pitch],[1,4,3,1.5,.2])
  assert.notEqual(row.x,from.x)
})


test('a first shot allows up to 100 ms of strafe history but never a target behind fresh cover',()=>{
  for(const frames of [3,5]){
    const {w,a,b}=duel()
    w.command(b,'I1,100,0,0,0,0')
    advance(w,frames-1)
    w.command(a,'I1,0,0,0,2,0')
    w.step()
    assert.equal(w.packet().events[0].hit,frames===3?b.id:0)
  }
  const {w,a,b}=duel()
  Object.assign(a,{x:5.48,z:0});Object.assign(b,{x:5.48,z:9.3})
  w.command(b,'I1,100,0,0,0,0')
  advance(w,2)
  w.command(a,'I1,0,0,2000,2,0')
  w.step()
  assert.equal(w.packet().events[0].hit,0)
})
