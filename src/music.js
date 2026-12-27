// The two loops share the effects context but have independent mix levels.
// Audio is fetched on demand and decoded once. No media runs until a gesture.
export function soundtrack(motor,profile,notify){
  const buffers=new Map(),loading=new Set(),failedAt=new Map()
  let current=null,scene='lobby',speaking=false,visible=true
  const volume=()=>{
    const v=scene==='lobby'?profile.lobbyMusic:profile.battleMusic
    return motor.muted||!visible||document.hidden?0:Math.max(0,Math.min(100,v))/100*(speaking?.27:.86)
  }
  function silence(track,duration){
    const t=motor.c.currentTime
    track.gain.gain.setTargetAtTime(0,t,duration*.22)
    track.src.stop(t+duration)
    track.src.onended=()=>{track.src.disconnect();track.gain.disconnect()}
  }
  function mix(){
    const c=motor.c
    if(!c)return
    const target=volume()
    if(current?.name===scene){
      current.gain.gain.setTargetAtTime(target,c.currentTime,target?.065:.017)
      return
    }
    if(current){silence(current,target?.56:.065);current=null}
    if(!target)return
    const buf=buffers.get(scene)
    if(!buf){
      if(loading.has(scene)||performance.now()-(failedAt.get(scene)??-Infinity)<10000)return
      const name=scene
      loading.add(name)
      fetch('/'+name+'.mp3?v=1',{cache:'force-cache'})
        .then(r=>{if(!r.ok)throw Error('audio');return r.arrayBuffer()})
        .then(b=>c.decodeAudioData(b))
        .then(b=>{
          buffers.set(name,b)
          loading.delete(name)
          if(scene===name)mix()
        }).catch(()=>{
          loading.delete(name)
          failedAt.set(name,performance.now())
          if(scene===name)notify('Music unavailable. Riding and sound effects are still available.')
        })
      return
    }
    const gain=c.createGain(),src=c.createBufferSource()
    src.buffer=buf;src.loop=true
    gain.gain.value=0
    src.connect(gain);gain.connect(c.destination)
    src.start()
    gain.gain.setTargetAtTime(target,c.currentTime,.14)
    current={src,gain,name:scene}
  }
  function unlock(){
    if(document.hidden||motor.muted)return
    const c=motor.unlock()
    if(c&&(!current||current.name!==scene||!visible)){visible=true;mix()}
  }
  function controls(){
    for(const [key,preset] of [['lobbyMusic',38],['battleMusic',25]]){
      const input=document.getElementById(key),meter=document.getElementById(key+'Level')
      if(!Number.isFinite(profile[key]))profile[key]=preset
      input.value=profile[key]
      meter.value=input.value+'%'
      input.oninput=()=>{
        profile[key]=Number(input.value)
        meter.value=input.value+'%'
        if(!motor.c)unlock()
        mix()
      }
    }
    for(const type of ['pointerup','click','keydown'])document.addEventListener(type,unlock,true)
    document.addEventListener('visibilitychange',()=>{
      visible=!document.hidden
      if(visible&&motor.c&&!motor.muted)motor.unlock()
      mix()
    })
    window.addEventListener('pagehide',()=>{visible=false;mix()})
    window.addEventListener('pageshow',()=>{visible=true;mix()})
  }
  return {controls,mix,play(name){
    if(name!==scene){scene=name;speaking=false}
    mix()
  },voice(active){
    if(active!==speaking){speaking=active;mix()}
  }}
}
