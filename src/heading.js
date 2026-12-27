// Headings are clockwise quarter-turns from north. Keep cardinal vectors
// exact so existing right-angle moves line up with the same world grid.
export function wrap(d) {
  const n=d%4
  return n<0 ? n+4 : n || 0
}
export function dx(d) {
  if (Number.isInteger(d)) return d&1 ? d&2 ? -1 : 1 : 0
  return Math.sin(d*Math.PI/2)
}
export function dz(d) {
  if (Number.isInteger(d)) return d&1 ? 0 : d&2 ? 1 : -1
  return -Math.cos(d*Math.PI/2)
}
export function turnRate(hz) {
  return (hz>=50 ? 235 : hz>=40 ? 222 : hz>=30 ? 210 : 200)/(90*hz)
}
export function bearing(x,z) {return wrap(Math.atan2(x,-z)*2/Math.PI)}
export const coord=n=>Math.round(n*1e5)/1e5

// A one-metre sweep may enter two new cells. Include the cell crossed
// first, even on diagonals where testing endpoints would leave holes.
export function bridge(w,x,z,x2,z2) {
  const a=Math.round(x),b=Math.round(z),c=Math.round(x2),d=Math.round(z2)
  if (a===c || b===d) return -1
  const tx=((a+c)*.5-x)/(x2-x),tz=((b+d)*.5-z)/(z2-z)
  return tx<tz ? w.index(c,b) : w.index(a,d)
}

// Move toward a requested heading by at most one legal turn step. The
// simulation and local prediction use exactly the same shortest-arc rule.
export function seekDelta(from,to,hz){
  let d=wrap(to-from)
  if(d>2)d-=4
  const max=turnRate(hz)
  return Math.max(-max,Math.min(max,d))
}
