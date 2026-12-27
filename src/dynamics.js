// Visual suspension, steering and reconciliation only. The server owns all
// hit tests. The surface contact patch remains at ground level while leaning.
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const turn=Math.PI/2
const angle=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b))
const damp=(rate,dt)=>1-Math.exp(-rate*dt)
export class Chase {
  constructor(){this.fresh=true}
  reset(p){
    this.id=p.id;this.deaths=p.deaths
    this.x=p.x;this.z=p.z;this.yaw=this.look=-p.dir*turn
    this.bank=this.bankSpeed=this.roll=this.throttle=this.kick=0
    this.travel=this.fork=this.shock=this.shift=0
    this.speed=p.speed;this.fresh=false
  }
  step(p,dt,reduced=false){
    const yaw=-p.dir*turn
    const reset=this.fresh||this.id!==p.id||this.deaths!==p.deaths||dt>.096||
      (this.x-p.x)**2+(this.z-p.z)**2>225
    if(reset)this.reset(p)
    const steer=p.steering||0
    // Integrate one frame of velocity first. Only damp the residual error
    // from a network correction, never the constant forward speed itself.
    const travel=dt*p.speed
    this.travel+=travel
    const dyaw=angle(yaw,this.yaw)
    let x=p.x,z=p.z
    if(!reset&&p.speed&&this.speed&&Math.abs(dyaw)<.48&&dt>0){
      const predictedX=this.x-Math.sin(yaw)*travel
      const predictedZ=this.z-Math.cos(yaw)*travel
      const ex=predictedX-p.x,ez=predictedZ-p.z
      const dist2=ex*ex+ez*ez
      if(dist2<9){
        const keep=Math.min(Math.exp(-dt*17),.84/Math.sqrt(dist2+1e-9))
        x+=ex*keep;z+=ez*keep
      }
    }
    this.x=x;this.z=z
    this.speed=p.speed
    this.yaw+=dyaw
    // Keep the camera above the rear wheel for normal steering, allow the
    // rear to slide into view on a flick, and catch up faster on snap turns.
    const diff=angle(this.yaw,this.look)
    this.look+=diff*damp(reduced?80:Math.abs(diff)>.65?30:18,dt)
    const boostStep=((p.boost>0?1:0)-this.throttle)*damp(p.boost>0?11:6,dt)
    this.throttle+=boostStep
    const target=reduced?0:clamp(-.51*steer+diff*.32,-.61,.61)
    // Closed form critically damped lean; stable across dropped frames.
    const offset=this.bank-target, rate=26
    const speed=this.bankSpeed+offset*rate, fall=Math.exp(-rate*dt)
    this.bank=target+(offset+speed*dt)*fall
    this.bankSpeed=(this.bankSpeed-rate*speed*dt)*fall
    this.roll+=(this.bank*.068-this.roll)*damp(10,dt)
    this.shift+=(this.bank*.86-this.shift)*damp(13,dt)
    this.shock=reduced?0:clamp(this.shock*Math.exp(-dt*9)+boostStep*.074,-.038,.038)
    this.kick*=Math.exp(-dt*21)
    this.fork=reduced?0:Math.sin(this.travel*.82)*.009+Math.sin(this.travel*1.94)*.005
    this.bodyYaw=this.yaw-.27*Math.sin(angle(this.yaw,this.look))
    return this
  }
}
