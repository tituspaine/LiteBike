// Local loopback only. Uses the production party router and actual WebSockets.
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as pause } from 'node:timers/promises'
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import WebSocket from 'ws'

let mf, origin
const key=()=>crypto.randomUUID().replaceAll('-','')
before(async()=>{
  const bundle=await build({entryPoints:['src/worker.js'],bundle:true,format:'esm',write:false,define:{__ASSETS__:'{}'}})
  mf=new Miniflare(convertV4MiniflareOptions({
    modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2025-12-01',
    durableObjects:{GAME:{className:'Arena',useSQLite:true}},host:'127.0.0.1',port:0,
  }))
  origin=(await mf.ready).origin
})
after(async()=>{await mf?.dispose()})

function connect(t,path) {
  const ws=new WebSocket(origin.replace('http:','ws:')+path,{origin})
  t.after(()=>ws.close())
  const inbox=[]
  let error
  ws.on('message',data=>inbox.push(JSON.parse(data.toString())))
  ws.on('error',e=>{error=e})
  return {
    send:msg=>ws.send(JSON.stringify(msg)),
    close:async()=>{if(ws.readyState!==3){const done=once(ws,'close');ws.close();await done}},
    async read(type){
      const until=Date.now()+5000
      while(Date.now()<until){
        if(error)throw error
        if(inbox.length){
          const data=inbox.shift()
          if (!type || data.type===type) return data
          if(data.type==='error')assert.fail(data.message)
          continue
        }
        if(ws.readyState===3)break
        await pause(8)
      }
      assert.fail('Missing '+(type || 'game frame'))
    }
  }
}

test('host approval, mode changes, targeted tickets, locked roster and reconnect',async t=>{
  const code=key(), path='/party?party='+code
  const host=connect(t,path+'&create=1&kind=clan&mode=easy&rank=Gold')
  const initial=await host.read('state')
  assert.equal(initial.host,initial.me)
  assert.equal(initial.kind,'clan')
  assert.equal(initial.rank,'Gold')
  const guest=connect(t,path)
  const peer=await guest.read('state')
  assert.notEqual(peer.me,initial.me)
  assert.equal(peer.players.length,2)
  guest.send({type:'set',mode:'war',rank:'Silver'})
  await guest.read('error')
  guest.send({type:'start'})
  await guest.read('error')
  host.send({type:'start'})
  await host.read('error')
  guest.send({type:'ready',ready:true})
  await guest.read('state')
  host.send({type:'set',mode:'war',rank:'Silver'})
  const changed=await guest.read('state')
  assert.equal(changed.mode,'war')
  assert.equal(changed.rank,'Silver')
  assert.ok(!changed.players.some(p=>p.ready))
  guest.send({type:'side',side:2})
  const prefs=await guest.read('state')
  assert.equal(prefs.players.find(p=>p.id===peer.me).side,2)
  guest.send({type:'ready',ready:true})
  await guest.read('state')
  host.send({type:'start'})
  const a=await host.read('launch'),b=await guest.read('launch')
  assert.match(a.ticket,/^[a-f0-9]{32}$/)
  assert.notEqual(a.ticket,b.ticket)
  assert.equal(b.mode,'war')
  await connect(t,path).read('error')
  const play='/play?party='+code+'&mode=war&side=1&room=ignored&ticket='
  await connect(t,play+key()).read('error')
  await connect(t,play.replace('mode=war','mode=fast')+a.ticket).read('error')
  const first=connect(t,play+b.ticket)
  const packet=await first.read()
  assert.ok(packet.id)
  assert.equal(packet.add.find(p=>p[0]===packet.id)[6],2)
  assert.ok(!JSON.stringify(packet).includes(b.ticket))
  assert.notEqual(packet.room,code)
  assert.notEqual(packet.room,'ignored')
  await connect(t,play+b.ticket).read('error')
  const second=connect(t,play+a.ticket)
  assert.equal((await second.read()).room,packet.room)
  await first.close()
  const rejoined=connect(t,play+b.ticket)
  assert.equal((await rejoined.read()).room,packet.room)
})

test('six-seat cap, validation, host succession and launch with AI',async t=>{
  const path='/party?party='+key()
  await connect(t,path).read('error')
  await connect(t,path+'&create=1&rank=Fake').read('error')
  const host=connect(t,path+'&create=1&kind=private')
  const original=await host.read('state')
  const guest=connect(t,path)
  const next=await guest.read('state')
  assert.equal(next.host,original.me)
  guest.send({type:'side',side:-1})
  await guest.read('error')
  const others=[]
  for(let i=0;i<4;i++){
    const g=connect(t,path)
    others.push(g)
    assert.equal((await g.read('state')).players.length,i+3)
  }
  await connect(t,path).read('error')
  await host.close()
  for(const g of others)await g.close()
  let state=next
  while(state.players.length>1)state=await guest.read('state')
  assert.equal(state.host,next.me)
  guest.send({type:'start'})
  const launch=await guest.read('launch')
  const match=await connect(t,path.replace('/party?','/play?')+'&mode=multiplayer&ticket='+launch.ticket).read()
  assert.equal(match.add.length,6)
  assert.equal(match.add.filter(p=>p[3]).length,5)
})
