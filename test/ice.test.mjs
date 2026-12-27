import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Room} from '../src/arena.js'
import {provider} from '../src/ice.js'
import {Game} from '../src/net.js'

const token='a'.repeat(24)
function setup(relayKey){
  const r=new Room('local',()=>{},{},relayKey)
  const peer=id=>{
    const out=[],ws={readyState:1,send:x=>out.push(x)}
    const p={id},s={p,seat:{pilot:p},signalBudget:10,signalAt:Date.now()}
    r.clients.set(ws,s);r.peers.set(id,ws)
    const send=(prefix,m)=>r.onMessage(ws,s,prefix+JSON.stringify(m))
    return {id,ws,out,s,signal:(to,type)=>send('S',{to,payload:{type,token}}),
      request:(to,challenge=token)=>send('J',{to,token:challenge})}
  }
  return [r,peer(1),peer(2),peer(3)]
}
test('short-lived relay leases require reciprocal acceptance, stay private and reuse a seat grant',async()=>{
  let leases=0
  const [,a,b,c]=setup(async()=>[{credential:'temp'+ ++leases}])
  await a.request(b.id)
  a.signal(b.id,'ask')
  await a.request(b.id)
  c.signal(a.id,'ok')
  await c.request(a.id)
  assert.equal(leases,0)
  b.signal(a.id,'ok')
  await c.request(b.id)
  await b.request(a.id,'b'.repeat(24))
  assert.equal(leases,0)
  await Promise.all([a.request(b.id),a.request(b.id)])
  assert.equal(leases,1)
  assert.ok(a.out.at(-1).startsWith('J'))
  assert.ok(a.out.at(-1).includes('temp1'))
  assert.ok(![...b.out,...c.out].join().includes('temp1'))
  await b.request(a.id)
  assert.equal(leases,2)
  assert.ok(b.out.at(-1).includes('temp2'))
  a.signal(b.id,'end')
  const n=b.out.length
  await b.request(a.id)
  assert.equal(b.out.length,n)
})
test('a lease finishing after disconnect is dropped, provider failures allow discovery',async()=>{
  let release
  const [r,a,b]=setup(()=>new Promise(resolve=>{release=resolve}))
  a.signal(b.id,'ask');b.signal(a.id,'ok')
  const pending=a.request(b.id)
  await Promise.resolve()
  r.clients.delete(b.ws)
  release([{credential:'temporary'}]);await pending
  assert.ok(!a.out.at(-1).startsWith('J'))
  r.clients.set(b.ws,b.s)
  r.relayKey=async()=>{throw new Error('unreachable')}
  await b.request(a.id)
  assert.deepEqual(JSON.parse(b.out.at(-1).slice(1)),{token,servers:[]})
})
test('Cloudflare provider forwards only approved relay URLs and no application secret',async()=>{
  const uid='e'.repeat(32),secret='test-only',creds=JSON.stringify({uid,secret})
  const urls=['turns:turn.cloudflare.com:443?transport=tcp','turn:turn.cloudflare.com:3478?transport=udp']
  assert.equal(provider(undefined),undefined)
  const request=async(url,opts)=>{
    assert.equal(url,'https://rtc.live.cloudflare.com/v1/turn/keys/'+uid+'/credentials/generate-ice-servers')
    assert.deepEqual(JSON.parse(opts.body),{ttl:900})
    assert.equal(opts.headers.Authorization,'Bearer '+secret)
    return Response.json({iceServers:[{urls:['stun:stun.cloudflare.com:3478']},
      {secret,urls:[...urls,'turn:turn.cloudflare.com:53','turn:other.invalid:3478'],username:'user',credential:'short'}]})
  }
  assert.deepEqual(await provider(creds,request)(),[{urls,username:'user',credential:'short'}])
})
test('public retries never include the resume key in the URL or start practice during the grace period',()=>{
  const g=Object.create(Game.prototype)
  Object.assign(g,{resume:'e'.repeat(32),status:'live',retries:0})
  for(let i=0;i<6;i++){
    g.retry();clearTimeout(g.timer)
    assert.equal(g.status,'reconnecting')
    assert.equal(g.local,undefined)
  }
  const loc=globalThis.location,ws=globalThis.WebSocket
  try{
    globalThis.location=new URL('https://example.invalid')
    globalThis.WebSocket=class{constructor(url,protocols){this.url=url;this.protocols=protocols}close(){}}
    g.room='sample';g.mode='war';g.connect()
    assert.ok(!g.ws.url.href.includes(g.resume))
    assert.deepEqual(g.ws.protocols,['bikerlite','resume.'+g.resume])
  }finally{g.close();globalThis.WebSocket=ws;globalThis.location=loc}
})
