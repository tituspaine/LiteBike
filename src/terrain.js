// Space War. Platforms extend the existing solid roofs. The deck slab has
// open space beneath it and the wedge is solid down to the ground. All
// dimensions and elevations are in metres, shared with the WebGL scene.
export const SLAB=.4
const maps=Array.from({length:3},()=>({ramps:[],decks:[]}))
const empty={ramps:[],decks:[]}
export const terrain=map=>maps[map]||empty
export const hasTerrain=mode=>mode!=='range'&&mode!=='relay'
function deck(map,name,x,z,w,d,y){
  maps[map].decks.push({x,z,w,d,y,name})
}
function ramp(map,name,x,z,w,d,y,dir,base=0){
  maps[map].ramps.push({x,z,w,d,y,name,dir,base})
}
for(const side of [-1,1]){
  deck(0,'Skybridge',17*side,0,5,9,5.6)
  deck(1,'Overwatch',0,8*side,12,3.5,4.8)
  deck(2,'Spine',0,11*side,14,4,6.3)
  deck(2,'Burrow',0,25*side,16,3,2.6)
  for(const lane of [-1,1]){
    const dir=side>0?'-x':'+x',along=side>0?'-z':'+z'
    ramp(0,'Skybridge',25*side,9*lane,11,4,5.6,dir)
    ramp(1,'Overwatch',25*side,8*lane,10,3.5,4.8,dir)
    ramp(2,'Spine',9*lane,19.75*side,4,7.5,6.3,along,2.6)
    ramp(2,'Burrow',3.5*lane,28.75*side,3,4.5,2.6,along)
  }
}
export function heightAt(b,x,z){
  if(!b.dir)return b.y
  const offset=b.dir[1]==='x'?(x-b.x)/b.w:(z-b.z)/b.d
  return b.base+(b.y-b.base)*Math.min(1,Math.max(0,.5+(b.dir[0]==='+'?offset:-offset)))
}
function intersect(b,x,z,eye,vx,vz,slope){
  const dx=x-b.x,dz=z-b.z,hx=b.w*.5,hz=b.d*.5
  let lo=0,hi=Infinity
  if(Math.abs(vx)<1e-9){if(Math.abs(dx)>hx)return Infinity}
  else{
    const a=-dx/vx,s=hx/Math.abs(vx)
    lo=Math.max(lo,a-s);hi=a+s
  }
  if(Math.abs(vz)<1e-9){if(Math.abs(dz)>hz)return Infinity}
  else{
    const a=-dz/vz,s=hz/Math.abs(vz)
    lo=Math.max(lo,a-s);hi=Math.min(hi,a+s)
  }
  if(hi<lo)return Infinity
  // Clip against both planes of the slab, or the base and incline of a
  // wedge. Parameter t is horizontal distance for a unit direction.
  const floor=b.dir?0:b.y-SLAB
  if(eye+slope*lo<floor){
    if(slope<=0)return Infinity
    lo=(floor-eye)/slope
  }
  if(slope<0)hi=Math.min(hi,(floor-eye)/slope)
  if(lo>hi)return Infinity
  const gradient=!b.dir?0:(b.y-b.base)*(b.dir[0]==='+'?1:-1)*(b.dir[1]==='x'?vx/b.w:vz/b.d)
  const above=eye+slope*lo-heightAt(b,x+vx*lo,z+vz*lo)
  if(above>0){
    if(slope>=gradient)return Infinity
    lo+=above/(gradient-slope)
  }
  return lo<=hi?lo:Infinity
}
export function terrainRay(map,x,z,eye,vx,vz,slope){
  const t=terrain(map)
  let nearest=Infinity
  for(const r of t.ramps)nearest=Math.min(nearest,intersect(r,x,z,eye,vx,vz,slope))
  for(const b of t.decks)nearest=Math.min(nearest,intersect(b,x,z,eye,vx,vz,slope))
  return nearest
}
