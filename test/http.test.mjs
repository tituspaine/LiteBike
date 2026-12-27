// Exercise the real Worker router and Durable Object on loopback only.
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { on, once } from 'node:events'
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import WebSocket from 'ws'

let mf, origin
before(async()=>{
  const bundle=await build({entryPoints:['src/worker.js'],bundle:true,format:'esm',write:false,define:{__ASSETS__:'{}'}})
  mf=new Miniflare(convertV4MiniflareOptions({
    modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2025-12-01',
    durableObjects:{GAME:{className:'Arena',useSQLite:true}},host:'127.0.0.1',port:0,
  }))
  origin=(await mf.ready).origin
})
after(async()=>{await mf?.dispose()})

test('UTC day echoes a fresh nonce, forbids caching and rejects malformed challenges',async()=>{
  for(const suffix of ['', '?nonce=bogus']) assert.equal((await fetch(origin+'/day'+suffix)).status,400)
  for(const nonce of [crypto.randomUUID(),crypto.randomUUID()]){
    const before=Math.floor(Date.now()/86400000)
    const res=await fetch(origin+'/day?nonce='+nonce)
    assert.equal(res.status,200)
    assert.equal(res.headers.get('cache-control'),'no-store')
    const {day,challenge}=await res.json()
    assert.equal(challenge,nonce)
    assert.ok(day===before || day===Math.floor(Date.now()/86400000))
  }
})

test('play rejects bad methods, missing and foreign origins, and non-upgrades',async()=>{
  const url=origin+'/play'
  assert.equal((await fetch(url,{method:'POST',headers:{origin}})).status,405)
  assert.equal((await fetch(url)).status,403)
  assert.equal((await fetch(url,{headers:{origin:'https://foreign.invalid'}})).status,403)
  assert.equal((await fetch(url,{headers:{origin}})).status,426)
})

test('same-mode peers see the same turn while the other arena remains empty',async t=>{
  const status=async mode=>(await fetch(origin+'/status?mode='+mode)).json()
  const join=async()=>{
    const socket=new WebSocket(origin.replace('http:','ws:')+'/play?mode=easy',{origin})
    t.after(()=>socket.close())
    const [data]=await once(socket,'message',{signal:AbortSignal.timeout(5000)})
    return {socket,first:JSON.parse(data)}
  }
  assert.equal((await status('easy')).humans,0)
  const [a,b]=await Promise.all([join(),join()])
  assert.notEqual(a.first.id,b.first.id)
  assert.equal(a.first.pregame.phase,'vote')
  assert.deepEqual(a.first.pregame.choices,b.first.pregame.choices)
  const choice=a.first.pregame.choices[0]
  const waitForStart=async({socket,first})=>{
    let map=first.map,seenVote=false
    const phases=['vote']
    for await(const [packet] of on(socket,'message',{signal:AbortSignal.timeout(30000)})){
      if(String(packet)==='!')continue
      const d=JSON.parse(packet)
      if(d.map!==undefined)map=d.map
      if(d.pregame?.votes[a.first.id]===choice)seenVote=true
      if(d.pregame && d.pregame.phase!==phases.at(-1))phases.push(d.pregame.phase)
      if(d.pregame===null){
        assert.ok(seenVote)
        assert.deepEqual(phases,['vote','opponents','team','countdown'])
        return {map,old:d.moves.find(m=>m[0]===a.first.id)}
      }
    }
  }
  const heartbeat=setInterval(()=>{
    for(const peer of [a,b])if(peer.socket.readyState===1)peer.socket.send('?')
  },3000)
  t.after(()=>clearInterval(heartbeat))
  const start=Promise.all([waitForStart(a),waitForStart(b)])
  a.socket.send('V'+choice)
  const [ownStart,peerStart]=await start
  assert.deepEqual(ownStart,peerStart)
  const {old}=ownStart
  const observe=async socket=>{
    for await(const [packet] of on(socket,'message',{signal:AbortSignal.timeout(5000)})){
      if(String(packet)==='!')continue
      const row=JSON.parse(packet).moves.find(m=>m[0]===a.first.id && m[13]===7)
      if(row) return row
    }
  }
  const turn=Promise.all([observe(a.socket),observe(b.socket)])
  a.socket.send('R7')
  const [own,peer]=await turn
  assert.deepEqual(own,peer)
  assert.equal(own[3],(old[3]+1)%4)
  const live=await status('easy')
  assert.equal(live.mode,'easy')
  assert.equal(live.humans,2)
  assert.equal((await status('ranked')).humans,0)
})

test('world and clan channels stay separate, issue temporary IDs and limit repeated sends',async t=>{
  const listen=async channel=>{
    const socket=new WebSocket(origin.replace('http:','ws:')+'/chat?channel='+channel,{origin})
    t.after(()=>socket.close())
    const [wire]=await once(socket,'message',{signal:AbortSignal.timeout(5500)})
    const [id]=JSON.parse(wire)
    assert.match(id,/^[0-9a-f]{8}$/)
    return {socket,id}
  }
  const [a,b,c]=await Promise.all([listen('world'),listen('world'),listen('c'.repeat(64))])
  const got=[],clan=[]
  b.socket.on('message',raw=>got.push(JSON.parse(raw)))
  c.socket.on('message',raw=>clan.push(JSON.parse(raw)))
  const receive=()=>once(a.socket,'message',{signal:AbortSignal.timeout(5000)})
  let echo=receive()
  a.socket.send('hello')
  assert.deepEqual(JSON.parse((await echo)[0]),[a.id,'hello'])
  echo=receive()
  a.socket.send('too fast')
  assert.equal(String((await echo)[0]),'!')
  const clanEcho=once(c.socket,'message',{signal:AbortSignal.timeout(5000)})
  c.socket.send('aGVsbG8=')
  await clanEcho
  await new Promise(done=>setTimeout(done,85))
  assert.deepEqual(got,[[a.id,'hello']])
  assert.deepEqual(clan,[[c.id,'aGVsbG8=']])
})

test('WWW and insecure apex links converge on the same profile origin',async()=>{
  for(const host of ['https://www.bikerlite.com','http://bikerlite.com']){
    const res=await mf.dispatchFetch(host+'/?v=release',{redirect:'manual'})
    assert.equal(res.status,308)
    assert.equal(res.headers.get('location'),'https://bikerlite.com/?v=release')
  }
  for(const host of ['https://bikerlite.com','https://lightbike.tituspainework.workers.dev']){
    const res=await mf.dispatchFetch(host+'/status',{redirect:'manual'})
    assert.equal(res.status,200)
  }
})
