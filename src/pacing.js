// Sample only visible, active race frames. Adjust in discrete steps to avoid
// reallocating the WebGL buffers every time a single frame misses its budget.
export class Pacing {
  constructor(){this.reset()}
  reset(){
    this.start=0;this.frames=0;this.misses=0;this.fast=0;this.fps=0
  }
  frame(ms,limit,ceiling){
    if(!this.start||ms-this.last>350){
      this.start=this.last=ms;this.frames=this.misses=this.fast=0
      return limit
    }
    const gap=ms-this.last
    this.last=ms
    this.frames++
    if(gap>23)this.misses++
    const age=ms-this.start
    if(age<900)return limit
    this.fps=Math.round(1000*this.frames/age)
    const late=this.misses/this.frames
    this.frames=this.misses=0;this.start=ms
    if(this.fps<46||late>.24){
      this.fast=0
      return Math.max(.8,Math.round(limit*(this.fps<32?.78:.9)*100)/100)
    }
    this.fast=this.fps>=57&&late<.06?this.fast+1:0
    if(this.fast>=7){
      this.fast=0
      return Math.min(ceiling,Math.round((limit+.1)*100)/100)
    }
    return limit
  }
}
