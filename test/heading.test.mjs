import test from 'node:test'
import assert from 'node:assert/strict'
import {World,tune} from '../src/sim.js'
import {Room} from '../src/arena.js'
import {dx,dz,turnRate,wrap,bearing,bridge} from '../src/heading.js'
import {gun} from '../src/combat.js'
import {View} from '../src/net.js'

function rider(w,x=0,z=0,dir=0,side=0) {
  return Object.assign(w.join(null,w.nextId%6,false,0,0,side),
    {x,z,x0:x,z0:z,dir,t0:w.tick,shieldEnd:w.tick})
}
function step(w,n) {while (n-->0)w.step()}
const near=(a,b,epsilon=.00001)=>assert.ok(Math.abs(a-b)<epsilon,a+' != '+b)

test('quarter turn units cover the whole circle with exact cardinal vectors',()=>{
  assert.deepEqual([0,1,2,3].map(d=>[dx(d),dz(d)]),[[0,-1],[1,0],[0,1],[-1,0]])
  assert.equal(wrap(-.25),3.75)
  for(let i=0;i<40;i++){
    const d=i/10
    near(Math.hypot(dx(d),dz(d)),1)
    near(bearing(dx(d),dz(d)),d)
  }
})

test('curves draw continuously, never hit the fresh brush, and erase upon returning',()=>{
  for(const mode of ['easy','multiplayer','fast','hyper']) {
    const w=new World(mode),p=rider(w),cycle=4/turnRate(w.hz)
    w.command(p,[5,1],10)
    let x=0,z=0
    for(let i=0;i<Math.floor(.9*cycle);i++){
      w.step()
      near(Math.hypot(p.x-x,p.z-z),1)
      x=p.x;z=p.z
      assert.ok(p.dir>=0 && p.dir<4)
      assert.equal(w.changes.clears.length,0)
    }
    for(let i=1;i<w.history.length;i++)assert.deepEqual(w.history[i].slice(4,6),w.history[i-1].slice(6,8))
    assert.equal(w.history.length,w.tick-1)
    assert.ok(w.history.some(l=>l[4]!==l[6] && l[5]!==l[7]))
    step(w,Math.ceil(cycle)-w.tick+2)
    assert.deepEqual(w.changes.clears,[p.id],mode)
    assert.equal(p.deaths,0)
    assert.ok(p.cells.length<12)
  }
})

test('release holds a fractional bearing through further travel and steering is independent of fire',()=>{
  for(const mode of ['multiplayer','ranked']) {
    const w=new World(mode),p=rider(w),v=new View(mode)
    w.packet()
    v.apply(w.packet(p.id),0)
    w.command(p,2,31)
    w.command(p,[5,.8],32)
    w.command(p,[6,.5],33)
    w.step()
    const d=w.packet(),m=d.moves.find(row=>row[0]===p.id)
    assert.equal(m[13],31)
    assert.deepEqual(m.slice(-3),[32,33,.8])
    assert.equal(d.events[0].type,'shot')
    near(Math.hypot(p.x,p.z),2)
    v.apply(d,1000/w.hz)
    const f=v.frame(1000/w.hz,'live',0)
    near(f.me.x,p.x);near(f.me.z,p.z)
    assert.equal(f.me.steer,.8)
    w.command(p,[5,0],34)
    const {dir,x,z}=p
    step(w,10)
    assert.equal(p.dir,dir)
    near(p.x,x+20*dx(dir));near(p.z,z+20*dz(dir))
    assert.equal(w.packet().events.length,0)
  }
})

test('an oblique crossing cannot jump a one-cell enemy wall, static hazard or barrier under boost',()=>{
  for(const shape of ['static','wall','block']){
    const w=new World(),a=rider(w,.15,.1,1.5),b=rider(w,20,20)
    const mid=bridge(w,a.x,a.z,a.x+dx(a.dir),a.z+dz(a.dir))
    assert.notEqual(mid,-1)
    if(shape==='static')w.blocked[mid]=1
    if(shape==='wall')w.owners[mid]=b.id
    if(shape==='block')w.combat.cells.set(mid,b.id)
    w.command(a,2)
    w.step()
    assert.equal(a.deaths,1)
    assert.equal(b.kos,shape==='static'?0:1)
  }
})

