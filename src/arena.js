import {provider,pairSignal,grant} from './ice.js'
import {Ground,isGround} from './ground.js'
import {balanceSkills} from './sparring.js'
import {Afterplay} from './afterplay.js'
import {Party} from './party.js'
import {Relay} from './relay.js'
import { World, modeOf, MODES, CAPACITY, HEAT, MIN_SIZE } from './sim.js'

// An arena is intentionally transient. It only ticks while riders are present.
// A normal accepted socket pins this instance during a live simulation and
// permits setTimeout. A process restart starts a new heat on client reconnect.
export class Arena {
  constructor(ctx,env) {
    this.relayKey=provider(env?.BIKERLITE_TURN)
    this.rooms = new Map()
  }
  async fetch(request) {
    const url=new URL(request.url)
    if(url.searchParams.get('mode')==='range'&&['/play','/party','/status'].includes(url.pathname))
      return new Response('Local practice only',{status:400})
    if(url.pathname==='/chat'){
      this.relay??=new Relay()
      return this.relay.join(url.searchParams.get('channel')!=='world' && url.searchParams.has('channel'))
    }
    if(url.pathname==='/party'||url.pathname==='/play'&&url.searchParams.has('party')){
      this.party??=new Party(Room,this.relayKey)
      return this.party.fetch(request)
    }
    const mode=modeOf(url.searchParams.get('mode'))
    if (url.pathname==='/status') {
      let humans=0,bots=0
      for (const room of this.rooms.values()) {
        humans+=room.clients.size
        bots+=room.world.riders.size-room.clients.size
      }
      return Response.json({mode,speed:MODES[mode]?.hz??30,humans,bots,rooms:this.rooms.size,
        capacity:CAPACITY,remaining:HEAT,size:isGround(mode)?32:MIN_SIZE},{headers:{'Cache-Control':'no-store'}})
    }
    if (url.pathname!=='/play' || request.method!=='GET' || request.headers.get('Upgrade')?.toLowerCase()!=='websocket')
      return new Response('WebSocket required',{status:426})
    if(mode==='relay')return new Response('Relay requires a room invitation',{status:403})
    const key=url.searchParams.get('room')
    let room=key ? this.rooms.get(key) : null
    // Resume credentials travel in the handshake, outside URLs, public
    // share links, simulation packets and the other riders' journals.
    const protocol=request.headers.get('Sec-WebSocket-Protocol')
    const resume=protocol?.match(/^bikerlite,\s*resume\.([a-f0-9]{32})$/)
    if(protocol){
      const seat=resume && room?.holds.get(resume[1])
      const prior=seat && room.clients.get(seat.socket)
      if(!seat || prior && Date.now()-prior.seen<7500){
        const pair=new WebSocketPair()
        pair[1].accept()
        pair[1].close(seat?4009:4004,'Seat unavailable')
        return new Response(null,{status:101,webSocket:pair[0],headers:resume?{'Sec-WebSocket-Protocol':'bikerlite'}:{}})
      }
      if(prior)room.leave(seat.socket,4000,'Reconnected')
      return room.join(url,mode,seat)
    }
    if (!key) {
      // All joins run synchronously before yielding to another request.
      for (const candidate of this.rooms.values()) {
        if (candidate.clients.size && !candidate.afterplay.locked && candidate.seats<CAPACITY && (!room || candidate.clients.size>room.clients.size)) room=candidate
      }
    }
    if (!key && !room && this.rooms.size<54) {
      const code=crypto.randomUUID().replaceAll('-','').slice(0,12)
      room=new Room(code,()=>this.rooms.delete(code),{},this.relayKey)
      this.rooms.set(code,room)
    }
    if (!room || room.seats>=CAPACITY) {
      const pair=new WebSocketPair()
      pair[1].accept()
      pair[1].close(key ? 4004 : 4001,key?'Match unavailable':'Full')
      return new Response(null,{status:101,webSocket:pair[0]})
    }
    return room.join(url,mode)
  }
}

