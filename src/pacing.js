// Measure frame presentation intervals. Use a short emergency window for
// repeated misses, then a much slower recovery to avoid oscillating on a
// phone whose thermal limit is changing. Never mix background gaps into FPS.
export class Pacing {
  constructor(){this.hist=new Uint16Array(351);this.reset()}
  reset(){
    this.start=this.last=this.frames=this.misses=this.fast=this.streak=0
    this.fps=this.p95=this.drops=0;this.hist.fill(0)
  }
  restart(ms){
    this.start=this.last=ms
    this.frames=this.misses=this.streak=0;this.hist.fill(0)
  }
  frame(ms,limit,ceiling){
    const gap=ms-this.last
    if(!this.start||gap>350||gap<=0){
      this.restart(ms);this.fast=0
      return limit
    }
    this.last=ms;this.frames++
    this.hist[Math.round(gap)]++
    if(gap>23)this.misses++
    this.streak=gap>27?this.streak+1:0
    const age=ms-this.start
    const urgent=this.streak>=7&&limit>.8
    if(age<900&&!urgent)return limit
    this.fps=Math.round(1000*this.frames/age)
    this.drops=this.misses
    const late=this.misses/this.frames
    let remaining=Math.ceil(.95*this.frames)
    for(let i=0;i<this.hist.length;i++){
      remaining-=this.hist[i]
      if(remaining<=0){this.p95=i;break}
    }
    this.restart(ms)
    if(urgent||this.fps<50||late>.18){
      this.fast=0
      return Math.max(.8,Math.round(limit*(this.fps<36?.78:.9)*100)/100)
    }
    this.fast=this.fps>=57&&late<.045?this.fast+1:0
    if(this.fast>=7){
      this.fast=0
      return Math.min(ceiling,Math.round((limit+.08)*100)/100)
    }
    return limit
  }
}
