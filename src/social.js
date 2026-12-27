// The arena only forwards invitations and SDP to an explicitly selected pilot.
// No label, contact key, message or media track goes into a game packet.
const style = `
#crew {
  padding:18px;width:min(94vw,440px);overflow:auto;overscroll-behavior:contain;max-height:91dvh;
  background:radial-gradient(ellipse at 95% -25%,#36235755,transparent 60%),#0f101ffb;
  scrollbar-color:#454563 transparent;scrollbar-width:thin
}
#crew :is(input,button) {font-size:15px;min-height:41px}
#crew input {font-size:16px;background:#0606169c;padding:9px;border-radius:6px;width:0;min-width:0;flex:1;border:1px solid #ffffff33;user-select:text;-webkit-user-select:text}
#crew input:focus {outline:2px solid var(--lime);outline-offset:0}
#crew .row {display:flex;gap:8px;align-items:center;margin-top:10px}
#crew .row:first-child {margin-top:0}
#crew .grow {flex:1;min-width:0;overflow-wrap:anywhere}
#crew h2 {font-size:23px;margin:0;overflow-wrap:anywhere}
#crew .row:first-child h2:before {content:'';display:inline-block;width:5px;height:.8em;margin-right:10px;transform:skewX(-15deg);background:var(--lime)}
#crew .eyebrow {font:700 11px var(--ui);letter-spacing:.11em;color:var(--lime);margin:13px 0 6px}
#crew p {margin:9px 0 0;font-size:14px;line-height:1.42;overflow-wrap:anywhere}
#crew .hint {font-size:13px;color:var(--muted)}
#crew button {padding:7px 12px;border-radius:7px;background:#23243d;color:#f0edff;border:1px solid #ffffff1c}
#crew button.ok {background:var(--lime);color:#070814;font-weight:700}
#crew button.end {color:#ffaea8;background:#371f30}
#crew button:hover {filter:brightness(1.18);border-color:#fff5}
#crew .log {height:min(27dvh,250px);overflow:auto;background:#080812a8;border:1px solid #ffffff17;border-radius:9px;user-select:text;-webkit-user-select:text;padding:10px;margin-top:14px;overscroll-behavior:contain;scrollbar-width:thin}
#crew .log p {overflow-wrap:anywhere;margin:0 0 7px;white-space:pre-wrap;width:fit-content;max-width:92%;padding:5px 9px;background:#22253a;border-radius:4px 10px 10px;color:#f3f5ff}
#crew .log p.mine {margin-left:auto;background:#29352a;border-radius:10px 4px 10px 10px}
#crew .log p.hint {margin:auto;background:none}
#crew .log span {color:#b8bbff;font:700 10px var(--ui);letter-spacing:.06em;margin-right:7px}
#crew .log .mine span {color:var(--lime)}
#crew .row+.row {margin-top:7px}
#crew .compact {padding:4px 9px;font-size:13px}
#crew .warning {color:#ffd298}
#crew .warning:empty {display:none}
#crew .riders {max-height:25dvh;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;margin-top:8px}
#crew .riders .row {margin:0;padding:5px 0;border-bottom:1px solid #ffffff18;min-height:32px;font:600 14px var(--ui)}
#crew .riders small {display:block;font:500 12px Space,sans-serif;color:var(--muted);margin-top:3px;letter-spacing:.04em}
#crew .voice {display:grid;grid-template-columns:1fr 1fr auto;gap:5px}
#crew .voice button {font-size:14px;padding:5px 6px}
#crew .side {display:flex;flex:1;justify-content:center;align-items:center}
#crew .side:first-child:not(.ok) {color:#23e3ff}
#crew .side:last-child:not(.ok) {color:#ff7594}
#crew .empty {padding:15px;border:1px dashed #fff3;border-radius:8px;color:#d8d9f0}
@media(min-width:600px) and (orientation:landscape) {
  #crew.wide {width:min(94vw,760px)}
  #crew .columns {display:grid;grid-template-columns:1fr 1.22fr;gap:18px;margin-top:12px}
  #crew .columns>div {min-width:0}
  #crew .columns>div+div {border-left:1px solid #ffffff20;padding-left:18px}
  #crew .columns>div>:first-child {margin-top:0}
  #crew .log {height:min(36dvh,295px)}
  #crew .riders {max-height:min(44dvh,320px)}
}
@media(max-height:500px) and (orientation:landscape) {
  #crew {padding:12px 15px;max-height:96dvh}
  #crew h2 {font-size:20px}
  #crew .row {gap:6px;margin-top:7px}
  #crew .columns {margin-top:8px;gap:12px}
  #crew .columns>div+div {padding-left:12px}
  #crew button {font-size:14px;padding:5px 8px}
  #crew :is(input,button) {min-height:37px}
  #crew p {line-height:1.3;margin-top:6px}
  #crew .hint {font-size:12px}
  #crew .log {height:clamp(85px,31dvh,155px)}
  #crew .riders {max-height:35dvh}
  #crew .voice button {font-size:13px}
}
`
const encode = buf => btoa(String.fromCharCode(...new Uint8Array(buf)))
const decode = s => Uint8Array.from(atob(s), c=>c.charCodeAt(0))
const keyMode={name:'ECDSA',namedCurve:'P-256'}
const signMode={name:'ECDSA',hash:'SHA-256'}
const random = () => encode(crypto.getRandomValues(new Uint8Array(18)))
const newChatKey = () => encode(crypto.getRandomValues(new Uint8Array(32)))
const validChatKey = key => typeof key==='string' && /^[a-zA-Z0-9+/]{43}=$/.test(key) && encode(decode(key))===key
const message = (...args) => new TextEncoder().encode(JSON.stringify(['lightbike-crew-v1',...args]))
const unavailable='Direct link failed. Some networks block peer connections. Try a different network.'
const fp = desc => desc.sdp.match(/^a=fingerprint:sha-256 ([A-Fa-f0-9:]+)/m)?.[1]?.toUpperCase()
const el = (tag,text,klass) => {
  const node=document.createElement(tag)
  if (text) node.textContent=text
  if (klass) node.className=klass
  return node
}
const btn = (text,fn,klass) => {
  const button=el('button',text,klass)
  button.type='button'
  button.onclick=fn
  return button
}
function microphoneButton(onClick) {
  const button=btn('',onClick,'micSwitch')
  button.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="9" y="2" width="6" height="12" rx="3"/>
    <path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"/>
    <path class="micSlash" d="m3 3 18 18" stroke-width="2.5"/>
    </svg><span class="micLevel" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>`
  button.dataset.level='0'
  // Native buttons respond to Space. Keep that key out of the boost handler.
  button.onkeydown=e=>{if(e.code==='Space')e.stopPropagation()}
  return button
}
function showLevel(button,level) {
  if(!button || +button.dataset.level===level)return
  button.dataset.level=level
  button.style.setProperty('--signal',level/10)
}

const row = (...items) => {
  const r=el('div','','row')
  r.append(...items)
  return r
}
const columns = root => {
  const wrap=el('div','','columns'), left=el('div'), right=el('div')
  root.classList.add('wide')
  wrap.append(left,right)
  root.append(wrap)
  return [left,right]
}
const input = (label,max) => {
  const node=el('input')
  node.placeholder=label
  node.maxLength=max
  node.autocomplete='off'
  node.setAttribute('aria-label',label)
  return node
}

const warTeam=n=>n===1?'Dawn':'Dusk'
async function riderMark(pub) {
  const digest=await crypto.subtle.digest('SHA-256',decode(pub))
  return [...new Uint8Array(digest,0,8)].map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase()
}
export function openClan(options) {
  const social=new Social(options)
  social.dialog.addEventListener('close',()=>social.destroy(),{once:true})
  social.openClan()
}
export class Social {
  constructor({profile,save,notify}) {
    this.profile=profile
    this.save=save
    this.notify=notify
    this.friends=profile.contacts ||= []
    this.ignored=new Set()
    this.available=!!(window.RTCPeerConnection && crypto.subtle)
    const c=profile.clan
    if(c && c.owner===c.me && !validChatKey(c.chatKey)) {
      c.chatKey=newChatKey()
      this.clanChanged()
    }
    this.people=[]
    this.dialog=el('dialog')
    this.dialog.id='crew'
    this.dialog.setAttribute('aria-label','Friends and chat')
    this.dialog.addEventListener('keydown',e=>e.stopPropagation())
    this.dialog.onclose=()=>this.badge()
    this.sheet=el('style',style)
    this.chip=btn('',()=>this.open())
    this.chip.id='crewBadge'
    this.chip.hidden=true
    this.hideMic=()=>{ if (document.hidden && this.s) this.mute(this.s) }
    this.newNetwork=()=>{if(this.s?.phase==='connected')this.recover(this.s,300)}
    window.addEventListener('online',this.newNetwork)
    let route=navigator.connection?.type
    this.routeChanged=()=>{
      const next=navigator.connection?.type
      if(next&&route!==next){route=next;this.newNetwork()}
    }
    navigator.connection?.addEventListener?.('change',this.routeChanged)
    document.addEventListener('visibilitychange',this.hideMic)
    document.head.append(this.sheet)
    document.body.append(this.dialog,this.chip)
  }
  attach(game) {
    this.game=game
    this.hudMic=microphoneButton(()=>this.mic(this.s))
    this.hudMic.id='hudMic'
    this.hudMic.hidden=true
    this.voiceBar=el('div')
    this.voiceBar.id='hudVoice'
    this.voiceBar.append(this.chip,this.hudMic)
    document.getElementById('hud')?.append(this.voiceBar)
    game.onsignal=(id,payload)=>this.receive(id,payload)
  }
  update(frame) {
    if(this.profile.muted && this.isAudible())this.silence()
    const me=frame.online && frame.me
    const peers=me?frame.players.filter(p=>!p.bot&&p.id!==me.id).sort((a,b)=>a.id-b.id):[]
    const changed=this.me?.id!==me?.id || this.people.length!==peers.length || peers.some((p,i)=>p.id!==this.people[i]?.id)
    const ended=this.s && (!me || this.me?.id!==me.id || !peers.some(p=>p.id===this.s.peer.id))
    const same=this.me?.id===me?.id
    this.me=me
    this.people=peers
    const s=this.s
    if(ended&&me&&same&&frame.players.some(p=>p.id===s.peer.id&&p.bot))return this.suspend()
    if(!ended&&s?.waitingPeer){
      clearTimeout(s.waitTimer);s.waitingPeer=false
      if(s.resumeMuted){
        s.resumeMuted=false
        this.feedback('Microphone paused during reconnect. Tap the mic to talk.')
      }
      if(!this.healthy(s)||s.recovering||s.initiator&&s.refreshAt&&s.refreshAt+630000<=Date.now())this.recover(s,100)
      else this.recovered(s)
      this.badge()
    }
    if (ended) this.finish('The other rider left the arena.',false)
    else if (changed && !this.s && this.dialog.open && !this.history) this.listRiders()
  }
  open() {
    this.unread=0
    this.clanPage=false
    this.dialog.setAttribute('aria-label','Friends and chat')
    this.render()
    if(!this.dialog.open) this.dialog.showModal()
    this.badge()
  }
  close(){this.dialog.close()}
  destroy() {
    if (this.game) this.game.onsignal=null
    this.finish('',true)
    window.removeEventListener('online',this.newNetwork)
    navigator.connection?.removeEventListener?.('change',this.routeChanged)
    document.removeEventListener('visibilitychange',this.hideMic)
    this.voiceBar?.remove()
    this.dialog.remove()
    this.chip.remove()
    this.sheet.remove()
    this.game=null
  }
  badge() {
    const s=this.s
    const words=[]
    if(s?.phase==='invite') words.push(s.peer.alias+' • Invite')
    if(this.hudMic)this.hudMic.hidden=this.dialog.open || s?.phase!=='connected'
    if(this.callState)this.callState.textContent=s?.waitingPeer?'Waiting for rider…':s?.recovering?'Restoring connection…':s?.route==='relay'?'Encrypted  /  Cloudflare relay':s?.route==='direct'?'Encrypted  /  Direct':'Encrypted  /  WebRTC'
    if(s?.waitingPeer||s?.recovering)words.push('RECONNECTING')
    else if(s?.sound)words.push('VOICE ON')
    if(this.unread) words.push(this.unread+' new')
    this.chip.textContent=words.join('  ·  ')
    this.chip.hidden=this.dialog.open || !words.length
  }
  send(s,type,extra) {
    return this.game?.signal(s.peer.id,{type,token:s.token,...extra})
  }
  finish(reason='',signal=true) {
    const s=this.s
    this.s=null
    if(s) {
      if(s.phase==='connected') this.cooldown=0
      if(signal) this.send(s,'end')
      clearTimeout(s.tid);clearTimeout(s.waitTimer);clearTimeout(s.retry);clearTimeout(s.refresh)
      this.mute(s)
      if(s.audio) {s.audio.pause();s.audio.srcObject=null;s.audio.remove()}
      s.dc?.close()
      s.pc?.close()
    }
    this.unread=0
    this.note=reason
    if(reason && !this.dialog.open) this.notify(reason)
    this.render()
  }
  ignore(s) {
    this.ignored.add(s.peer.id)
    this.finish('Invites from '+s.peer.alias+' muted for this heat.')
  }
  phase(s,phase,limit=22000) {
    this.history=null
    this.s=s
    s.phase=phase
    clearTimeout(s.tid)
    if(limit) s.tid=setTimeout(()=>this.s===s&&this.finish(phase==='connecting'?unavailable:'Invite expired.'),limit)
    this.render()
  }
  invite(peer) {
    if(this.s) return
    const s={token:random(),peer}
    this.phase(s,'waiting',35000)
    if(!this.send(s,'ask')) this.finish('Could not send the invite.',false)
  }
  receive(from,p) {
    if(!this.available || !p || typeof p.token!=='string'|| !/^[a-zA-Z0-9+/]{24}$/.test(p.token)) return
    if(p.type==='ask') {
      const peer=this.people.find(r=>r.id===from)
      if(!peer || this.profile.noInvites || this.ignored.has(from)) return
      if(this.s?.phase==='waiting' && this.s.peer.id===from) {
        // Crossed invitations keep the lower pilot's token. The other rider
        // still has to accept explicitly before we share ICE candidates.
        if(this.me.id<from)return
        clearTimeout(this.s.tid)
      } else if(this.s || Date.now()<this.cooldown) {
        if(!this.busyUntil || Date.now()>=this.busyUntil) {
          this.busyUntil=Date.now()+500
          this.send({peer,token:p.token},'busy')
        }
        return
      }
      this.cooldown=Date.now()+5000
      this.phase({token:p.token,peer},'invite',30000)
      return
    }
    const s=this.s
    if(!s || s.token!==p.token || from!==s.peer.id) return
    if(p.type==='busy' && s.phase==='waiting')return this.finish('That rider is busy. Try again shortly.',false)
    if(p.type==='end') return this.finish(s.phase==='connecting'?unavailable:s.phase==='waiting'?'Invite declined.':'The other rider closed the link.',false)
    if(p.type==='ok' && s.phase==='waiting') return this.connect(s,true)
    if(!s.pc||!['connecting','connected'].includes(s.phase))return
    if(p.type==='retry'&&s.initiator&&s.phase==='connected'){
      this.recover(s,100)
      return
    }
    if(p.type!=='sdp'||typeof p.sdp!=='string'||p.sdp.length>16384)return
    const round=p.round??1
    if(!Number.isSafeInteger(round)||round<=0||round<=(s.received||0)||
        (s.initiator?round!==s.round:round>(s.received||0)+4))return
    // Keep the authenticated data channel and the same DTLS identity on a
    // network change. Only the original caller creates restart offers.
    if(s.remoteFingerprint&&fp(p)!==s.remoteFingerprint)return
    s.received=round
    s.descriptions=(s.descriptions||Promise.resolve()).then(async()=>{
      await s.ready
      if(this.s!==s)return
      await this.remote(s,p.sdp,round)
    }).catch(()=>{if(this.s===s)this.finish(unavailable)})
  }
  async configure(s){
    // Refresh credentials only when a call needs a new lease. Both peers
    // keep their current media flowing until the ICE restart completes.
    if(s.refreshAt>Date.now())return
    const servers=await this.game?.ice?.(s.peer.id,s.token)
    if(s!==this.s||!servers?.length)return
    const cfg=s.pc.getConfiguration()
    try{
      s.pc.setConfiguration({...cfg,iceServers:[...s.discovery,...servers]})
      s.refreshAt=Date.now()+120000
      clearTimeout(s.refresh)
      if(s.initiator)s.refresh=setTimeout(()=>this.recover(s,0),750000)
    }catch{} // Discovery can still establish a direct connection.
  }
  async connect(s,initiator) {
    if(this.s!==s) return
    this.phase(s,'connecting')
    try {
      s.initiator=initiator
      s.discovery=[{urls:'stun:stun.cloudflare.com:3478'}]
      const pc=s.pc=new RTCPeerConnection({iceServers:s.discovery,bundlePolicy:'max-bundle'})
      s.audio=el('audio')
      s.audio.muted=true
      s.audio.setAttribute('playsinline','')
      s.audio.hidden=true
      document.body.append(s.audio)
      pc.ontrack=e=>{
        if(this.s===s && e.track.kind==='audio') s.audio.srcObject=new MediaStream([e.track])
      }
      pc.oniceconnectionstatechange=pc.onconnectionstatechange=()=>{
        if(this.s!==s)return
        const states=[pc.connectionState,pc.iceConnectionState]
        if(states.includes('closed'))return this.finish(unavailable)
        if(states.includes('failed')||states.includes('disconnected')){
          if(s.phase==='connected')this.recover(s,states.includes('failed')?100:1800)
        }else if(states.includes('connected')||states.includes('completed')){
          if(!s.waitingPeer)this.recovered(s)
        }
      }
      if(initiator) {
        s.sender=pc.addTransceiver('audio',{direction:'sendrecv'}).sender
        this.wire(s,pc.createDataChannel('crew'))
      } else {
        pc.ondatachannel=e=>{if(this.s===s&&!s.dc&&e.channel.label==='crew') this.wire(s,e.channel);else e.channel.close()}
        if(!this.send(s,'ok')) throw Error()
      }
      s.ready=this.configure(s)
      await s.ready
      if(initiator&&this.s===s)await this.offer(s)
    } catch {if(this.s===s) this.finish(unavailable)}
  }
  async offer(s){
    const pc=s.pc
    if(pc.signalingState==='have-local-offer')await pc.setLocalDescription({type:'rollback'})
    s.round=(s.round||0)+1
    await this.describe(s,await pc.createOffer({iceRestart:s.round>1}),s.round)
  }
  async remote(s,sdp,round) {
    const pc=s.pc
    await pc.setRemoteDescription({sdp,type:s.initiator?'answer':'offer'})
    s.remoteFingerprint=fp(pc.remoteDescription)
    if(!s.initiator && s===this.s) {
      const tr=pc.getTransceivers().find(t=>t.receiver.track.kind==='audio')
      tr.direction='sendrecv'
      s.sender=tr.sender
      if(round>1)await this.configure(s)
      await this.describe(s,await pc.createAnswer(),round)
    }
    if(this.s===s&&round>1&&this.healthy(s))this.recovered(s)
  }
  async describe(s,desc,round) {
    const pc=s.pc
    await pc.setLocalDescription(desc)
    // Let TURN over TLS finish even if local candidates arrive immediately.
    // Keep signaling batched, including on browsers with many interfaces.
    if(pc.iceGatheringState!=='complete'||!/^a=candidate:/m.test(pc.localDescription.sdp)) await new Promise(resolve=>{
      const done=()=>{
        clearTimeout(timeout)
        pc.removeEventListener('icegatheringstatechange',check)
        resolve()
      }
      const check=()=>{if(pc.iceGatheringState==='complete')done()}
      const timeout=setTimeout(done,4000)
      pc.addEventListener('icegatheringstatechange',check)
    })
    if(this.s!==s) return
    const sdp=pc.localDescription.sdp
    if(!/^a=candidate:/m.test(sdp)||!this.send(s,'sdp',{sdp,round})) throw Error()
  }
  healthy(s){
    return ['connected','completed'].includes(s.pc.iceConnectionState)&&!['failed','disconnected'].includes(s.pc.connectionState)
  }
  suspend(){
    const s=this.s
    if(!s||s.waitingPeer)return
    if(s.phase!=='connected')return this.finish('Connection interrupted.',false)
    s.waitingPeer=true
    if(s.track||s.request)s.resumeMuted=true
    this.mute(s)
    clearTimeout(s.retry);s.retry=null
    s.waitTimer=setTimeout(()=>{if(this.s===s)this.finish('Rider disconnected.',false)},20000)
    this.badge()
  }
  async checkRoute(s){
    try{
      const stats=await s.pc.getStats()
      if(this.s!==s)return
      let selected
      stats.forEach(row=>{
        if(row.type==='transport'&&row.selectedCandidatePairId)selected=stats.get(row.selectedCandidatePairId)
        if(!selected&&row.type==='candidate-pair'&&row.nominated&&row.state==='succeeded')selected=row
      })
      if(!selected)return
      const local=stats.get(selected.localCandidateId),remote=stats.get(selected.remoteCandidateId)
      if(local&&remote){
        s.route=local.candidateType==='relay'||remote.candidateType==='relay'?'relay':'direct'
        this.badge()
      }
    }catch{} // Candidate details are optional in privacy-restricted browsers.
  }
  recovered(s){
    clearTimeout(s.retry);s.retry=null;s.tries=0
    if(s.phase==='connected')this.checkRoute(s)
    if(s.recovering){
      s.recovering=false
      this.badge()
      if(s.sound&&!this.profile.muted&&s.audio.paused)s.audio.play().catch(()=>{
        if(this.s===s){s.audio.muted=true;s.sound=false;this.voice(s);this.feedback('Tap Listen to resume voice.')}
      })
    }
  }
  recover(s,delay){
    if(this.s!==s||s.waitingPeer||s.retry||s.phase!=='connected')return
    s.recovering=true
    this.badge()
    s.retry=setTimeout(async()=>{
      if(this.s!==s||s.waitingPeer)return
      if((s.tries||0)>=3)return this.finish('Voice link lost. Invite the rider again.')
      s.tries=(s.tries||0)+1
      try{
        if(s.initiator){
          await this.configure(s)
          if(this.s===s&&!s.waitingPeer)await this.offer(s)
        }else this.send(s,'retry')
      }catch{} // A socket handoff can interrupt the offer. Retry below.
      if(this.s!==s||s.waitingPeer||!s.recovering)return
      s.retry=null
      this.recover(s,6500)
    },delay)
  }
  async keys() {
    if(!this.profile.crewKey) {
      const pair=await crypto.subtle.generateKey(keyMode,true,['sign','verify'])
      this.profile.crewKey={pub:encode(await crypto.subtle.exportKey('raw',pair.publicKey)),secret:encode(await crypto.subtle.exportKey('pkcs8',pair.privateKey))}
      this.save()
    }
    return this.profile.crewKey
  }
  wire(s,dc) {
    s.dc=dc
    dc.onclose=dc.onerror=()=>{if(this.s===s) this.finish('Peer disconnected.',false)}
    let chain=new Promise((resolve,reject)=>{
      dc.onopen=()=>this.keys().then(k=>{
        if(s===this.s) {
          s.key=k
          s.nonce=random()
          dc.send(JSON.stringify({pub:k.pub,nonce:s.nonce}))
        }
        resolve()
      }).catch(reject)
    })
    const fail=()=>{if(this.s===s) this.finish('Could not verify this rider.')}
    chain.catch(fail)
    let budget=12, at=Date.now()
    dc.onmessage=e=>{
      const t=Date.now()
      budget=Math.min(12,budget+(t-at)/250)-1
      at=t
      if(typeof e.data!=='string'||e.data.length>1000||budget<0) return fail()
      chain=chain.then(()=>this.read(s,JSON.parse(e.data))).catch(fail)
    }
  }
  // Pin a browser key, never a temporary pilot number. Bind the signature to
  // fresh challenges and both DTLS endpoints before matching local history.
  async read(s,m) {
    if(this.s!==s) return
    if(s.phase==='connected') {
      if(!m||typeof m!=='object') return
      if(typeof m.chat==='string'&&m.chat.length<=280&&m.chat.trim()) this.record(s,false,m.chat)
      else if(m.action)this.crewMessage(s,m)
      return
    }
    const local=fp(s.pc.localDescription), remote=fp(s.pc.remoteDescription)
    if(!local || !remote) throw Error()
    if(!s.other) {
      if(typeof m.pub!=='string'||m.pub.length!==88||typeof m.nonce!=='string'||m.nonce.length!==24) throw Error()
      s.other=await crypto.subtle.importKey('raw',decode(m.pub),keyMode,false,['verify'])
      s.theirNonce=m.nonce
      s.pub=m.pub
      const secret=await crypto.subtle.importKey('pkcs8',decode(s.key.secret),keyMode,false,['sign'])
      const sig=await crypto.subtle.sign(signMode,secret,message(s.nonce,s.theirNonce,s.key.pub,s.pub,local,remote))
      if(this.s===s) s.dc.send(JSON.stringify({proof:encode(sig)}))
      return
    }
    if(!await crypto.subtle.verify(signMode,s.other,decode(m.proof),message(s.theirNonce,s.nonce,s.pub,s.key.pub,remote,local))) throw Error()
    if(s!==this.s) return
    ;[s.self,s.mark]=await Promise.all([riderMark(s.key.pub),riderMark(s.pub)])
    if(s!==this.s) return
    s.friend=this.friends.find(f=>f.key===s.pub)
    s.log=s.friend?.log||[]
    this.phase(s,'connected',0)
    this.checkRoute(s)
    this.confirmFriend(s)
    if(!this.dialog.open) this.notify('Connected to '+(s.friend?.label||s.peer.alias))
  }
  async mic(s) {
    if(!s || s!==this.s || s.phase!=='connected')return
    if(s.track || s.request)return this.mute(s)
    if(this.profile.muted)return this.feedback('Turn sound on before enabling your microphone.')
    if(s.busy || document.hidden || s.waitingPeer)return
    s.busy=true
    const request=s.request={}
    this.voice(s)
    // Unlock Web Audio during the tap, before the permission prompt can
    // consume the user gesture on mobile. Capture still requires consent.
    try {
      const context=new (window.AudioContext||window.webkitAudioContext)()
      s.meter={context}
      if(context.state==='suspended')context.resume().catch(()=>{})
    } catch {} // Voice can work without a level meter.
    try {
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false})
      const track=stream.getAudioTracks()[0]
      if(this.s!==s || document.hidden || this.profile.muted || request!==s.request) {
        track.stop()
        if(request===s.request)this.stopMeter(s)
        return
      }
      s.request=null
      s.track=track
      track.onended=()=>this.mute(s)
      this.startMeter(s,stream)
      this.voice(s)
      await s.sender.replaceTrack(track)
    } catch {
      const report=this.s===s && (request===s.request || s.track)
      this.mute(s)
      if(report)this.feedback('Microphone unavailable. Check browser permissions.')
    } finally {
      if(s.request===request)s.request=null
      s.busy=false
      this.voice(s)
    }
  }
  // This branch only measures local input. It never connects to speakers, and
  // only the existing WebRTC sender transmits audio to the accepted peer.
  startMeter(s,stream) {
    const meter=s.meter
    try {
      const context=meter.context
      const source=meter.source=context.createMediaStreamSource(stream)
      const analyser=meter.analyser=context.createAnalyser()
      analyser.fftSize=2048
      const samples=new Float32Array(analyser.fftSize)
      source.connect(analyser)
      if(context.state==='suspended')context.resume().catch(()=>{})
      meter.timer=setInterval(()=>{
        if(this.s!==s||s.meter!==meter)return
        let level=0
        if(context.state==='running' && !s.track.muted && s.track.enabled){
          analyser.getFloatTimeDomainData(samples)
          let power=0
          for(let i=0;i<samples.length;i++)power+=samples[i]*samples[i]
          // -50 dBFS noise floor, full scale at -10 dBFS.
          level=Math.max(0,Math.min(10,Math.ceil((10*Math.log10(power/samples.length)+50)/4)))
        }
        if(s.level===level)return
        s.level=level
        showLevel(this.micButton,level)
        showLevel(this.hudMic,level)
      },50)
    } catch {
      this.stopMeter(s)
      this.feedback('Microphone active. Input meter unavailable on this device.')
    }
  }
  stopMeter(s) {
    const meter=s.meter
    s.level=0
    if(!meter)return
    s.meter=null
    clearInterval(meter.timer)
    meter.source?.disconnect()
    meter.analyser?.disconnect()
    meter.context?.close().catch(()=>{})
  }
  mute(s) {
    s.request=null
    if(s.track) {
      s.track.onended=null
      s.track.stop()
      s.track=null
      s.sender?.replaceTrack(null).catch(()=>{})
    }
    this.stopMeter(s)
    this.voice(s)
  }
  isAudible() {
    return !!(this.s?.track || this.s?.sound || this.s?.request)
  }
  silence() {
    const s=this.s
    if(!s)return
    if(s.audio)s.audio.muted=true
    s.sound=false
    this.mute(s)
  }
  voice(s) {
    if(this.s!==s)return
    const live=!!s.track, requesting=!!s.request
    const action=live?'Mute microphone':requesting?'Cancel microphone request':'Unmute microphone'
    for(const button of [this.micButton,this.hudMic]) {
      if(!button)continue
      button.title=action
      button.setAttribute('aria-pressed',live)
      button.setAttribute('aria-busy',requesting)
      showLevel(button,s.level||0)
    }
    this.hudMic?.setAttribute('aria-label',action)
    if(this.micButton) {
      this.micCaption.textContent=live?'Mic on':requesting?'Wait…':'Mic off'
      this.micButton.setAttribute('aria-description',action)
      this.hearButton.textContent=s.sound?'Voice on':'Listen'
      this.hearButton.className=s.sound?'ok':''
      this.hearButton.setAttribute('aria-pressed',!!s.sound)
    }
    this.badge()
  }
  feedback(msg) {
    if(this.dialog.open && this.msg) this.msg.textContent=msg
    else this.notify(msg)
  }
  record(s,mine,text) {
    s.log.push({mine,text})
    if(s.log.length>30) s.log.shift()
    if(s.friend) this.save()
    if(this.dialog.open && !this.clanPage) this.logs(s.log)
    else if(!mine && !s.friend?.quiet) {this.unread=(this.unread||0)+1;this.badge()}
  }
  logs(messages) {
    this.log.replaceChildren()
    for(const m of messages) {
      const p=el('p','',m.mine?'mine':'')
      p.append(el('span',m.mine?'YOU':'THEM'),document.createTextNode(m.text))
      this.log.append(p)
    }
    if(!messages.length) this.log.append(el('p','No messages yet.','hint'))
    this.log.scrollTop=this.log.scrollHeight
  }
  // Clan records never enter game signaling. The authenticated direct channel
  // identifies the founder. Only that peer can replace another device's roster.
  clanChanged() {
    this.save()
    window.dispatchEvent(new Event('clanchange'))
  }
  syncRoster(s,c) {
    if(!s?.mutual || c.owner!==c.me || !c.roster.includes(s.mark))return
    this.direct(s,'roster',{id:c.id,roster:c.roster,chatKey:c.chatKey})
  }
  removeMember(c,mark) {
    if(this.profile.clan!==c || c.me!==c.owner || mark===c.me || !c.roster.includes(mark))return
    c.roster=c.roster.filter(k=>k!==mark)
    c.chatKey=newChatKey()
    this.clanChanged()
    if(this.s?.mutual) {
      if(this.s.mark===mark) this.direct(this.s,'gone',{id:c.id})
      else this.syncRoster(this.s,c)
    }
  }
  async openClan() {
    this.clanPage=true
    this.dialog.setAttribute('aria-label','Bike clans')
    this.render()
    if(!this.dialog.open) this.dialog.showModal()
    this.badge()
  }
  clanPanel(root) {
    const p=this.profile, c=p.clan
    root.replaceChildren(row(el('h2','Bike clans','grow'),btn('Close',()=>this.close(),'compact')))
    this.msg=el('p','','warning')
    root.append(this.msg)
    const [left,right]=columns(root)
    if(!c) {
      const unlocked=Number(p.level)>=3
      left.append(el('div','LEVEL '+(p.level||1)+'  /  '+(unlocked?'FOUNDER ACCESS':'FOUNDER AT LEVEL 3'),'eyebrow'))
      if(unlocked && this.available) {
        const name=input('Clan name',22)
        const create=btn('Create',async()=>{
          const label=name.value.trim().replace(/\s+/g,' ')
          if(label.length<2) return this.feedback('Enter at least two characters.')
          create.disabled=true
          try {
            const mark=await riderMark((await this.keys()).pub)
            if(!this.dialog.open||p.clan) return
            p.clan={id:random(),name:label,me:mark,owner:mark,roster:[mark],chatKey:newChatKey()}
            this.clanChanged()
            this.render()
          } catch {this.feedback('Unable to create a clan on this device.')}
          finally {create.disabled=false}
        },'ok')
        left.append(row(name,create))
      } else left.append(el('p',this.available?'Reach level 3 to create your own clan. You can join a friend’s clan at any level.':'Clans need a secure browser with direct connections.'))
      left.append(el('p','Meet a founder in a live heat. Connect in Friends & chat and both tap Add friend. They can then invite you.'))
    } else {
      const leader=c.me===c.owner
      left.append(el('div',leader?'FOUNDER':'MEMBER','eyebrow'),el('h2',c.name),
        el('p',leader?'Invite riders in a live heat. Connect in Friends & chat and both tap Add friend.':'Reconnect to your founder in Friends & chat to refresh your roster.'))
      right.append(el('div','ROSTER  /  '+c.roster.length+' OF 24','eyebrow'))
      const roster=el('div','','riders')
      for(const mark of c.roster) {
        const label=mark===c.me?'You':this.friends.find(f=>f.mark===mark)?.label||'Rider'
        const item=row(el('span',label+'  ·  '+mark.slice(0,6),'grow'),el('span',mark===c.owner?'Founder':'Member','hint'))
        if(leader&&mark!==c.me) {
          const remove=btn('Remove',()=>{
            if(!remove.dataset.confirm){remove.dataset.confirm='1';remove.textContent='Confirm?';return}
            this.removeMember(c,mark)
            this.render()
            this.feedback('Rider removed. Reconnect with each remaining rider to update their chat key.')
          },'end compact')
          item.append(remove)
        }
        roster.append(item)
      }
      right.append(roster,el('p',leader?'Removing a rider changes the chat key. Connect directly to each remaining member to update it.':'The roster and private chat key sync on direct connections with the founder.','hint'))
      const leave=btn(leader?'Disband clan':'Leave clan',()=>{
        if(!leave.dataset.confirm){leave.dataset.confirm='1';leave.textContent='Confirm '+(leader?'disband':'leave');return}
        if(this.s?.mutual && c.roster.includes(this.s.mark)) {
          if(leader)this.direct(this.s,'gone',{id:c.id})
          else if(this.s.mark===c.owner)this.direct(this.s,'left',{id:c.id})
        }
        delete p.clan
        this.clanChanged()
        this.render()
      },'end')
      left.append(row(leave))
    }
    const war=c?left:right
    war.append(el('div','CLAN WAR  /  PUBLIC TEAMS','eyebrow'),
      el('p','Choose a side with friends, then each select Clan War and that side in the lobby. Send a team invite from direct chat.','hint'))
    const sides=[1,2].map(side=>btn(warTeam(side),()=>{
      p.warSide=side
      this.save()
      sides.forEach((b,i)=>b.classList.toggle('ok',i+1===side))
    },p.warSide===side?'side ok':'side'))
    war.append(row(...sides))
  }
  direct(s,action,fields={}) {
    if(this.s!==s || !s.friend || s.dc.readyState!=='open' || s.dc.bufferedAmount>65536) return false
    try {s.dc.send(JSON.stringify({action,...fields}));return true} catch {return false}
  }
  confirmFriend(s) {
    if(!s.friend) return
    if(s.friend.mark!==s.mark) {s.friend.mark=s.mark;this.save()}
    if(!s.sentSaved) s.sentSaved=this.direct(s,'saved')
    if(s.mutual || !s.peerSaved || !s.sentSaved) return
    s.mutual=true
    const c=this.profile.clan
    if(c?.owner===s.mark) this.direct(s,'member',{id:c.id})
    else if(c && c.owner===c.me && c.roster.includes(s.mark)) this.direct(s,'check',{id:c.id})
    this.connectionTools(s)
  }
  crewMessage(s,m) {
    if(m.action==='saved') {s.peerSaved=true;this.confirmFriend(s);return}
    if(!s.mutual || !s.friend) return
    const p=this.profile,c=p.clan,id=m.id
    if(m.action==='war' && [1,2].includes(m.side)) {
      s.plan=m.side
      this.record(s,false,'Clan War invite · '+warTeam(m.side))
      this.connectionTools(s)
      return
    }
    if(typeof id!=='string'||!/^[A-Za-z0-9+/]{24}$/.test(id)) return
    const founder=c && c.id===id && c.me===c.owner
    const member=c && c.id===id && c.owner===s.mark
    switch(m.action) {
      case 'offer':
        if(typeof m.name!=='string'||m.name.length<2||m.name.length>22) return
        if(c) {this.direct(s,'decline',{id});return}
        s.offer={id,name:m.name}
        this.record(s,false,'Bike clan invite · '+m.name)
        break
      case 'decline':
        if(s.invited!==id)return
        s.invited=null
        this.feedback('Invite declined or rider already has a clan.')
        break
      case 'accept':
        if(!founder||s.invited!==id||c.roster.length>=24) {this.direct(s,'gone',{id});return}
        s.invited=null
        if(!c.roster.includes(s.mark)) {c.roster.push(s.mark);this.clanChanged()}
        this.syncRoster(s,c)
        this.record(s,false,'Joined '+c.name)
        break
      case 'check':
        this.direct(s,member?'member':'left',{id})
        break
      case 'member':
        if(founder&&c.roster.includes(s.mark)) this.syncRoster(s,c)
        else this.direct(s,'gone',{id})
        return
      case 'left':
        if(!founder||!c.roster.includes(s.mark))return
        this.removeMember(c,s.mark)
        this.feedback('A rider left '+c.name+'. Reconnect with remaining members to update chat keys.')
        break
      case 'gone':
        if(!member&&s.joining?.id!==id)return
        if(member) {delete p.clan;this.clanChanged()}
        s.joining=null
        this.feedback('This membership is no longer active.')
        break
      case 'roster': {
        if(!member&&(c||s.joining?.id!==id))return
        const a=m.roster
        if(!Array.isArray(a)||a.length>24||!a.includes(s.self)||a[0]!==s.mark||new Set(a).size!==a.length||
          a.some(k=>typeof k!=='string'||!/^[A-F0-9]{16}$/.test(k))) return
        if(!validChatKey(m.chatKey)) return this.feedback('Ask the founder to update their game and reconnect.')
        p.clan={...(member?c:{}),id,name:member?c.name:s.joining.name,me:s.self,owner:s.mark,roster:a,chatKey:m.chatKey}
        s.joining=null
        this.clanChanged()
        if(!member) this.record(s,true,'Joined '+p.clan.name)
        break
      }
      default:return
    }
    this.connectionTools(s)
  }
  connectionTools(s) {
    const node=this.crewActions
    if(this.s!==s) return
    if(this.clanPage) {this.clanPanel(this.dialog);return}
    if(!node) return
    node.replaceChildren()
    if(!s.mutual) {
      node.append(el('p','Both riders must add each other to unlock clan invites.','hint'))
      return
    }
    const c=this.profile.clan
    if(s.offer) {
      const offer=s.offer
      node.append(el('p','Join '+offer.name+'? Your rider tag will appear on members’ devices.','hint'),row(
        btn('Join clan',()=>{
          if(!this.direct(s,'accept',{id:offer.id})) return this.feedback('Could not reach the founder.')
          s.joining=offer;s.offer=null;this.connectionTools(s)
        },'ok'),
        btn('Decline',()=>{this.direct(s,'decline',{id:offer.id});s.offer=null;this.connectionTools(s)})))
    } else if(s.joining) node.append(el('p','Waiting for the founder’s roster…','hint'))
    else if(c) {
      const invite=btn('Invite to clan',()=>{
        if(!this.direct(s,'offer',{id:c.id,name:c.name})) return this.feedback('Invite failed.')
        s.invited=c.id
        this.record(s,true,'Clan invite · '+c.name)
        this.connectionTools(s)
      },'compact')
      const status=c.roster.includes(s.mark)?'Member':c.owner!==c.me?'Founder invites':s.invited?'Invited':c.roster.length>=24?'Full':''
      node.append(row(el('span',c.name,'grow'),status?el('span',status,'hint'):invite))
    }
    if(s.plan) {
      node.append(row(el('span','War · '+warTeam(s.plan),'grow'),
        btn('Accept',()=>{
          this.profile.warSide=s.plan;this.save()
          const text='Meet in Clan War · '+warTeam(s.plan)
          if(this.direct(s,'chat',{chat:text}))this.record(s,true,text)
          s.plan=0;this.connectionTools(s)
          this.feedback('Side saved. Choose Clan War in the lobby.')
        },'ok'),btn('Decline',()=>{s.plan=0;this.connectionTools(s)})))
    } else {
      node.append(row(el('span','War invite','grow'),...[1,2].map(side=>btn(warTeam(side),()=>{
        if(!this.direct(s,'war',{side})) return this.feedback('War invite failed.')
        this.profile.warSide=side
        this.record(s,true,'Clan War invite · '+warTeam(side))
        this.feedback('Both select Clan War and '+warTeam(side)+' in the lobby.')
      },'compact'))))
    }
  }
  quietButton(f) {
    const toggle=btn('',()=>{
      f.quiet=!f.quiet
      this.save()
      if(f.quiet)this.silence()
      label()
    },'compact')
    const label=()=>{
      toggle.textContent=f.quiet?'Unmute alerts':'Mute alerts'
      toggle.setAttribute('aria-pressed',!!f.quiet)
    }
    label()
    return toggle
  }
  listRiders() {
    if(!this.list || !this.status || this.clanPage) return
    this.status.textContent=!this.available?'Direct chat needs WebRTC and a secure connection.':!this.me?'Join a live heat to connect with other people.':'Your arena ID is '+this.me.alias+'. '+(this.people.length?'Invite one rider at a time.':'Waiting for another human rider.')
    this.list.replaceChildren()
    if(!this.available) return
    const term=this.filter?.value.trim().toLowerCase()||''
    const matches=this.people.filter(p=>p.alias.toLowerCase().includes(term))
    for(const p of matches.slice(0,40)){
      const unmute=btn('Unmute',()=>{this.ignored.delete(p.id);this.listRiders()})
      this.list.append(row(el('span',p.alias,'grow'),this.ignored.has(p.id)?unmute:btn('Invite',()=>this.invite(p),'ok')))
    }
    if(matches.length>40)this.list.append(el('p','Showing 40 of '+matches.length+'. Enter a pilot number to narrow the list.','hint'))
    if(!matches.length&&term)this.list.append(el('p','No pilots match that number.','hint'))
  }
  render() {
    this.badge()
    const root=this.dialog
    root.classList.remove('wide')
    root.scrollTop=0
    if(this.clanPage) return this.clanPanel(root)
    root.replaceChildren(row(el('h2','Friends & chat','grow'),btn('Close',()=>this.close(),'compact')))
    this.msg=el('p','','warning')
    root.append(this.msg)
    const s=this.s
    if(!s) {
      if(this.history) {
        const f=this.history
        root.append(el('p',f.label+' • Saved on this device'))
        this.log=el('div','','log')
        root.append(this.log)
        this.logs(f.log)
        const forget=btn('Forget friend',()=>{
          if(forget.textContent==='Forget friend') {forget.textContent='Erase local chat too?';return}
          this.friends.splice(this.friends.indexOf(f),1)
          this.save()
          this.history=null
          this.render()
        },'end')
        const clear=btn('Clear chat',()=>{
          if(!clear.dataset.confirm) {clear.dataset.confirm='1';clear.textContent='Confirm clear?';return}
          f.log=[]
          this.save()
          this.render()
        },'compact')
        root.append(row(btn('Back',()=>{this.history=null;this.render()}),forget),row(this.quietButton(f),clear))
        queueMicrotask(()=>this.log.scrollTop=this.log.scrollHeight)
        return
      }
      this.msg.textContent=this.note||''
      const [arena,saved]=columns(root)
      arena.append(el('div',this.game?'LIVE RIDERS':'DIRECT CONNECTIONS','eyebrow'))
      this.status=el('p')
      this.filter=input('Find a pilot number',20)
      this.filter.oninput=()=>this.listRiders()
      this.list=el('div','','riders')
      const invites=btn('',()=>{this.profile.noInvites=!this.profile.noInvites;this.save();label()},'compact')
      const label=()=>{
        invites.textContent=this.profile.noInvites?'Invites off':'Invites on'
        invites.setAttribute('aria-pressed',!this.profile.noInvites)
      }
      label()
      arena.append(this.status,this.game?row(this.filter,invites):row(invites),this.list)
      this.listRiders()
      arena.append(el('p','Direct chat may reveal your network address to the rider. Cloudflare helps set up the encrypted link and may relay it.','hint'))
      saved.append(el('div','SAVED FRIENDS  /  '+this.friends.length,'eyebrow'))
      if(this.friends.length) {
        saved.append(el('p','Invite a friend’s current pilot number to reconnect. This browser checks their key.','hint'))
        const list=el('div','','riders')
        for(const friend of this.friends) {
          const name=el('span',friend.label,'grow')
          name.append(el('small',friend.quiet?'Muted':friend.log.length+' saved messages'))
          list.append(row(name,btn('History',()=>{this.history=friend;this.render()},'compact')))
        }
        saved.append(list)
      } else saved.append(el('p','Add a rider in direct chat to save them here. Your last 30 messages with each friend stay on this device.','empty'))
      return
    }
    const alias=s.peer.alias
    if(s.phase==='invite') {
      root.append(el('p',alias+' invited you to a direct chat.'),el('p','This rider may see your network address. Cloudflare helps connect you and may relay encrypted voice and chat. Your microphone starts off.','hint'),
        row(btn('Accept',()=>this.connect(s,false),'ok'),btn('Decline',()=>this.finish()),btn('Mute pilot',()=>this.ignore(s),'end compact')))
      return
    }
    if(s.phase!=='connected') {
      root.append(el('p',(s.phase==='waiting'?'Waiting for ':'Connecting to ')+alias+'…'),row(btn('Cancel',()=>this.finish())))
      return
    }
    const [peer,chat]=columns(root)
    peer.append(el('div',s.friend?'SAVED FRIEND  /  '+alias:'DIRECT  /  '+alias,'eyebrow'))
    const nickname=input('Local nickname',22)
    nickname.value=s.friend?.label||alias
    peer.append(row(nickname,btn(s.friend?'Rename':'Add friend',()=>{
      if(!s.friend) {
        if(this.friends.length>=40) return this.feedback('Remove a saved friend to make room.')
        s.friend={key:s.pub,log:s.log}
        this.friends.unshift(s.friend)
      }
      s.friend.label=nickname.value.trim()||alias
      this.confirmFriend(s)
      this.save()
      this.render()
    })))
    this.crewActions=el('div')
    peer.append(this.crewActions)
    if(s.friend)peer.append(row(this.quietButton(s.friend)))
    peer.append(el('p',s.friend?'Last 30 messages saved on this device.':'Add this rider to save your last 30 messages on this device.','hint'))
    this.connectionTools(s)
    this.log=el('div','','log')
    this.log.setAttribute('role','log')
    chat.append(this.log)
    this.logs(s.log)
    queueMicrotask(()=>this.log.scrollTop=this.log.scrollHeight)
    const box=input('Direct message',280)
    const form=el('form','','row')
    form.style.width='100%'
    const submit=btn('Send',null,'ok')
    submit.type='submit'
    form.append(box,submit)
    form.onsubmit=e=>{
      e.preventDefault()
      const text=box.value.trim()
      if(!text||this.s!==s) return
      if(s.dc.readyState!=='open'||s.dc.bufferedAmount>65536) return this.feedback('Connection busy. Try again.')
      if(performance.now()-(s.lastSend||-1000)<260) return
      try {s.dc.send(JSON.stringify({chat:text}))} catch {return this.feedback('Message not sent.')}
      s.lastSend=performance.now()
      this.record(s,true,text)
      box.value=''
    }
    this.micButton=microphoneButton(()=>this.mic(s))
    this.micCaption=el('span','Mic off','micCaption')
    this.micButton.prepend(this.micCaption)
    this.hearButton=btn('Listen',async()=>{
      if(this.profile.muted && !s.sound)return this.feedback('Turn sound on before listening to voice.')
      if(s.sound) {s.audio.muted=true;s.sound=false}
      else {
        try {s.audio.muted=false;s.sound=true;await s.audio.play()}
        catch {s.audio.muted=true;s.sound=false;if(this.s===s)this.feedback('Unable to play audio. Try Listen again.')}
      }
      this.voice(s)
    })
    this.hearButton.setAttribute('aria-description','Listen to the other rider or mute them')
    const controls=row(this.micButton,this.hearButton,btn('Disconnect',()=>this.finish(),'end'))
    controls.classList.add('voice')
    this.callState=el('p','','hint')
    this.callState.setAttribute('role','status')
    chat.append(form,controls,this.callState,el('p','Closing this panel keeps voice active. Disconnect to end the call.','hint'))
    this.voice(s)
  }
}