// A six-seat match has its own simulation, clock, aliases and peer routing.
export class Room {
  constructor(code='',empty=()=>{},options={},relayKey) {
    this.relayKey=relayKey
    this.options=options
    this.afterplay=new Afterplay(options)
    this.code=code
    this.empty=empty
    this.world = null
    this.clients = new Map()
    this.peers = new Map()
    this.holds = new Map()
    this.timer = null
    this.due = 0
  }
  get seats(){
    let count=this.clients.size
    for(const seat of this.holds.values())if(seat.pilot.reserved)count++
    return count
  }
  release(seat){
    clearTimeout(seat.expire)
    this.holds.delete(seat.key)
    if(!this.world)return
    if(!this.clients.size&&!this.holds.size){
      clearTimeout(this.timer)
      this.timer=this.world=null
      this.empty()
    }else if(seat.pilot.reserved){
      this.world.leave(seat.pilot)
      this.world.populate()
    }
  }
  // A disconnected guest retains the same position, HP, score, paint,
  // ammo and respawn clock. Only control of the seat changes.
  substitute(p,bot){
    const w=this.world
    p.bot=bot;p.reserved=bot;p.nextThink=0
    p.ack=p.focus=p.hunt=0;delete p.skill
    if(w.ground){
      if(p.holdActive)w.relay.action(w,p,23)
      p.held=p.swap=p.jump=p.slidePressed=p.load=false;p.tap=null
      p.mx=p.mz=p.sprintUntil=0;p.lastInput=-Infinity
    }else{
      w.humans+=bot?-1:1
      p.queue.length=0;p.steerSeq=p.fireSeq=p.boostSeq=p.steer=0
      p.holdIntent=p.holdActive?0:null
      p.heading=p.aim=p.nextAim=null
      w.updateSeat(p)
    }
    balanceSkills(w)
  }
  join(url,mode,seat=null) {
    clearTimeout(this.expire)
    const [client,socket] = Object.values(new WebSocketPair())
    socket.accept()
    const response = new Response(null,{status:101,webSocket:client,headers:seat?.key?{'Sec-WebSocket-Protocol':'bikerlite'}:{}})
    if (!this.world) {
      const Simulation=isGround(mode)?Ground:World
      this.world = new Simulation(mode,{...this.options,pregame:true})
      this.hz=this.world.hz
      this.interval=this.world.ground?2:Math.max(2,Math.round(this.hz/10))
      this.world.populate()
    }
    // Never accept a name or profile from the request. The only identity is
    // a short-lived number assigned by this running arena.
    const reserved=seat?.pilot
    let p
    if(reserved?.reserved&&this.world.riders.get(reserved.id)===reserved){
      p=reserved;this.substitute(p,false)
    }else p = this.world.addHuman(null,url.searchParams.get('color'),url.searchParams.get('model'),url.searchParams.get('kit'),url.searchParams.get('side'),url.searchParams.get('weapon'),url.searchParams.get('tuning'),url.searchParams.get('band'))
    if(!p){socket.close(4001,'Full');return response}
    const now = Date.now()
    if(!this.options.private&&!seat&&url.searchParams.get('hold')==='1'){
      seat={key:crypto.randomUUID().replaceAll('-','')}
      this.holds.set(seat.key,seat)
    }
    if(seat){
      clearTimeout(seat.expire)
      seat.pilot=p;seat.socket=socket
    }
    const state = {p,seat,seen:now,tokens:20,refill:now,initial:true,sentAck:0,lastPing:0,signalAt:now,signalBudget:10}
    this.clients.set(socket,state)
    this.peers.set(p.id,socket)
    socket.addEventListener('message',e=>this.onMessage(socket,state,e.data))
    socket.addEventListener('close',e=>this.leave(socket,e.code===1000&&e.reason==='Leave match'?1000:4000))
    socket.addEventListener('error',()=>this.leave(socket,4000))
    if (this.timer === null) {
      this.due = now + 1000/this.hz
      this.timer = setTimeout(()=>this.run(),1000/this.hz)
    }
    return response
  }
  onMessage(ws,state,data) {
    if (!this.clients.has(ws)) return
    const now = Date.now()
    // Signaling is never placed in the game journal. It is routed to one
    // currently connected peer only, and sender IDs come from the socket.
    if (typeof data==='string' && (data[0]==='S'||data[0]==='J')) {
      state.signalBudget=Math.min(10,state.signalBudget + .004*(now-state.signalAt))
      state.signalAt=now
      if (--state.signalBudget < 0) {
        if (state.signalBudget < -20) this.leave(ws,4008,'Signal limit')
        return
      }
      if (data.length>16448 || new TextEncoder().encode(data).byteLength>16448) return
      let signal
      try { signal=JSON.parse(data.slice(1)) } catch { return }
      if(data[0]==='J')return grant(this,ws,state,signal,now)
      if (!Number.isSafeInteger(signal?.to) || signal.to===state.p.id || signal.payload==null) return
      const dest=this.peers.get(signal.to)
      if (!dest || dest.readyState!==1 || dest.bufferedAmount>262144) return
      try {
        const body=JSON.stringify(signal.payload)
        if (new TextEncoder().encode(body).byteLength>16384) return
        if(this.relayKey)pairSignal(state,this.clients.get(dest),signal.payload,now)
        dest.send('S'+JSON.stringify({from:state.p.id,payload:signal.payload}))
      } catch {}
      return
    }
    state.tokens = Math.min(20,state.tokens + .040*(now-state.refill))
    state.refill = now
    if (--state.tokens < 0 || typeof data !== 'string' || data.length > (this.world?.ground?52:13)) {
      this.leave(ws,4008,'Input limit'); return
    }
    state.seen = now
    if (/^Q[0-7]$/.test(data)) {
      if (now<(state.nextQuick||0))return
      state.nextQuick=now+1400
      for (const peer of this.clients.keys()) {
        try { peer.send(data+':'+state.p.id) } catch {}
      }
      return
    }
    if (data === '?') {
      if (now - state.lastPing < 500) return
      state.lastPing = now
      try { ws.send('!') } catch { this.leave(ws) }
      return
    }
    if (/^Y(?:[RKX012]|D[0-3])$/.test(data)) {
      this.afterplay.request(this.world,state.p,data)
      return
    }
    if (this.world.ground) {
      if (!this.world.command(state.p,data)) this.leave(ws,4002,'Invalid input')
      return
    }
    if (/^V[012]$/.test(data)) {
      this.world.vote(state.p,+data[1])
      return
    }
    let action,seq
    const tap=/^T([0-9]{1,6}),([0-9]{1,5})$/.exec(data)
    if(/^U[1-9]\d{0,5},[01]$/.test(data)){
      action=[9,+data.at(-1)];seq=+data.slice(1,-2)
    }else if(tap && +tap[2]<24000){
      action=[8,+tap[2]];seq=+tap[1]
    }else if (/^[LRBFP][0-9]{1,6}$/.test(data)) {
      action={L:-1,R:1,B:2,F:3,P:4}[data[0]]
      seq=Number(data.slice(1))
    } else {
      const m=/^([AGH])([0-9]{1,6}),(-?[0-9]{1,4})$/.exec(data)
      if (!m || (m[1]==='A' ? Math.abs(+m[3])>100 : +m[3]<0 || +m[3]>=4000)) {
        this.leave(ws,4002,'Invalid input')
        return
      }
      action=m[1]==='A' ? [5,+m[3]/100] : [m[1]==='H'?7:6,+m[3]/1000]
      seq=+m[2]
    }
    if (state.p.respawnTick || state.p.lives===0 || this.world.result || this.world.pregame) return
    if (!this.world.command(state.p,action,seq)) this.leave(ws,4008,'Input queue')
  }
  leave(ws,code=1000,reason='') {
    const state = this.clients.get(ws)
    if (!state) return
    this.clients.delete(ws)
    if(this.clients.size<2)this.afterplay.locked=false
    this.peers.delete(state.p.id)
    try { ws.close(code,reason) } catch {}
    if(state.seat?.key&&code!==4000){
      // Explicit exits and rejected input release the public spot now.
      clearTimeout(state.seat.expire)
      this.holds.delete(state.seat.key)
    }else if(state.seat){
      this.substitute(state.p,true)
      if(state.seat.key){
        state.seat.expire=setTimeout(()=>this.release(state.seat),20000)
        if(!this.clients.size){clearTimeout(this.timer);this.timer=null}
        return
      }
      if(!this.clients.size){
        clearTimeout(this.timer);this.timer=null
        // Pause, with no simulation work, during a complete short drop.
        this.expire=setTimeout(()=>{this.world=null;this.empty()},30000)
      }
      return
    }
    if (!this.clients.size && this.holds.size) {
      clearTimeout(this.timer);this.timer=null
      this.world.leave(state.p);this.world.populate()
    }else if (!this.clients.size) {
      clearTimeout(this.timer)
      this.timer = this.world = null
      this.empty()
    } else {
      this.world.leave(state.p)
      this.world.populate()
    }
  }
  run() {
    if (!this.world) return
    const now = Date.now()
    // Catch up short scheduler stalls without an unlimited time-debt loop.
    let steps = 0, flush = false
    do {
      this.afterplay.before(this.world,this.clients)
      this.world.step()
      this.afterplay.begin(this.world)
      this.due += 1000/this.hz
      if (this.world.tick % this.interval === 0) flush=true
    } while (this.due <= now && ++steps < Math.ceil(.36*this.hz))
    if (this.due <= now) this.due = now + 1000/this.hz
    // Idle straightaways only need the usual 10 Hz journal. Send the
    // whole room a turn on its simulation tick instead of holding the ACK
    // and new wall until the next scheduled update. Batch simultaneous
    // changes, including crashes and self-clears, into one packet.
    const w=this.world
    if(w.ground){
      if(flush || w.events.length || this.phase!==w.phase || [...this.clients.values()].some(c=>c.initial)){
        this.phase=w.phase
        this.broadcast(now)
      }
      if(this.world&&this.clients.size)this.timer=setTimeout(()=>this.run(),Math.max(1,Math.round(this.due-Date.now())))
      return
    }
    if (!flush && (w.changes.events.length || w.changes.clears.length || this.round!==w.round || this.end!==w.roundEnd)) flush=true
    if (!flush) for (const c of this.clients.values()) {
      if (c.initial || c.sentAck!==c.p.ack || c.sentSteer!==c.p.steerSeq || c.sentFire!==c.p.fireSeq || c.sentBoost!==c.p.boostSeq) {flush=true;break}
    }
    if (flush) this.broadcast(now)
    if (this.world&&this.clients.size) this.timer=setTimeout(()=>this.run(),Math.max(1,Math.round(this.due-Date.now())))
  }
  broadcast(now) {
    this.round=this.world.round
    this.end=this.world.roundEnd
    const shared=this.world.packet()
    const afterplay=this.afterplay.packet(this.world)
    if(afterplay)shared.afterplay=afterplay
    const delta = JSON.stringify(shared)
    // Defer removals so all sockets see a consistent snapshot, including
    // clients whose first full-state frame coincides with a disconnect.
    const dropped = []
    for (const [ws,c] of this.clients) {
      if (now-c.seen>20000 || ws.bufferedAmount > 262144 || ws.readyState!==1) { dropped.push(ws); continue }
      try {
        ws.send(c.initial ? JSON.stringify({...(this.world.ground?shared:this.world.packet(c.p.id)),afterplay,id:c.p.id,room:this.code,resume:c.seat?.key,voiceRelay:!!this.relayKey}) : delta)
        c.initial = false
        c.sentAck = c.p.ack
        c.sentSteer=c.p.steerSeq
        c.sentFire=c.p.fireSeq
        c.sentBoost=c.p.boostSeq
      } catch { dropped.push(ws) }
    }
    for (const ws of dropped) this.leave(ws,4000,'Reconnect')
  }
}
