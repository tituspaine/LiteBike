import {test} from 'node:test'
import assert from 'node:assert/strict'
import {cosmetics,progress} from '../src/career.js'
import {watchedFrame} from '../src/redeploy.js'
import {respawnKit} from '../src/field-kit.js'
import {screenShot,visible} from '../src/space-controls.js'
import {tape} from '../src/film.js'
import {Game} from '../src/net.js'

test('switching mastery paths keeps progress, caps rewards and unlocks cosmetic colors',()=>{
  const p={}
  assert.equal(progress(p,[7,9,0,0]),'')
  p.challenge=2
  assert.equal(progress(p,[0,2,30,0]),'Victory salute')
  assert.deepEqual(p.challenges,[7,0,30,0])
  assert.equal(cosmetics(p).clan,false)
  p.challenge=0
  assert.equal(progress(p,[8,0,0,0]),'Etched weapon')
  assert.equal(progress(p,[1,0,0,0]),null)
  assert.equal(p.challenges[0],12)
  assert.equal(cosmetics(p).clan,true)
  p.hideRewards=[true]
  assert.equal(cosmetics(p).engraving,false)
  assert.equal(cosmetics(p).pose,true)
})

test('spectator selects living squadmates only, without mutating control identity',()=>{
  const me={id:1,dead:true,team:1},mate={id:2,team:1,speed:0},other={id:3,team:2}
  const f={phase:'live',me,players:[me,other,mate]}
  assert.equal(watchedFrame(f,3).me,mate)
  assert.equal(f.me,me)
  mate.dead=true
  assert.equal(watchedFrame(f,2),f)
  mate.dead=false;me.team=0
  assert.equal(watchedFrame(f,2),f)
  me.team=1;me.dead=false
  assert.equal(watchedFrame(f,2),f)
})
test('loadout changes require a dead human seat and respect sniper lock',()=>{
  const p={hp:100,primary:1,mod:2}
  assert.equal(respawnKit(p,'strike',10),false)
  p.hp=0
  assert.equal(respawnKit(p,'snipers',10),false)
  for(const bad of [9,22,13.5,NaN])assert.equal(respawnKit(p,'strike',bad),false)
  assert.equal(respawnKit(p,'relay',21),true)
  assert.deepEqual(p,{hp:0,primary:3,mod:2})
})
test('smoke and a solid deck occlude tap assistance, with a clear shot above the cloud',()=>{
  const me={x:0,z:3,eye:1.55,id:1,dir:0},p={x:0,z:-3,eye:1.55,id:2}
  const f={me,players:[me,p],mode:'strike',map:0,broken:[],pitch:0}
  assert.equal(screenShot(f,400,200,800,400,62).id,2)
  f.clouds=[{x:0,z:0,y:1.65,r:1.2}]
  assert.equal(visible(f,p),false)
  assert.equal(screenShot(f,400,200,800,400,62).id,undefined)
  me.eye=p.eye=4
  assert.equal(visible(f,p),true)
  me.x=p.x=17;me.eye=6.8;p.eye=1.55
  assert.equal(visible(f,p),false)
})
test('silent replay stores poses and impact context, never names or conversation',()=>{
  const film=tape(),me={id:1,x:0,z:0,name:'localHandle',dir:1,color:0}
  const other={...me,id:2,name:'otherHandle',x:3}
  const f={mode:'strike',phase:'live',me,players:[me,other],map:0,events:[],chat:'testVoice'}
  for(let t=0;t<120;t+=.1)film.capture(f,t)
  f.events=[{type:'ko',id:1,victim:2,kind:'frag'}]
  film.capture(f,121)
  assert.ok(film.clip.frames.length<=60)
  assert.doesNotMatch(JSON.stringify(film.clip),/localHandle|otherHandle|testVoice/)
})
test('repeated retries in a private match never silently move a player to practice',()=>{
  const g=Object.create(Game.prototype)
  Object.assign(g,{party:'private',status:'live',retries:0})
  for(let i=0;i<4;i++){
    g.retry();clearTimeout(g.timer)
    assert.equal(g.status,'reconnecting')
    assert.equal(g.local,undefined)
  }
})
