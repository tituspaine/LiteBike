import test from 'node:test'
import assert from 'node:assert/strict'
import {bindRiding} from '../src/steering.js'
import {selectRider} from '../src/target.js'
import {bearing} from '../src/heading.js'
import {Game} from '../src/net.js'
import {Room} from '../src/arena.js'
import {World} from '../src/sim.js'

const mark=(p,x,y,d=400)=>({p,x,y,bodyX:x+4,bodyY:y+34,d})
function controls({pick=()=>null,sensitivity=1,forward=0,input}={}){
  const surface={},log=[]
  let now=0
  const pad=bindRiding(surface,{},{
    width:()=>844,clock:()=>now,enabled:()=>true,swipeAnywhere:()=>false,
    analog:()=>true,sensitivity:()=>sensitivity,pads:left=>({x:left?130:714,y:275,r:54}),
    timers:{setInterval(){return 1},clearInterval(){}},
    act:action=>log.push([action]),stick:()=>{},closePings:()=>false,
    aimAt:(x,y,d)=>d==null?.125:(d+forward)%4,pick,
    input:(...args)=>{log.push(args);return input?input(...args):true}
  })
  function touch(type,id,clientX,clientY,pointerType='touch'){
    now+=55
    surface['onpointer'+type]({button:0,type:'pointer'+type,pointerType,pointerId:id,clientX,clientY})
  }
  return {log,pad,touch}
}

test('projected rider selection uses both the visible body and tag in CSS pixels',()=>{
  const me={id:1},left={id:2},right={id:3},near={id:4}
  const marks=[mark(left,211,110),mark(right,640,120)]
  assert.equal(selectRider(me,marks,211,103),left)
  assert.equal(selectRider(me,marks,215,149),left)
  assert.equal(selectRider(me,marks,645,160),right)
  assert.equal(selectRider(me,marks,422,200),null)
  const overlap=[mark(left,210,100,3600),mark(near,210,100,64)]
  assert.equal(selectRider(me,overlap,210,100),near)
  assert.equal(selectRider(me,[
    mark(me,200,100),mark({dead:true},200,100),mark({out:true},200,100),
    {...mark(left,200,100),covered:true}
  ],200,100),null)
})

test('analog steering has a centered dead zone, gradual corrections and full-rate rim turns',()=>{
  const {touch,log}=controls()
  touch('down',1,130,275)
  touch('move',1,133,260)
  touch('move',1,130,228)
  assert.deepEqual(log,[])
  for(const x of [139,150,168,185,130,92])touch('move',1,x,275)
  touch('cancel',1,92,275)
  const values=log.map(([action,v])=>{assert.equal(action,'steer');return v})
  assert.ok(values[0]>0&&values[0]<.2)
  assert.ok(values[0]<values[1]&&values[1]<1)
  assert.deepEqual(values.slice(2),[1,0,-1,0])
  const slow=controls({sensitivity:.6,forward:2.3})
  slow.touch('down',2,169,275)
  slow.touch('up',2,169,275)
  assert.deepEqual(slow.log,[['steer',.6],['steer',0]])
})

test('a tap on either side fires immediately while the left thumb keeps turning',()=>{
  const me={x:0,z:0}
  const all=[mark({color:0,x:-20,z:0},215,75),mark({color:5,x:20,z:0},645,90)]
  const {touch,log,pad}=controls({pick:(x,y)=>{
    const p=selectRider(me,all,x,y)
    if(p)return {dir:bearing(p.x-me.x,p.z-me.z),color:p.color}
  }})
  touch('down',3,91,275)
  touch('down',6,215,75)
  assert.deepEqual(log,[['steer',-1],['aim',3,0]])
  assert.equal(pad.sight,3)
  touch('up',6,215,75)
  touch('down',7,649,124)
  assert.deepEqual(log.at(-1),['aim',1,5])
  touch('up',7,649,124)
  assert.equal(log.filter(([k])=>k==='steer').length,1)
  touch('up',3,91,275)
  assert.deepEqual(log.at(-1),['steer',0])
  assert.equal(pad.sight,null)
})

