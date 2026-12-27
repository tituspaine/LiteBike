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
  const again=await rejoined.read()
  assert.equal(again.room,packet.room)
  assert.equal(again.id,packet.id)
  assert.deepEqual(again.add.find(p=>p[0]===packet.id),packet.add.find(p=>p[0]===packet.id))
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

test('only the host can set map and size, and guests reconfirm changed settings',async t=>{
  const path='/party?party='+key()
  await connect(t,path+'&create=1&map=3').read('error')
  await connect(t,path+'&create=1&capacity=5').read('error')
  const host=connect(t,path+'&create=1&mode=war&capacity=4&map=0')
  const first=await host.read('state')
  assert.equal(first.map,0)
  assert.equal(first.capacity,4)
  const guest=connect(t,path+'&capacity=6&map=2')
  const joined=await guest.read('state')
  assert.equal(joined.map,0)
  assert.equal(joined.capacity,4)
  guest.send({type:'set',map:2,capacity:6})
  await guest.read('error')
  guest.send({type:'side',id:first.me,side:1})
  await guest.read('error')
  guest.send({type:'ready',ready:true})
  await guest.read('state')
  host.send({type:'set',map:1,capacity:2})
  const changed=await guest.read('state')
  assert.equal(changed.map,1)
  assert.equal(changed.capacity,2)
  assert.ok(changed.players.every(p=>!p.ready))
  await connect(t,path).read('error')
  host.send({type:'side',id:joined.me,side:1})
  const assigned=await guest.read('state')
  assert.deepEqual(assigned.players.map(p=>p.team),[2,1])
  host.send({type:'side',side:1})
  await host.read('error')
  host.send({type:'start'})
  await host.read('error')
  guest.send({type:'ready',ready:true})
  await guest.read('state')
  host.send({type:'set',map:null})
  const vote=await guest.read('state')
  assert.equal(vote.map,null)
  assert.ok(vote.players.every(p=>!p.ready))
  guest.send({type:'ready',ready:true})
  await guest.read('state')
  host.send({type:'start'})
  const launch=await guest.read('launch')
  const play=path.replace('/party?','/play?')+'&ticket='+launch.ticket+'&mode=war&side=2&capacity=6&map=2'
  const match=await connect(t,play).read()
  assert.equal(match.pregame.phase,'vote')
  assert.equal(match.pregame.choices.length,2)
  assert.equal(match.capacity,2)
  assert.equal(match.add.length,2)
  assert.equal(match.add.filter(p=>p[3]).length,1)
  assert.equal(match.add.find(p=>p[0]===match.id)[6],1)
})

for(const capacity of [2,4,6])test('fixed map and reserved seats hold through '+capacity/2+'v'+capacity/2+' handoff',async t=>{
  const code=key(),path='/party?party='+code,map=capacity/2-1
  const host=connect(t,path+'&create=1&mode=ctf&capacity='+capacity+'&map='+map)
  await host.read('state')
  host.send({type:'side',side:1})
  await host.read('state')
  const seats=[host]
  // Join teammates first, then opponents. Arrival order cannot change a pick.
  for(let i=1;i<capacity;i++){
    const player=connect(t,path), initial=await player.read('state')
    assert.equal(initial.capacity,capacity)
    assert.equal(initial.map,map)
    const side=i<capacity/2?1:2
    player.send({type:'side',side})
    const assigned=await player.read('state')
    assert.equal(assigned.players.at(-1).team,side)
    player.send({type:'ready',ready:true})
    await player.read('state')
    seats.push(player)
  }
  await connect(t,path).read('error')
  if(capacity>2){
    host.send({type:'set',capacity:2})
    await host.read('error')
  }
  host.send({type:'start'})
  const launches=await Promise.all(seats.map(s=>s.read('launch')))
  let frame
  for(const [i,launch] of launches.entries()){
    assert.equal(launch.map,map)
    assert.equal(launch.capacity,capacity)
    const play='/play?party='+code+'&mode=ctf&ticket='+launch.ticket
    frame=await connect(t,play).read()
    assert.equal(frame.map,map)
    assert.equal(frame.pregame.phase,'opponents')
    assert.equal(frame.capacity,capacity)
    assert.equal(frame.add.length,capacity)
    assert.equal(frame.add.filter(p=>p[3]).length,capacity-i-1)
    assert.equal(frame.add.find(p=>p[0]===frame.id)[6],i<capacity/2?1:2)
  }
  assert.equal(frame.add.filter(p=>p[6]===1).length,capacity/2)
  assert.equal(frame.add.filter(p=>p[6]===2).length,capacity/2)
})

test('a delayed ticket cannot evict a reserved stand-in, even after the entire room drops', async t=>{
  const code=key(),path='/party?party='+code
  const host=connect(t,path+'&create=1&mode=strike&capacity=2')
  await host.read('state')
  const peer=connect(t,path)
  await peer.read('state')
  peer.send({type:'ready',ready:true})
  await peer.read('state')
  host.send({type:'start'})
  const a=await host.read('launch'),b=await peer.read('launch')
  const play='/play?party='+code+'&mode=strike&color=1&ticket='
  const h=connect(t,play+a.ticket)
  const first=await h.read()
  await h.close()
  const delayed=connect(t,play+b.ticket)
  const packet=await delayed.read()
  assert.equal(packet.room,first.room)
  assert.ok(packet.players.find(p=>p.id===first.id)?.bot)
  const resume=await connect(t,play+a.ticket).read()
  assert.equal(resume.id,first.id)
  assert.equal(resume.players.filter(p=>!p.bot).length,2)
  assert.equal(new Set(resume.players.map(p=>p.color)).size,2)
})
