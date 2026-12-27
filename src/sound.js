// Local synthesised motor, wind, turn and impact effects only.
export class Motor{
  constructor(muted){this.muted=muted}
  start(){
    try{
      if(!this.c){
        const c=this.c=new AudioContext(), bus=this.bus=c.createGain()
        bus.connect(c.destination);bus.gain.value=0
        this.drive=c.createGain();this.drive.gain.value=.065;this.drive.connect(bus)
        const low=c.createBiquadFilter();low.frequency.value=390;low.connect(this.drive)
        this.osc=[58,117,233].map((base,i)=>{
          const o=c.createOscillator();o.frequency.value=base;o.type=i===2?'sine':'sawtooth';o.connect(low);o.start();return o
        })
        const noise=this.noise=c.createBuffer(1,c.sampleRate*2,c.sampleRate)
        const d=noise.getChannelData(0)
        for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1
        this.wind=c.createGain();this.wind.gain.value=.015;this.wind.connect(bus)
        const src=c.createBufferSource();src.buffer=noise;src.loop=true
        const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=2000;src.connect(f);f.connect(this.wind);src.start()
      }
      this.active=true;this.hold(false);this.c.resume().catch(()=>{});this.level()
    }catch{}
  }
  level(){if(this.bus)this.bus.gain.setTargetAtTime(this.active&&!this.muted&&!document.hidden?.68:0,this.c.currentTime,.04)}
  hold(on){if(this.drive)this.drive.gain.setTargetAtTime(on?0:.065,this.c.currentTime,.085);if(on&&this.wind)this.wind.gain.setTargetAtTime(0,this.c.currentTime,.08)}
  stop(){this.active=false;this.level()}
  update(m,t){
    if(!this.osc||this.muted||m.dead||m.speed===0)return
    const v=m.boost>0?1:0
    this.osc.forEach((o,i)=>o.frequency.setTargetAtTime((58+Math.sin(t*2)*1.5+v*39)*(1<<i)+i,this.c.currentTime,.135))
    this.wind.gain.setTargetAtTime(v?.135:.018,this.c.currentTime,.18)
  }
  fx(kind){
    if(!this.c||this.muted)return
    const c=this.c,t=c.currentTime,d=kind==='crash'?.46:kind==='boost'?.38:.13
    const g=c.createGain();g.connect(this.bus)
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(kind==='crash'?.32:.09,t+.009);g.gain.exponentialRampToValueAtTime(.0001,t+d)
    let o
    if(kind==='crash'){o=c.createBufferSource();o.buffer=this.noise;o.playbackRate.exponentialRampToValueAtTime(.08,t+d)}
    else{o=c.createOscillator();o.frequency.setValueAtTime(kind==='tick'?610:kind==='ko'?330:kind==='boost'?85:390,t);o.frequency.exponentialRampToValueAtTime(kind==='tick'?460:kind==='ko'?1300:kind==='boost'?680:90,t+d)}
    o.connect(g);o.start();o.stop(t+d+.01)
  }
}