test('aimed fire can hit from any direction, including through the shooter’s own rear trail',()=>{
  for (const angle of [0,.3,1,1.25,2,2.88,3,3.95]) {
    const w=new World(),a=rider(w),b=rider(w,dx(angle)*27,dz(angle)*27)
    w.command(a,[6,angle],22)
    w.step()
    assert.equal(a.dir,0)
    assert.equal(b.deaths,1)
    assert.equal(a.kos,1)
    const [x,z,endX,endZ,target]=w.changes.events[0].rays[0]
    near(bearing(endX-x,endZ-z),angle)
    assert.equal(target,b.id)
  }
  for (const wall of ['self','ally','enemy','cover']) {
    const w=new World('war'),a=rider(w,0,0,1,1)
    step(w,13)
    const target=rider(w,-10,0,0,2)
    const other=rider(w,50,50,0,wall==='ally'?1:2)
    const k=w.index(-3,0)
    if (wall==='cover') w.blocked[k]=1
    else if (wall!=='self'){w.owners[k]=other.id;other.cells.push(k)}
    w.command(a,[6,3],20)
    w.step()
    assert.equal(target.deaths,wall==='self'?1:0)
    assert.equal(w.owners[w.index(3,0)],a.id)
    assert.equal(w.changes.clears.includes(other.id),wall==='ally')
  }
})

test('cooldowns permit rapid bursts without accepting extra rounds or stacking them in a queue',()=>{
  for(const weapon of [0,1,2]){
    const w=new World(),a=rider(w)
    a.weapon=weapon
    const count=Math.round(gun(weapon).cooldown*w.hz)
    assert.deepEqual(count,[5,16,10][weapon])
    for(let n=0;n<=count*3;n++) {
      w.command(a,[6,1],n+10);w.command(a,[5,.33],n+20)
      w.step()
      assert.equal(a.queue.length,0)
      assert.equal(w.changes.events.filter(e=>e.type==='shot').length,1+Math.floor(n/count))
    }
  }
})

test('wire rejects malformed angles and rates, independent acknowledgements support old and new controls',()=>{
  const room=new Room(),w=room.world=new World(),p=rider(w)
  function attach() {
    const ws={close:c=>ws.code=c},s={p,tokens:20,refill:Date.now()}
    room.clients.set(ws,s)
    return {ws,send:d=>room.onMessage(ws,s,d)}
  }
  const a=attach()
  a.send('A999999,-100');a.send('G28,3900');a.send('B15')
  w.step()
  const m=w.packet().moves[0]
  assert.deepEqual(m.slice(-3),[999999,28,-1])
  assert.equal(m[13],15)
  a.send('A31,0');a.send('F32')
  w.step()
  assert.equal(w.packet().moves[0][13],32)
  for(const action of [[5,2],[5,NaN],[5,-1.1],[6,4],[6,Infinity],[6,-1],[6,'2'],[6,.5,.5],[7,4],[7,-1],[7,Infinity],[7,NaN]])
    assert.equal(w.command(p,action),false)
  for(const data of ['G1,4000','A9,101','A10,-101','G1,-1','G1,NaN','G1,0.5','H10,-1','H2,4000','H2,1.4','H1,NaN']){
    const {ws,send}=attach()
    send(data)
    assert.equal(ws.code,4002)
  }
})

test('smaller grids scale by room capacity and use the longer server-controlled boost',()=>{
  for(const [capacity,size] of [[2,80],[4,95],[6,110]]){
    const w=new World('hyper',{capacity,map:2})
    w.populate()
    assert.equal(w.size,size)
    for(const p of w.riders.values()) {
      for(let i=0;i<=p.shieldEnd;i++) {
        const x=p.x+dx(p.dir)*i,z=p.z+dz(p.dir)*i
        assert.ok(Math.abs(x)<size && Math.abs(z)<size)
        assert.equal(w.blocked[w.index(x,z)],0)
      }
    }
  }
  for(const [mode,seconds] of [['easy',2],['multiplayer',1.65],['fast',1.4],['hyper',1.15]])
    near(tune(mode,0).boost,seconds,.02)
})

test('stick steering takes the short arc across north and stops at the target in prediction and on the server',()=>{
  for(const mode of ['multiplayer','ranked','hyper']){
    const w=new World(mode),p=rider(w,0,0,3.86),v=new View(mode)
    w.packet();v.apply(w.packet(p.id),0)
    v.pending.push({seq:8,lane:1,action:7,value:.09,tick:0})
    assert.equal(w.command(p,[7,.09],8),true)
    for(let i=1;i<=9;i++){
      const before=p.dir
      w.step()
      const d=wrap(p.dir-before)
      assert.ok(d<=turnRate(w.hz)+.000001)
      const t=i*1000/w.hz
      const f=v.frame(t,'live',0)
      near(f.me.x,p.x,.0001);near(f.me.z,p.z,.0001)
      if(i===2){
        const packet=w.packet()
        assert.equal(packet.moves[0].at(-1),.09)
        v.apply(packet,t)
        assert.equal(v.pending.length,0)
      }
    }
    assert.equal(p.dir,.09);assert.equal(p.steer,0);assert.equal(p.heading,null)
    w.command(p,[7,2],9);w.step()
    const current=p.dir
    w.command(p,[5,0],10);w.step()
    assert.equal(p.dir,current);assert.equal(p.heading,null)
  }
})
