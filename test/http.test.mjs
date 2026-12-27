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
  const old=a.first.moves.find(m=>m[0]===a.first.id)
  const observe=async socket=>{
    for await(const [packet] of on(socket,'message',{signal:AbortSignal.timeout(5000)})){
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
