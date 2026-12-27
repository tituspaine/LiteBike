import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Turntable} from '../src/showroom.js'
import {bindRiding,guardGestures} from '../src/steering.js'
import {Game,View} from '../src/net.js'
import {World} from '../src/sim.js'
import {obstaclesFor} from '../src/prematch.js'

test('auto orbit pauses during inspection and honors reduced motion',()=>{
  const table=new Turntable()
  table.step(100);table.step(150)
  assert.ok(table.yaw>0)
  table.move(.3,6)
  const yaw=table.yaw
  table.step(160)
  assert.equal(table.yaw,yaw)
  assert.equal(table.pitch,1.17)
  table.move(0,-4);assert.equal(table.pitch,.045)
  table.step(table.pauseUntil+1);assert.ok(table.yaw>yaw)
  const calm=new Turntable(true)
  calm.step(1);calm.step(70)
  assert.equal(calm.yaw,0)
  calm.move(1,.2);assert.equal(calm.yaw,1)
  calm.setZoom(0);assert.equal(calm.zoom,.82)
  calm.setZoom(99);assert.equal(calm.zoom,2.25)
  calm.reset();assert.deepEqual([calm.pitch,calm.zoom,calm.yaw],[.153,1,0])
})

function setup({pads,timers,aimAt=(x,y,d)=>d??.125}={}){
  let t=100,active=true
  const surface={},fire={},log=[]
  const pad=bindRiding(surface,fire,{enabled:()=>active,act:a=>log.push([a]),
    swipeAnywhere:()=>false,closePings:()=>false,pads,timers,aimAt,stick:()=>{},
    input:(k,v)=>{log.push([k,v]);return true},width:()=>900,clock:()=>t})
  const pointer=(type,id,x,y=120,s=surface,pointerType='touch')=>{
    t+=20
    s['onpointer'+type]({type:'pointer'+type,button:0,pointerType,pointerId:id,
      clientX:x,clientY:y,timeStamp:t,preventDefault(){}})
  }
  return {pad,log,pointer,fire,skip:ms=>{t+=ms},advance:ms=>{t+=ms;pad.update()},disable:()=>{active=false;pad.update()}}
}

test('simultaneous thumbs steer and aim independently, including a rear shot',()=>{
  const {pad,log,pointer}=setup()
  pointer('down',3,135);pointer('move',3,191)
  pointer('down',6,711);pointer('move',6,711,175)
  assert.deepEqual(log,[['heading',1],['aim',2]])
  pointer('up',3,191)
  assert.deepEqual(log.slice(-2),[['steer',0],['aim',2]])
  pointer('up',6,711,175);log.length=0
  pad.update()
  assert.equal(log.length,0)
})

test('releasing or interrupting a touch cancels held inputs without a snap turn',()=>{
  const {pad,log,pointer,disable}=setup()
  pointer('down',1,140);pointer('move',1,102);pointer('cancel',1,102)
  assert.deepEqual(log[0],['heading',3])
  assert.deepEqual(log[1],['steer',0])
  log.length=0
  pointer('down',1,128);pointer('up',1,128)
  pointer('down',5,748);pointer('up',5,748)
  assert.deepEqual(log,[['aim',.125]])
  pad.key('KeyD',true);pad.key('KeyE',true)
  disable()
  assert.deepEqual(log.slice(-3),[['steer',1],['fire',undefined],['steer',0]])
})

test('pressing the mouse aims in world coordinates and holding the trigger repeats fire',()=>{
  const {pad,log,pointer,fire}=setup()
  pointer('down',1,102,80,undefined,'mouse')
  assert.deepEqual(log,[['aim',.125]])
  pointer('up',1,102,80,undefined,'mouse')
  pointer('down',9,653,290,fire)
  pad.update()
  pointer('up',9,653,290,fire)
  assert.deepEqual(log.slice(1),[['fire',undefined],['fire',undefined]])
})

test('a stream of simultaneous controls projects free steering before acknowledgement and matches authoritative curves',()=>{
  for(const mode of ['ranked','multiplayer','hyper']){
    const w=new World(mode),p=w.join(null,0),v=new View(mode)
    Object.assign(p,{x:0,z:0,x0:0,z0:0,t0:0,shieldEnd:0,dir:0})
    w.packet();v.apply(w.packet(p.id),0)
    v.pending.push({seq:3,action:5,lane:1,value:.5,tick:0},{seq:4,action:6,lane:2,value:.6,tick:0})
    w.command(p,[5,.5],3);w.command(p,[6,.6],4)
    for(let i=1;i<=6;i++){
      w.step()
      const f=v.frame(i*1000/w.hz,'live',0)
      assert.ok(Math.abs(f.me.x-p.x)+Math.abs(f.me.z-p.z)<.0001)
      if(i===2){v.apply(w.packet(),i*1000/w.hz);assert.equal(v.pending.length,0)}
    }
  }
})

