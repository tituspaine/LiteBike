// Integration benchmark. Starts an isolated local workerd process, never
// contacts the published game, and opens one actual WebSocket per rider.
// node test/load.mjs [clients=36] [seconds=15] [mode=multiplayer]     Requires Node 22+.
import WebSocket from 'ws'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { build } from 'esbuild'
import { setTimeout as wait } from 'node:timers/promises'
import { strict as assert } from 'node:assert'
import { CAPACITY, MODES, MIN_SIZE } from '../src/sim.js'
import { View } from '../src/net.js'

const mode = process.argv[4] || 'multiplayer'
assert.ok(Object.hasOwn(MODES,mode))
const HZ = MODES[mode].hz
const N=Number(process.argv[2] || 36), duration=Number(process.argv[3] || 15)
assert.equal(CAPACITY,6)
assert.ok(Number.isInteger(N) && N>0 && N<=54*CAPACITY,'Choose between 1 and 324 clients')
assert.ok(Number.isFinite(duration) && duration>=3 && duration<=600)
const built = await build({ stdin: {contents:`
  export { Arena } from './src/arena.js'
  export default { fetch(req,env) { return env.GAME.get(env.GAME.idFromName('test')).fetch(req) } }
`,resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'browser' })
const mf=new Miniflare(convertV4MiniflareOptions({
  modules:true,script:built.outputFiles[0].text,compatibilityDate:'2025-12-01',
  durableObjects:{ GAME:{className:'Arena',useSQLite:true} },host:'127.0.0.1',port:0,
}))
const notices=[], pilotIds=[], clients=[], ids=new Set(), frames=new Uint32Array(N), gaps=[]
const assignments=[], rooms=new Map(), quick=[]
const expectedRooms=Math.ceil(N/CAPACITY)
const capacityCheck=async url=>{
  const ws=new WebSocket(url)
  try {
    const code=await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(new Error('Timed out checking full room')),5000)
      timeout.unref()
      ws.onclose=e=>{ clearTimeout(timeout);resolve(e.code) }
      ws.onerror=()=>reject(new Error('Unexpected overflow handshake error'))
      ws.onmessage=()=>reject(new Error('Full room admitted an extra client'))
    })
    assert.equal(code,4004)
  } finally {ws.close()}
}
let bytes=0, sent=0, closed=0, watching=false, crashes=0
const timers=[]
try {
  const domain=(await mf.ready).host
  const base='ws://'+domain+'/play?mode='+mode+'&name=Load'
  const stats=async()=>await (await fetch('http://'+domain+'/status?mode='+mode)).json()
  async function connect(i) {
    await new Promise((resolve,reject)=>{
      const socket=new WebSocket(base+i+'&color='+i%6+'&model='+i%5+'&kit='+((i+1)%4)+'&rating=999999&speed=99999')
      clients[i]=socket
      const timeout=setTimeout(()=>reject(new Error('Handshake timeout '+i)),15000)
      timeout.unref()
      socket.onerror=()=>reject(new Error('WebSocket failed '+i))
      socket.onclose=e=>{closed++; reject(new Error('Closed during join '+e.code))}
      socket.onmessage=e=>{
        if (e.data==='!') return
        if (e.data[0]==='Q') {quick.push([i,e.data]);return}
        if (e.data[0]==='S') { notices.push([i,JSON.parse(e.data.slice(1))]); return }
        if (!frames[i]) {
          const d=JSON.parse(e.data)
          assert.match(d.room,/^[0-9a-f]{12}$/)
          assert.equal(d.add.length,CAPACITY)
          assert.equal(d.size,MIN_SIZE)
          let room=rooms.get(d.room)
          if (!room) {
            room={code:d.room,members:[],view:new View(mode),tick:0}
            rooms.set(d.room,room)
          }
          room.members.push(i)
          assert.ok(room.members.length<=CAPACITY,'More than six human riders in a room')
          assignments[i]=room
          ids.add(d.room+':'+d.id)
          pilotIds[i]=d.id
          if(d.pregame?.phase==='vote')socket.send('V'+d.pregame.choices[i%2])
          assert.equal(new Set(d.add.map(row=>row[2])).size,CAPACITY,'Riders must have unique trail colors')
          const own=d.add.find(a=>a[0]===d.id)
          assert.deepEqual(own.slice(4,6),[i%5,(i+1)%4])
          assert.match(own[1],/^Pilot-[0-9]+$/)
          assert.ok(!e.data.includes('Load'+i))
          if (mode==='ranked') {
            const self=d.moves.find(m=>m[0]===d.id)
            assert.equal(self[14],1000)
            assert.ok(self[17]>0)
          }
          clearTimeout(timeout)
          resolve()
        }
        frames[i]++
        const room=assignments[i]
        // Decode one complete stream per room. Keep peer IDs room-scoped.
        if (room.members[0]===i) {
          const t=performance.now(), d=JSON.parse(e.data)
          room.view.apply(d,t)
          room.view.frame(t,'live',0)
          assert.equal(room.view.rows.size,CAPACITY)
          assert.ok(room.view.humans<=CAPACITY)
          room.tick=d.tick
          if (watching) {
            if (room.prev) gaps.push(t-room.prev)
            room.prev=t
            crashes+=d.events.filter(k=>k.type==='crash').length
          }
        }
        if (watching) bytes+=e.data.length // Protocol is ASCII for this workload.
      }
    })
  }
  for(let start=0;start<N;start+=20)
    await Promise.all(Array.from({length:Math.min(20,N-start)},(_,i)=>connect(i+start)))
  await wait(200)
  const arena=await stats()
  assert.equal(arena.mode,mode)
  assert.equal(arena.speed,HZ)
  assert.equal(arena.humans,N)
  assert.equal(arena.capacity,CAPACITY)
  assert.equal(arena.rooms,expectedRooms)
  assert.equal(rooms.size,expectedRooms)
  assert.equal(arena.bots,expectedRooms*CAPACITY-N)
  assert.equal(ids.size,N)
  const expected=[], order=(a,b)=>a[0]-b[0]
  for (const room of rooms.values()) {
    assert.equal(room.view.room,room.code)
    assert.equal(room.view.humans,room.members.length)
    const actualHumans=[...room.view.rows.values()].filter(p=>!p.bot).map(p=>p.id)
    assert.deepEqual(new Set(actualHumans),new Set(room.members.map(i=>pilotIds[i])))
    const [sender,target]=room.members
    if (target===undefined) continue
    // Rooms recycle numeric pilot IDs. Distinct payloads and recipient socket
    // indexes detect accidental crossover even if every room has a pilot 8.
    const payload={type:'test',proof:room.code}
    clients[sender].send('S'+JSON.stringify({to:pilotIds[target],from:1234567,payload}))
    expected.push([target,{from:pilotIds[sender],payload}])
  }
  const first=rooms.values().next().value
  if (first.members.length===CAPACITY) await capacityCheck(base+'overflow&room='+first.code)
  const speaker=first.members[0]
  clients[speaker].send('Q3')
  for(let i=0;i<40 && (notices.length<expected.length || quick.length<first.members.length);i++)await wait(50)
  await wait(120)
  function assertIsolated(){
    assert.deepEqual(notices.sort(order),expected.sort(order),'Unexpected cross-room or misdirected signal')
    assert.deepEqual(quick.sort(order),first.members.map(i=>[i,'Q3:'+pilotIds[speaker]]).sort(order),
      'Quick signals escaped their room or missed a rider')
  }
  assertIsolated()
  console.log('Verified transient aliases, room capacity, peer delivery and room isolation.')
  // Benchmark active play, excluding the ballot, team introductions and countdown.
  timers.push(setInterval(()=>{
    for(const ws of clients)if(ws.readyState===1)ws.send('?')
  },3000))
  const deadline=Date.now()+30000
  while([...rooms.values()].some(room=>room.view.pregame)){
    assert.ok(Date.now()<deadline,'Room failed to launch')
    assert.equal(closed,0)
    await wait(50)
  }
  // Spread commands over time instead of sending every turn on the same tick.
  let seq=0
  timers.push(setInterval(()=>{
    for(let i=seq%5;i<N;i+=5) {
      const ws=clients[i]
      if(ws.readyState!==1) continue
      const frame=Math.floor(seq/5)+i
      const pulse=frame%9
      const ticket=seq%100000+1
      if(pulse===0)ws.send('B'+ticket)
      else if(pulse===1||pulse===4)ws.send('A'+ticket+','+(frame%2===0?-60:68))
      else if(pulse===3||pulse===7)ws.send('A'+ticket+',0')
      else if(pulse===6)ws.send((Math.random()<.5?'L':'R')+ticket)
      else ws.send('G'+ticket+','+((frame*855)%4000))
      sent++
    }
    ++seq
  },50))
  const before=frames.slice(), start=performance.now()
  for(const room of rooms.values())room.firstTick=room.tick
  watching=true
  await wait(duration*1000)
  watching=false
  const seconds=(performance.now()-start)/1000
  const counts=Array.from(frames,(n,i)=>n-before[i])
  gaps.sort((a,b)=>a-b)
  const rates=[...rooms.values()].map(r=>(r.tick-r.firstTick)/seconds)
  const hz=Math.min(...rates)
  assertIsolated()
  const result={
    runtime:'local Miniflare / workerd',mode,seconds:+seconds.toFixed(2),connections:N,closed,
    rooms:rooms.size,capacityPerRoom:CAPACITY,distinctRoomRiderIds:ids.size,inputs:sent,crashes,
    slowestRoomHz:+hz.toFixed(2),minUpdatesPerSec:+(Math.min(...counts)/seconds).toFixed(2),
    updatesPerSec:+(counts.reduce((a,b)=>a+b,0)/N/seconds).toFixed(2),
    clientPayloadKiBPerSec:+(bytes/1024/N/seconds).toFixed(1),
    p95UpdateGapMs:+gaps[Math.floor(gaps.length*.95)]?.toFixed(1),
  }
  console.log(JSON.stringify(result,null,2))
  assert.equal(closed,0)
  assert.ok(Math.min(...counts) > seconds*7.5, 'slowest client below 75% cadence')
  assert.ok(hz>HZ*.8,'simulation below 80% cadence')
  for (const timer of timers) clearInterval(timer)
  for (const ws of clients) ws.close(1000)
  await wait(600)
  const idle=await stats()
  assert.equal(idle.humans,0)
  assert.equal(idle.bots,0)
  assert.equal(idle.rooms,0)
  console.log('Verified idle shutdown.')
} finally {
  for (const timer of timers) clearInterval(timer)
  for (const ws of clients) ws.close()
  await mf.dispose()
}