test('left stick keeps priority under a projected silhouette, off-stick touch drags steer and plain taps shoot',()=>{
  const {touch,log}=controls({pick:(x,y)=>x===130&&y===275?{dir:2,color:2}:null})
  touch('down',1,130,275);touch('move',1,170,275);touch('up',1,170,275)
  assert.deepEqual(log,[['steer',1],['steer',0]])
  touch('down',2,240,160);touch('move',2,200,160);touch('up',2,200,160)
  assert.deepEqual(log.slice(2),[['steer',-1],['steer',0]])
  touch('down',3,245,100);touch('up',3,245,100)
  assert.deepEqual(log.at(-1),['aim',.125])
  touch('down',4,245,100);touch('cancel',4,245,100)
  assert.equal(log.length,5)
})

test('dragging away from a selected rider switches to directional fire without stale targeting',()=>{
  const {touch,log}=controls({pick:()=>({dir:1.4,color:3}),forward:.75})
  touch('down',1,510,120)
  touch('move',1,510,165)
  assert.deepEqual(log[0],['aim',1.4,3])
  assert.deepEqual(log[1],['aim',2.75,undefined])
  touch('up',1,510,165)
})

function room(){
  const r=new Room(),w=r.world=new World('multiplayer')
  const rider=(color,x,z)=>Object.assign(w.join(null,color),{x,x0:x,z,z0:z,dir:0,shieldEnd:0,t0:0})
  const p=rider(1,0,0),q=rider(5,25,3)
  const s={p,tokens:20,refill:Date.now()},ws={close:code=>{ws.code=code}}
  r.clients.set(ws,s)
  return {w,p,q,ws,send:data=>r.onMessage(ws,s,data)}
}

test('analog turn, targeted tap and release survive the real client codec and server acknowledgements',()=>{
  const game=new Game({offline:true})
  const {w,p,q,send}=room(),messages=[]
  w.packet()
  game.view.apply(w.packet(p.id),performance.now())
  game.local=null;game.status='live'
  game.ws={readyState:1,send:data=>{messages.push(data);send(data)},close(){}}
  const {touch}=controls({input:(...args)=>game.input(...args),pick:()=>({dir:1,color:q.color})})
  touch('down',1,169,275);touch('down',2,320,110)
  assert.deepEqual(messages,['A1,100','T2,21000'])
  w.step()
  const d=w.packet()
  assert.ok(p.dir>0&&p.dir<.2)
  assert.equal(d.events.find(e=>e.type==='shot').rays[0][4],q.id)
  assert.equal(p.kos,1)
  assert.deepEqual([p.steerSeq,p.fireSeq],[1,2])
  game.view.apply(d,performance.now())
  assert.deepEqual(game.view.pending,[])
  touch('up',2,320,110);touch('up',1,169,275)
  assert.equal(messages.at(-1),'A3,0')
  assert.equal(p.steer,0)
  game.close()
})

test('T corrects a small travel error but still respects cover, barriers, enemy trails, shields and range',()=>{
  for(const guard of ['open','cover','barrier','trail','shield','range','wide','behind','wrong slot']){
    const {w,p,q,send}=room()
    // A targeted eastward tap is corrected toward (25,3). Its midpoint
    // falls just above z=1, away from the original eastbound line.
    const key=w.index(10,1)
    if(guard==='cover')w.blocked[key]=1
    if(guard==='barrier')w.combat.cells.set(key,q.id)
    if(guard==='trail')w.owners[key]=q.id
    if(guard==='shield')q.shieldEnd=w.hz
    if(guard==='range')q.x=q.x0=65
    if(guard==='wide')q.z=q.z0=9
    if(guard==='behind')q.x=q.x0=-25
    send(guard==='wrong slot'?'T43,17000':'T43,21000')
    w.step()
    const ray=w.packet().events.find(e=>e.type==='shot').rays[0]
    assert.equal(ray[4],guard==='open'?q.id:0,guard)
    assert.equal(q.deaths,+(guard==='open'),guard)
    assert.equal(p.kos,q.deaths,guard)
    if(['cover','barrier','trail'].includes(guard))assert.ok(ray[2]<12,guard)
  }
})

test('target protocol accepts the highest paint and sequence and rejects malformed or out-of-range taps',()=>{
  const {p,send}=room()
  send('T999999,23999')
  assert.equal(p.fireSeq,999999)
  for(const data of ['T1,24000','T2,-1','T1,1.2','T1,abc','T1,100,2','T1,']){
    const r=room()
    r.send(data)
    assert.equal(r.ws.code,4002,data)
    assert.equal(r.p.fireSeq,0)
  }
})