test('the client quantizes directions and preserves the steering release while fire is pending',()=>{
  const g=new Game({offline:true})
  const w=g.local,p=g.localP
  w.pregame=null;w.pregameDirty=true;p.shieldEnd=0
  const t=performance.now()
  g.view.apply(w.packet(p.id),t)
  const messages=[]
  g.local=null;g.ws={readyState:1,send:s=>messages.push(s)};g.status='live'
  assert.equal(g.input('aim',NaN),false)
  assert.equal(g.input('heading',NaN),false)
  g.input('heading',-.45);g.input('steer',-.433);g.input('aim',-.251);g.input('steer',0)
  assert.deepEqual(messages,['H1,3550','A2,-43','G3,3749','A4,0'])
  g.close()
})

test('all compact arenas share one collision footprint with the display',()=>{
  for(const [capacity,size] of [[2,80],[4,95],[6,110]])for(const map of [0,1,2]){
    const w=new World('war',{capacity,map})
    assert.equal(w.size,size)
    const plan=obstaclesFor(map,size)
    assert.equal(w.obstacles,plan)
    for(const [x,z,width,depth] of plan){
      assert.ok(Math.abs(x)+width/2<size && Math.abs(z)+depth/2<size)
      assert.equal(w.blocked[w.index(x,z)],1)
    }
  }
})

test('the left stick holds its original reference as the camera rotates, while aim follows the camera',()=>{
  let north=1
  const {log,pointer,advance}=setup({pads:left=>({x:left?100:800,y:220,r:55}),
    aimAt:(x,y,d)=>(north+d)%4})
  pointer('down',3,125,195)
  pointer('down',6,775,245)
  assert.deepEqual(log,[['heading',1.5],['aim',3.5]])
  north=1.5
  advance(85)
  assert.deepEqual(log.slice(2),[['aim',0]])
  pointer('move',3,600,220)
  assert.deepEqual(log.slice(-2),[['heading',2],['aim',0]])
  pointer('cancel',6,775,245)
  pointer('up',3,600,220)
  assert.deepEqual(log.at(-1),['steer',0])
})

test('a quick centre tap fires once, but a drag fires down the stick first',()=>{
  const {log,pointer,advance}=setup({pads:()=>({x:750,y:200,r:54})})
  pointer('down',9,750,200)
  assert.deepEqual(log,[])
  pointer('up',9,750,200)
  assert.deepEqual(log,[['fire',undefined]])
  pointer('down',7,750,200)
  pointer('move',7,710,200)
  pointer('up',7,710,200)
  assert.deepEqual(log.slice(1),[['aim',3]])
  pointer('down',8,750,200)
  advance(70)
  assert.deepEqual(log.at(-1),['fire',undefined])
  pointer('cancel',8,750,200)
  advance(200)
  assert.equal(log.length,3)
})

test('gameplay consumes two-finger gestures and double taps while leaving ordinary page touches alone',()=>{
  const create=()=>({addEventListener(k,fn,opts){this[k]=fn;assert.notEqual(opts?.passive,true)},contains(t){return this===t}})
  const doc=create(),surface=create(),hud=create()
  let playing=false,prevented=0
  guardGestures(doc,surface,hud,()=>playing)
  const event={target:hud,touches:[{},{}],cancelable:true,preventDefault(){prevented++}}
  doc.touchstart(event);surface.dblclick(event)
  assert.equal(prevented,0)
  playing=true
  doc.touchmove(event);doc.gesturestart(event);surface.dblclick(event)
  assert.equal(prevented,3)
  event.touches.pop();doc.touchstart(event)
  assert.equal(prevented,3)
})

test('held fire survives dropped animation frames and ends on release, focus loss or interruption',()=>{
  let sample=null
  const timers={setInterval(fn){assert.equal(sample,null);sample=fn;return 0},clearInterval(k){assert.equal(k,0);sample=null}}
  const {pad,log,pointer,skip,disable}=setup({timers})
  pointer('down',1,712);pointer('move',1,670)
  assert.deepEqual(log,[['aim',3]])
  skip(15);sample()
  assert.equal(log.length,1)
  skip(65);sample()
  assert.deepEqual(log[1],['aim',3])
  pointer('up',1,670)
  assert.equal(sample,null)
  pad.key('KeyE',true);skip(80);sample()
  assert.deepEqual(log.slice(-2),[['fire',undefined],['fire',undefined]])
  pad.clear();assert.equal(sample,null)
  pointer('down',2,722);disable()
  assert.equal(sample,null)
})
