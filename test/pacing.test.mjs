import {test} from 'node:test'
import assert from 'node:assert/strict'
import {bindSteering} from '../src/steering.js'
import {Pacing} from '../src/pacing.js'
function gestures(swipe=false){
  const el={}, commands=[]
  bindSteering(el,{enabled:()=>true,closePings:()=>false,swipeAnywhere:()=>swipe,act:a=>commands.push(a),width:()=>900})
  const send=(kind,x,y=150,id=1)=>el['onpointer'+kind]({pointerId:id,pointerType:'touch',clientX:x,clientY:y,button:0})
  return {commands,send}
}
test('outer touches trigger immediately and never turn twice on release',()=>{
 const {commands,send}=gestures()
 send('down',110)
 assert.deepEqual(commands,['left'])
 send('move',180);send('up',180)
 send('down',711)
 assert.deepEqual(commands,['left','right'])
})
test('center gestures and optional all-screen swipes never emit an extra command',()=>{
 for(const swipe of [true,false]){
  const {commands,send}=gestures(swipe)
  const x=swipe?88:450
  send('down',x);send('move',x,110);send('up',x,80)
  send('down',x);send('move',x-30);send('up',x-30)
  send('down',x);send('cancel',x);send('up',x)
  assert.deepEqual(commands,['boost','left'])
 }
})
test('scale falls under sustained 30 fps load, ignores suspension, and cautiously recovers',()=>{
 const p=new Pacing();let limit=1.28,t=200
 const step=dt=>{t+=dt;limit=p.frame(t,limit,1.28)}
 for(let i=0;i<61;i++)step(1000/30)
 assert.equal(limit,.8)
 step(9000)
 for(let i=0;i<320;i++)step(1000/60)
 assert.equal(limit,.8)
 for(let i=0;i<110;i++)step(1000/60)
 assert.ok(limit>.8&&limit<=1.28)
})

test('double tap fires once without turning, downward swipe places a barrier',()=>{
 const {commands,send}=gestures()
 send('down',440);send('up',440)
 assert.deepEqual(commands,[])
 send('down',451);send('up',451)
 send('down',465);send('move',470,200);send('up',485,214)
 assert.deepEqual(commands,['fire','block'])
})
