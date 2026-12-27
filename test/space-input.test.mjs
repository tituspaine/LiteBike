import test from 'node:test'
import assert from 'node:assert/strict'
import {Ground,equipped,guns} from '../src/ground.js'
import {screenShot,visible} from '../src/space-controls.js'
import {bearing} from '../src/heading.js'
import {Game} from '../src/net.js'

test('space loadouts trade reload speed for capacity, never damage or fire rate',()=>{
  for(let id=0;id<4;id++)for(let mod=0;mod<3;mod++){
    const g=equipped(id,mod),base=guns[id]
    assert.equal(g.damage,base.damage)
    assert.equal(g.delay,base.delay)
    assert.equal(Math.sign(g.mag-base.mag),[0,-1,1][mod])
    assert.equal(Math.sign(g.reload-base.reload),[0,-1,1][mod])
    const w=new Ground('strike',{pregame:false})
    const p=w.addHuman('one',0,0,0,0,id,String(mod))
    assert.equal(w.packet().players[0].ammo,g.mag)
    p.rounds[0]--
    w.command(p,'I1,0,0,0,0,1,0,0');w.step()
    assert.equal(p.reloadEnd-1,Math.round(g.reload*30))
    for(let i=0;i<Math.round(g.reload*30);i++)w.step()
    assert.equal(p.rounds[0],g.mag)
  }
  assert.equal(equipped(4,2).mag,guns[4].mag)
  for(const mode of ['snipers','outpost']){
    const game=new Game({mode,weapon:3,tuning:2,offline:true})
    const p=game.frame().me
    assert.equal(p.mod,mode==='snipers'?0:2)
    assert.equal(p.ammo,mode==='snipers'?5:6)
    game.close()
  }
})

test('camera taps reach both sides, turn with the view and exclude friendly targets',()=>{
  const me={id:1,x:0,z:0,team:1,dir:0}
  const f={me,players:[me],pitch:0,broken:[],map:0}
  for(const sign of [-1,1]){
    const enemy={id:2,x:sign*3,z:-4,team:2}
    f.players=[me,enemy]
    const x=400+150*sign
    assert.equal(screenShot(f,x,221,800,400,90).dir,bearing(enemy.x,enemy.z))
    assert.equal(screenShot(f,x,221,800,400,90).id,2)
    enemy.team=1
    assert.equal(screenShot(f,x,221,800,400,90).id,undefined)
  }
  me.dir=1
  const p={id:2,x:4,z:0,team:2}
  f.players=[me,p]
  assert.equal(screenShot(f,400,192,800,400,90).id,2)
  assert.ok(screenShot(f,400,192,800,400,90).pitch>0)
  assert.ok(screenShot(f,400,235,800,400,90).pitch<0)
})

test('screen targeting ignores solid cover and opens only after the panel breaks',()=>{
  const me={x:-13,z:0,dir:1,team:1,id:1},p={x:-6,z:0,id:2,team:2}
  const f={me,players:[me,p],pitch:0,map:2,broken:[]}
  assert.equal(visible(f,p),false)
  assert.equal(screenShot(f,400,210,800,400,90).id,undefined)
  f.broken.push(21)
  assert.equal(visible(f,p),true)
  assert.equal(screenShot(f,400,210,800,400,90).id,2)
  me.z=p.z=10
  assert.equal(visible(f,p),false)
})
