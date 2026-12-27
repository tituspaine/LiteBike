// Integration benchmark. Starts an isolated local workerd process, never
// contacts the published game, and opens one actual WebSocket per rider.
// node test/load.mjs [clients=320] [seconds=15] [mode=multiplayer]     Requires Node 22+.
import WebSocket from 'ws'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { build } from 'esbuild'
import { setTimeout as wait } from 'node:timers/promises'
import { strict as assert } from 'node:assert'
import { CAPACITY, MODES, MIN_RIDERS } from '../src/sim.js'
import { View } from '../src/net.js'

const mode = process.argv[4] || 'multiplayer'
assert.ok(Object.hasOwn(MODES,mode))
const HZ = MODES[mode].hz
const N=Number(process.argv[2] || CAPACITY), duration=Number(process.argv[3] || 15)
assert.ok(Number.isInteger(N) && N>0 && N<=CAPACITY)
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
const firstView=new View(mode)
let bytes=0, sent=0, closed=0, firstTick=0,lastTick=0, watching=false, prev=0, crashes=0
const timers=[]
try {
  const domain=(await mf.ready).host
  const base='ws://'+domain+'/play?mode='+mode+'&name=Load'
  const stats=async()=>await (await fetch('http://'+domain+'/status?mode='+mode)).json()
  async function connect(i) {
    await new Promise((resolve,reject)=>{
      const socket=new WebSocket(base+i+'&color='+i%6+'&model='+i%5+'&kit='+((i+1)%4)+'&rating=999999&speed=99999')
      clients.push(socket)
      const timeout=setTimeout(()=>reject(new Error('Handshake timeout '+i)),15000)
      timeout.unref()
      socket.onerror=()=>reject(new Error('WebSocket failed '+i))
      socket.onclose=e=>{closed++; reject(new Error('Closed during join '+e.code))}
      socket.onmessage=e=>{
        if (e.data==='!') return
        if (e.data[0]==='S') { notices.push([i,JSON.parse(e.data.slice(1))]); return }
        if (!frames[i]) {
          const d=JSON.parse(e.data)
          ids.add(d.id)
          pilotIds[i]=d.id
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
        if (i===0) {
          const t=performance.now(), d=JSON.parse(e.data)
          firstView.apply(d,t)
          firstView.frame(t,'live',0)
          lastTick=d.tick
          if (watching) {
            if (prev) gaps.push(t-prev)
            prev=t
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
  assert.equal(arena.bots,Math.max(mode==='ranked' ? N%2 : 0,MIN_RIDERS-N))
  assert.equal(ids.size,N)
  assert.equal(firstView.humans,N)
  if (N>=2) {
    const payload={type:'test',proof:'one recipient'}
    clients[0].send('S'+JSON.stringify({to:pilotIds[1],from:1234567,payload}))
    for (let i=0; i<30 && !notices.length; i++) await wait(100)
    await wait(150)
    assert.deepEqual(notices,[[1,{from:pilotIds[0],payload}]])
    console.log('Verified transient aliases and targeted signaling.')
  }
  // Spread commands over time instead of sending 320 turns on a single tick.
  let seq=0
  timers.push(setInterval(()=>{
    for(let i=seq%20;i<N;i+=20) {
      const ws=clients[i]
      if(ws.readyState!==1) continue
      const direction=((seq+i)%17===0) ? 'B' : (Math.random()<.5 ? 'L' : 'R')
      ws.send(direction+(seq%100000))
      sent++
    }
    ++seq
  },50))
  const before=frames.slice(), start=performance.now()
  firstTick=lastTick
  watching=true
  await wait(duration*1000)
  watching=false
  const seconds=(performance.now()-start)/1000
  const counts=Array.from(frames,(n,i)=>n-before[i])
  gaps.sort((a,b)=>a-b)
  const hz=(lastTick-firstTick)/seconds
  const result={
    runtime:'local Miniflare / workerd',mode,seconds:+seconds.toFixed(2),connections:N,closed,
    distinctIds:ids.size,inputs:sent,crashes,
    simulationHz:+hz.toFixed(2),minUpdatesPerSec:+(Math.min(...counts)/seconds).toFixed(2),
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
  console.log('Verified idle shutdown.')
} finally {
  for (const timer of timers) clearInterval(timer)
  for (const ws of clients) ws.close()
  await mf.dispose()
}
