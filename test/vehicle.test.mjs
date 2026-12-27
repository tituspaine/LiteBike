import test from 'node:test'
import assert from 'node:assert/strict'
import {makeBike} from '../src/bike.js'

function inspect(bike,seen){
  let draws=0,triangles=0
  bike.traverseVisible(part=>{
    if(!part.isMesh)return
    const g=part.geometry
    draws++
    triangles+=g.index.count/3
    if(seen.has(g))return
    seen.add(g)
    const size=g.attributes.position.count
    assert.ok(size>0&&size<=65535)
    assert.equal(g.index.count%3,0)
    assert.ok(g.index.array.every(i=>i<size))
    for(const attr of Object.values(g.attributes)){
      assert.equal(attr.count,size)
      assert.ok(attr.array.every(Number.isFinite))
    }
  })
  return {draws,triangles}
}

test('all chassis and kit pairs fit the mobile budgets and return to the studio mesh',()=>{
  const hero=makeBike(),peer=makeBike('#00ffff',false),seen=new Set()
  const combinations=new Set()
  for(let chassis=0;chassis<5;chassis++)for(let kit=0;kit<4;kit++){
    hero.userData.configure(chassis,kit)
    peer.userData.configure(chassis,kit)
    const studio=inspect(hero,seen)
    combinations.add(hero.children.map(part=>part.geometry.id).join('-'))
    hero.userData.race(true)
    const race=inspect(hero,seen)
    assert.ok(studio.triangles>race.triangles)
    assert.ok(race.draws<=4&&race.triangles<12000)
    const distant=inspect(peer,seen)
    assert.ok(distant.draws<=3&&distant.triangles<6000)
    peer.userData.mounted(false)
    const pit=inspect(peer,seen)
    assert.ok(pit.triangles>distant.triangles&&pit.triangles<race.triangles)
    peer.userData.mounted(true)
    assert.deepEqual(inspect(peer,seen),distant)
    hero.userData.race(false)
    assert.deepEqual(inspect(hero,seen),studio)
  }
  assert.equal(combinations.size,20)
})

test('riders share buffers while paint, wheel spin and the pit canopy stay independent',()=>{
  const a=makeBike('#ee5500',false),b=makeBike('#00ccff',false)
  for(const bike of [a,b]){
    bike.userData.mounted(false)
    bike.userData.configure(3,0)
  }
  assert.equal(a.children[0].geometry,b.children[0].geometry)
  const u=a.children[0].material.uniforms,v=b.children[0].material.uniforms
  a.userData.tint('#ff0000')
  assert.equal(u.paint.value.getHex(),0xff0000)
  assert.equal(v.paint.value.getHex(),0x00ccff)
  a.userData.pitSpin(.65,1)
  assert.equal(u.sine.value.x,0)
  assert.ok(Math.abs(u.sine.value.y-Math.sin(-1))<1e-6)
  assert.equal(v.sine.value.y,0)
  a.userData.canopy(0)
  assert.ok(a.children[1].scale.y<b.children[1].scale.y)
  a.userData.canopy(1)
  assert.equal(a.children[1].scale.y,1)
})

test('a boosted corner transitions back to a neutral turntable pose',()=>{
  const bike=makeBike()
  const u=bike.children[0].material.uniforms
  bike.userData.race(true)
  bike.userData.update(1/60,22,2,.36,.87)
  assert.equal(u.lean.value,.36)
  assert.equal(u.boost.value,.87)
  assert.notEqual(u.sine.value.x,0)
  bike.userData.showroom(true)
  for(const key of ['lean','boost','suspension'])assert.equal(u[key].value,0)
})
