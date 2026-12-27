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
    const load=Math.abs(m.steering||0)
    const rpm=40+Math.min(33,m.speed/(1+v)*.6)+Math.sin(t*2)*1.5+v*39+load*6
    this.osc.forEach((o,i)=>o.frequency.setTargetAtTime(rpm*(1<<i)+i,this.c.currentTime,.12))
    this.wind.gain.setTargetAtTime(v?.114:.018+load*.027,this.c.currentTime,.18)
  }
  fx(kind,pan=0,volume=1){
    if(!this.c||this.muted)return
    const c=this.c,t=c.currentTime
    if(['pulse','lance','scatter','block','burnout'].includes(kind)){
      const [freq,end,d,gain,noise]={
        pulse:[1120,110,.21,.105,.095],lance:[2250,91,.42,.095,.15],
        scatter:[520,56,.34,.095,.31],block:[330,59,.27,.093,.08],burnout:[74,227,.65,.083,.20]
      }[kind]
      // Give a shot its azimuth in the listener's current view. Reuse
      // the noise sample with varied offsets for repeated trigger pulls.
      let out=this.bus
      if(pan&&c.createStereoPanner){
        out=c.createStereoPanner()
        out.pan.value=Math.max(-1,Math.min(1,pan))
        out.connect(this.bus)
      }
      const impact=kind==='scatter'||kind==='lance'
      const s=c.createOscillator(),src=c.createBufferSource(),crunch=c.createBiquadFilter()
      s.type=kind==='burnout'?'sawtooth':'triangle'
      s.frequency.setValueAtTime(freq*(.969+Math.random()*.062),t);s.frequency.exponentialRampToValueAtTime(end,t+d)
      src.buffer=this.noise;crunch.type=kind==='burnout'?'bandpass':'lowpass'
      crunch.frequency.setValueAtTime(impact?6700:2200,t);crunch.frequency.exponentialRampToValueAtTime(kind==='burnout'?3800:160,t+d)
      const envelope=(src,g,decay)=>{
        const vol=c.createGain()
        vol.gain.setValueAtTime(.0001,t);vol.gain.exponentialRampToValueAtTime(g*volume,t+.005);vol.gain.exponentialRampToValueAtTime(.0001,t+decay)
        src.connect(vol);vol.connect(out)
      }
      src.connect(crunch);envelope(crunch,noise,d);envelope(s,gain,d)
      if(kind!=='burnout'){
        const kick=c.createOscillator()
        kick.type='sine'
        kick.frequency.setValueAtTime(impact?175:154,t)
        kick.frequency.exponentialRampToValueAtTime(46,t+.14)
        envelope(kick,impact?.23:.14,.17)
        kick.start();kick.stop(t+.18)
      }
      s.start();src.start(t,Math.random());s.stop(t+d);src.stop(t+d)
      return
    }
    if(kind==='podium'||kind==='round'||kind==='start'){
      // One filtered burst per transition, with a softer tail at the podium.
      const d=kind==='podium'?.82:kind==='round'?.39:.21
      const s=c.createBufferSource(),g=c.createGain(),filter=c.createBiquadFilter()
      s.buffer=this.noise;filter.type='lowpass'
      filter.frequency.setValueAtTime(kind==='start'?180:3400,t)
      filter.frequency.exponentialRampToValueAtTime(kind==='start'?2100:95,t+d)
      g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.19,t+d*.13);g.gain.exponentialRampToValueAtTime(.0001,t+d)
      s.connect(filter);filter.connect(g);g.connect(this.bus);s.start(t);s.stop(t+d)
      return
    }
    const d=kind==='crash'?.46:kind==='boost'?.38:.13
    const g=c.createGain();g.connect(this.bus)
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(kind==='crash'?.32:.09,t+.009);g.gain.exponentialRampToValueAtTime(.0001,t+d)
    let o
    if(kind==='crash'){o=c.createBufferSource();o.buffer=this.noise;o.playbackRate.exponentialRampToValueAtTime(.08,t+d)}
    else{o=c.createOscillator();o.frequency.setValueAtTime(kind==='tick'?610:kind==='ko'?330:kind==='boost'?85:390,t);o.frequency.exponentialRampToValueAtTime(kind==='tick'?460:kind==='ko'?1300:kind==='boost'?680:90,t+d)}
    o.connect(g);o.start();o.stop(t+d+.01)
  }
}
