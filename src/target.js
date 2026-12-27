// Select from the last rendered screen, including the rider's tag and
// silhouette. Keep this in CSS pixels to make taps independent of render DPR.
export function selectRider(me,list,x,y){
  let best=null,score=Infinity
  for(const mark of list){
    const p=mark.p
    if(p===me||p.dead||p.out||mark.covered)continue
    const left=mark.x,top=mark.y,mid=mark.bodyY??top
    const w=Math.max(20,Math.min(72,Math.abs(mid-top)*.88+14))
    const h=Math.max(19,Math.min(60,Math.abs(mid-top)*.9+11))
    const bx=mark.bodyX??left
    const tag=((x-left)/27)**2+((y-top)/18)**2
    const body=((x-bx)/w)**2+((y-mid)/h)**2
    const v=Math.min(tag,body)
    if(v>1)continue
    const rank=v+Math.min(.09,(mark.d||0)/60000)
    if(rank<score){best=p;score=rank}
  }
  return best
}
