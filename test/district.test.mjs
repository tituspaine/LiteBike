import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {district} from '../src/district.js'
import {obstaclesFor} from '../src/prematch.js'

// The district uses 2D canvases only for painting textures. Keep real Three
// geometry, transforms, visibility and disposal in this headless test.
function canvas(){
  const noop=()=>{}
  const gradient=()=>({addColorStop:noop})
  const element={getContext:()=>context}
  const context={
    canvas:element,beginPath:noop,arc:noop,moveTo:noop,lineTo:noop,
    fill:noop,stroke:noop,strokeRect:noop,fillRect:noop,fillText:noop,
    setTransform:noop,setLineDash:noop,scale:noop,transform:noop,
    save:noop,restore:noop,translate:noop,rotate:noop,
    createLinearGradient:gradient,createRadialGradient:gradient
  }
  return element
}

test('district meshes fit the phone budget and follow the same collision plan at every radius',t=>{
  const previous=globalThis.document
  globalThis.document={createElement:canvas}
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document})
  const scene=new T.Scene(),road={value:null},camera=new T.PerspectiveCamera()
  const map=district(scene,true,road,new T.Texture())
  let disposed=0,built=0
  for(const size of [80,95,110])for(const stage of [0,1,2]){
    camera.position.set(0,4,7)
    map.update(stage,size,false,camera,null,0)
    assert.equal(disposed,built++)
    const group=scene.children[0],surface=road.value
    assert.equal(scene.children.length,1)
    surface.addEventListener('dispose',()=>disposed++)
    const bounds=obstaclesFor(stage,size)
    const vertices=group.children[0].geometry.getAttribute('position')
    for(const [x,z,w,d] of bounds){
      const found=new Set()
      for(let i=0;i<vertices.count;i++){
        const X=vertices.getX(i)-x,Z=vertices.getZ(i)-z
        if(vertices.getY(i)===0&&Math.abs(X)===w/2&&Math.abs(Z)===d/2)found.add([X,Z].join(','))
      }
      assert.equal(found.size,4,'each collision rectangle has four matching base corners')
    }
    let draws=0,triangles=0
    group.traverseVisible(mesh=>{
      if(!mesh.isMesh)return
      const geometry=mesh.geometry
      draws++
      triangles+=geometry.index.count/3*(mesh.isInstancedMesh?mesh.count:1)
      assert.ok(geometry.index.array.every(index=>index<geometry.attributes.position.count))
      for(const attr of Object.values(geometry.attributes))assert.ok(attr.array.every(Number.isFinite))
    })
    assert.ok(draws<=4&&triangles<22000)
    const particles=group.children[2].geometry
    map.update(stage,size,false,camera,null,.33,true)
    assert.ok(particles.drawRange.count>0&&particles.drawRange.count<particles.index.count)
    map.update(stage,size,false,camera,null,.67,false)
    assert.equal(group.children[2].geometry,particles)
    assert.equal(particles.drawRange.count,Infinity)
    map.update(stage,size,true,camera,null,1)
    assert.equal(group.visible,false)
    camera.position.y=60
    map.update(stage,size,false,camera,null,2)
    assert.equal(group.visible,true)
    assert.equal(group.children.filter(part=>part.visible).length,1)
    assert.equal(road.value,surface)
    assert.equal(scene.children[0],group)
  }
  map.dispose()
  assert.equal(disposed,built)
  assert.equal(scene.children.length,0)
})
