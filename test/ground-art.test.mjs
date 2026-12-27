import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {arsenal} from '../src/ground-kit.js'
import {markers} from '../src/ground-markers.js'
import {covers} from '../src/ground.js'
import {orbital} from '../src/ground-deck.js'
import {terrain,heightAt} from '../src/terrain.js'

test('all operator kits keep the articulated parts together and use a cheap remote silhouette',()=>{
  for(const kit of arsenal()){
    assert.ok(kit.distant.index.count/3<230)
    assert.ok(kit.distant.index.count<kit.body.index.count)
    assert.ok(kit.full.index.count/3<9000)
    for(const mesh of [kit.distant,kit.body,kit.full]){
      const v=mesh.attributes.position.count
      assert.ok(mesh.index.array.every(i=>i<v))
      for(const attr of Object.values(mesh.attributes)){
        assert.equal(attr.count,v)
        assert.ok(attr.array.every(Number.isFinite))
      }
    }
    const tags=kit.full.attributes.coat,parts=new Set()
    for(let i=0;i<tags.count;i++)parts.add(Math.floor(tags.getW(i)/2))
    assert.deepEqual([...parts].sort(),[0,1,2,3])
  }
})

test('five shooters share one reusable batch, with contact shadows tilted to match the ramp',()=>{
  const scene=new T.Scene(),batch=markers(scene)
  const b=terrain(0).ramps[0],floor=heightAt(b,b.x,b.z)
  for(let i=0;i<5;i++)batch.add({x:b.x,z:b.z,y:floor,floor,dir:0},i%2,1,0)
  assert.equal(scene.children.length,1)
  const [mesh]=scene.children
  assert.equal(mesh.count,15)
  assert.ok(mesh.instanceMatrix.array.every(Number.isFinite))
  const mat=new T.Matrix4()
  mesh.getMatrixAt(0,mat)
  const v=new T.Vector3(.71,0,0).applyMatrix4(mat)
  assert.ok(Math.abs(v.y-heightAt(b,v.x,v.z)-.017)<.0001)
  batch.clear()
  assert.equal(mesh.count,0)
  assert.equal(mesh.visible,false)
})

test('all three stations retain cover, glass breaches and moving structures at low detail',t=>{
  // Use real Three meshes and only stub the canvas used to paint the atlas.
  const previous=globalThis.document
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document})
  globalThis.document={createElement(){
    const canvas={getContext:()=>g}
    const g=new Proxy({canvas,createLinearGradient:()=>({addColorStop(){}}),
      createImageData:(w,h)=>({data:new Uint8Array(w*h*4)})},{get:(obj,key)=>obj[key]??(()=>{})})
    return canvas
  }}
  for(const map of [0,1,2]){
    const plan=covers(map)
    const station=orbital(plan,map,false,true)
    const hull=station.group.children.find(a=>a.geometry?.attributes.moduleID)
    const matrix=hull.instanceMatrix.array,initial=matrix.slice()
    const count=hull.count
    const glass=station.group.children.filter(a=>a.geometry?.type==='BoxGeometry'&&!a.isInstancedMesh)
    const broken=plan.map((_,i)=>i).filter(i=>plan[i][5]!=='solid')
    assert.equal(glass.length,plan.filter(b=>b[5]==='glass').length)
    station.update({lowDetail:true,broken},2)
    assert.ok(hull.count<count)
    assert.ok(hull.count*12<26000)
    assert.ok(glass.every(m=>!m.visible))
    assert.notDeepEqual(matrix,initial)
    assert.ok(hull.geometry.attributes.moduleID.array.slice(0,hull.count).some(id=>id>=5))
    station.update({lowDetail:false,broken:[]},3)
    assert.equal(hull.count,count)
    assert.deepEqual(matrix,initial)
    assert.ok(glass.every(m=>m.visible))
  }
})
