// Local synthesised motor, wind, turn and impact effects only.
// Cook a short, dry impulse for each weapon once per audio context.
// Fast bursts then need only one buffer source and gain per trigger.
function discharge(c,kind,noise){
  const pulse=kind==='pulse',lance=kind==='lance'
  const duration=pulse?.25:lance?.49:.39
  const buffer=c.createBuffer(1,Math.ceil(duration*c.sampleRate),c.sampleRate)
  const out=buffer.getChannelData(0),dt=1/c.sampleRate
  const fundamental=pulse?116:lance?101:84
  const coil=pulse?1120:lance?2080:580
  let cone=0,air=0,body=0,arc=0
  const first=Math.round((lance?.087:.051)*c.sampleRate)
  const second=Math.round(.13*c.sampleRate)
  for(let i=0;i<out.length;i++){
    const t=i*dt,q=t/duration
    cone+=(noise[i]-cone)*.19
    air+=(cone-air)*.049
    body+=Math.PI*2*dt*(fundamental*(.66+1.61*Math.exp(-t*59)))
    arc+=Math.PI*2*dt*(137+coil*Math.exp(-t*(pulse?24:lance?10:32)))
    const snap=(noise[i]-cone)*Math.exp(-t*163)*.145
    const low=Math.sin(body)*Math.exp(-q*7.8)*.295
    const rasp=(cone-air)*(pulse?.39:lance?.56:.87)*Math.exp(-q*5.3)
    const spark=Math.sin(arc+.44*Math.sin(arc*2.12))*Math.exp(-q*6.4)*(lance?.12:.079)
    const reflections=(i>first?out[i-first]*.175:0)+(i>second?out[i-second]*.09:0)
    out[i]=(snap+low+rasp+spark+reflections)*Math.min(1,t*1150,(1-q)*12)
  }
  return buffer
}

export class Motor{
  constructor(muted){this.muted=muted}
  unlock(){
    try{
      this.c??=new AudioContext({latencyHint:'interactive'})
      if(this.c.state!=='running')this.c.resume().catch(()=>{})
      return this.c
    }catch{return null}
  }
  start(){
    try{
      const c=this.unlock()
      if(!c)return
      if(!this.bus){
        const bus=this.bus=c.createGain()
        bus.connect(c.destination);bus.gain.value=0
        this.drive=c.createGain();this.drive.gain.value=.065;this.drive.connect(bus)
        const low=c.createBiquadFilter();low.frequency.value=390;low.connect(this.drive)
        this.osc=[58,117,233].map((base,i)=>{
          const o=c.createOscillator();o.frequency.value=base;o.type=i===2?'sine':'sawtooth';o.connect(low);o.start();return o
        })
        const noise=this.noise=c.createBuffer(1,c.sampleRate*2,c.sampleRate)
        const d=noise.getChannelData(0)
        for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1
        this.bursts={pulse:discharge(c,'pulse',d),lance:discharge(c,'lance',d),scatter:discharge(c,'scatter',d)}
        this.wind=c.createGain();this.wind.gain.value=.015;this.wind.connect(bus)
        const src=c.createBufferSource();src.buffer=noise;src.loop=true
        const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=2000;src.connect(f);f.connect(this.wind);src.start()
      }
      this.active=true;this.hold(false);this.level()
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
    if(!this.bus||this.muted)return
    const c=this.c,t=c.currentTime
    const burst=this.bursts?.[kind]
    if(burst){
      const src=c.createBufferSource(),gain=c.createGain()
      src.buffer=burst
      src.playbackRate.value=.966+Math.random()*.068
      gain.gain.value=volume
      src.connect(gain)
      if(pan&&c.createStereoPanner){
        const side=c.createStereoPanner()
        side.pan.value=Math.max(-1,Math.min(1,pan))
        gain.connect(side);side.connect(this.bus)
      }else gain.connect(this.bus)
      src.start(t)
      return
    }
    if(kind==='blast'||kind==='hiss'){
      const blast=kind==='blast',d=blast?.74:1.42
      const src=c.createBufferSource(),env=c.createGain(),filter=c.createBiquadFilter()
      src.buffer=this.noise
      filter.type=blast?'lowpass':'bandpass'
      filter.frequency.setValueAtTime(blast?2700:4100,t)
      filter.frequency.exponentialRampToValueAtTime(blast?96:1300,t+d)
      env.gain.setValueAtTime(.0001,t)
      env.gain.exponentialRampToValueAtTime(volume*(blast?.7:.16),t+(blast?.006:.09))
      env.gain.exponentialRampToValueAtTime(.0001,t+d)
      src.connect(filter);filter.connect(env)
      if(c.createStereoPanner){
        const side=c.createStereoPanner();side.pan.value=Math.max(-1,Math.min(1,pan))
        env.connect(side);side.connect(this.bus)
      }else env.connect(this.bus)
      src.start(t);src.stop(t+d)
      if(blast){
        const bass=c.createOscillator(),level=c.createGain()
        bass.frequency.setValueAtTime(138,t);bass.frequency.exponentialRampToValueAtTime(35,t+.35)
        level.gain.value=.32;bass.connect(level);level.connect(env);bass.start(t);bass.stop(t+d)
      }
      return
    }
    if(kind==='glass'||kind==='panel'||kind==='solid'){
      const glass=kind==='glass',plate=kind==='panel'
      const d=glass?.24:plate?.16:.09,env=c.createGain(),ring=c.createOscillator()
      const src=c.createBufferSource(),filter=c.createBiquadFilter()
      src.buffer=this.noise;filter.type='bandpass'
      filter.frequency.value=glass?6700:plate?1280:370;filter.Q.value=glass?2.1:.75
      ring.frequency.setValueAtTime(glass?3500:plate?710:156,t)
      ring.frequency.exponentialRampToValueAtTime(glass?2900:plate?310:67,t+d)
      env.gain.setValueAtTime(volume*(glass?.042:.09),t)
      env.gain.exponentialRampToValueAtTime(.0001,t+d)
      ring.connect(env);src.connect(filter);filter.connect(env)
      if(c.createStereoPanner){
        const side=c.createStereoPanner()
        side.pan.value=Math.max(-1,Math.min(1,pan));env.connect(side);side.connect(this.bus)
      }else env.connect(this.bus)
      src.start(t,Math.random());ring.start(t);ring.stop(t+d);src.stop(t+d)
      return
    }
    if(kind==='block'||kind==='burnout'){
      const spin=kind==='burnout',d=spin?.65:.27
      const osc=c.createOscillator(),src=c.createBufferSource(),crunch=c.createBiquadFilter()
      osc.type=spin?'sawtooth':'triangle'
      osc.frequency.setValueAtTime(spin?74:330,t);osc.frequency.exponentialRampToValueAtTime(spin?227:59,t+d)
      src.buffer=this.noise;crunch.type=spin?'bandpass':'lowpass'
      crunch.frequency.setValueAtTime(2200,t);crunch.frequency.exponentialRampToValueAtTime(spin?3800:160,t+d)
      const envelope=(source,g)=>{
        const vol=c.createGain()
        vol.gain.setValueAtTime(.0001,t);vol.gain.exponentialRampToValueAtTime(g*volume,t+.005);vol.gain.exponentialRampToValueAtTime(.0001,t+d)
        source.connect(vol);vol.connect(this.bus)
      }
      src.connect(crunch);envelope(crunch,spin?.20:.1);envelope(osc,.09)
      osc.start();src.start(t,Math.random());osc.stop(t+d);src.stop(t+d)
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
