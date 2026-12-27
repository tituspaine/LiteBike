import { World, DX, DZ, byScore, modeOf, MODES, HEAT, MIN_SIZE, cleanColor, cleanName, cleanStyle, cleanModel, cleanSide, tune, tier, byRating } from './sim.js'

const now = () => performance.now()
const clamp = n => Math.max(0,Math.min(1,n))
const actions = {left:-1,right:1,boost:2}
const codes = {left:'L',right:'R',boost:'B'}

// The view extrapolates straight motion only. It cannot report a position,
// crash, power level or score. The authority validates all riders every tick.
export class View {
  constructor(mode) {
    this.mode=modeOf(mode)
    this.pace=MODES[this.mode]
    this.hz=this.pace.hz
    this.rows = new Map()
    this.pending = []
    this.events = []
    this.lines = []
    this.pool = []
    this.trails = []
    this.players = []
    this.leaderboard = []
    this.tick = 0
    this.zero = now()
    this.end = HEAT*this.hz
    this.size = MIN_SIZE
    this.humans = 0
  }
  time(t) { return this.tick + Math.min(.25*this.hz,Math.max(0,(t-this.zero)*this.hz/1000)) }
  apply(d,t) {
    if (d.id) {
      this.id=d.id
      this.room=d.room||null
      this.rows.clear()
      this.events.length=0
      this.pending.length=0
      this.zero=t
      this.lines.length=0
      this.humans=0
    } else {
      // Correct for jitter gradually so steady travel doesn't pulse at 10 Hz.
      const estimate = this.zero + (d.tick-this.tick)*1000/this.hz
      this.zero = Math.abs(estimate-t) > 160 ? t : estimate + (t-estimate)*.12
    }
    this.tick = d.tick
    this.size = d.size
    if (d.roundEnd !== this.end) {
      this.lines.length = 0
      this.pending.length = 0
    }
    this.result=d.result||null
    this.restartAt=d.restartAt||0
    this.end = d.roundEnd
    this.duelEnd = d.duelEnd || 0
    this.objective = d.objective || null
    let rerank=!!(d.add.length || d.remove.length)
    for (const [id,name,color,bot,model=0,kit=0,team=0] of d.add) {
      this.rows.set(id,{id,name,alias:name,color,model,kit,team,stats:tune(this.mode,model),bot:!!bot,kos:0,deaths:0,rank:0})
      if (!bot) this.humans++
    }
    for (const id of d.remove) {
      if (this.rows.get(id)?.bot===false) this.humans--
      this.rows.delete(id)
    }
    for (const [id,x,z,dir,t0,x0,z0,shieldEnd,boostEnd,ready,kos,deaths,streak,ack,rating,duel,duelDeaths,rivalId,wins] of d.moves) {
      const p = this.rows.get(id)
      if (!p) continue
      if (kos !== p.kos || deaths !== p.deaths || rating!==p.rating) rerank=true
      if (rating!==undefined) Object.assign(p,{rating,tier:tier(rating),duel,duelDeaths,rivalId,wins})
      if (id === this.id) {
        const idx = this.pending.findIndex(k=>k.seq===ack)
        if (idx>=0) this.pending.splice(0,idx+1)
      }
      Object.assign(p,{ax:x,az:z,ad:dir,at:d.tick,t0,x0,z0,shieldEnd,boostEnd,ready,kos,deaths,streak})
    }
    for (const p of this.rows.values()) {
      const l=d.lives?.[p.id]
      if (!l) continue
      p.lives=l[0];p.respawnTick=l[1]
      p.out=p.lives===0
      p.dead=!!(p.out || p.respawnTick)
      if(p.id===this.id && (p.dead || this.result))this.pending.length=0
    }
    if (rerank) {
      this.players = Array.from(this.rows.values()).sort(this.mode==='ranked' ? byRating : byScore)
      this.players.forEach((p,i)=>p.rank=i+1)
      this.leaderboard = this.players.slice()
    }
    if (d.clears?.includes(this.id)&&!this.rows.get(this.id)?.dead) this.events.push({type:'clear',id:this.id})
    if (d.clears?.length) this.lines=this.lines.filter(l=>!d.clears.includes(l[0]))
    for (const line of d.lines) this.lines.push(line)
    for (const e of d.events) if (e.type!=='duel' || e.id===this.id) this.events.push(e)
    if (this.events.length>96) this.events.splice(0,this.events.length-96)
  }
  segment(id,color,a,b,x,z,x2,z2,clock) {
    if (b <= a || (x===x2 && z===z2)) return
    const i = this.trails.length
    const l = this.pool[i] || (this.pool[i]={})
    l.id=id; l.color=color; l.x=x; l.z=z; l.x2=x2; l.z2=z2
    l.life = 1
    this.trails.push(l)
  }
  frame(t,status,ping) {
    const clock = this.time(t)
    const me = this.rows.get(this.id) || null
    this.trails.length=0
    for (const l of this.lines) this.segment(l[0],l[1],l[2],l[3],l[4],l[5],l[6],l[7],clock)
    while (this.pending.length && t-this.pending[0].at > 1000) this.pending.shift()
    for (const p of this.players) {
      p.respawn=p.dead&&!p.out?Math.max(0,(p.respawnTick-clock)/this.hz):0
      if(p.dead){
        p.x=p.ax;p.z=p.az;p.dir=p.ad;p.speed=p.shield=p.boost=p.charge=0
        continue
      }
      const dt = this.result ? 0 : clock-p.at
      const extra = Math.max(0,Math.min(dt,p.boostEnd-p.at))
      let x=p.ax, z=p.az, dir=p.ad, boost=p.boostEnd, ready=p.ready
      let x0=p.x0,z0=p.z0,t0=p.t0
      if (p===me && this.pending.length) {
        // Turn the camera immediately, then reconcile to the server's corner
        // on acknowledgement. Unacknowledged moves never award points.
        let from = p.at
        for (const k of this.pending) {
          const turn = Math.max(from, Math.min(clock,k.tick))
          const travel = turn-from+Math.max(0,Math.min(turn,boost)-from)
          x += DX[dir]*travel; z += DZ[dir]*travel
          if (k.action === 2) {
            if (ready <= turn) { boost=turn+Math.round(this.hz*p.stats.boost); ready=turn+Math.round(this.hz*p.stats.recharge) }
          } else {
            this.segment(p.id,p.color,t0,turn,x0,z0,x,z,clock)
            x0=x; z0=z; t0=Math.max(turn,p.shieldEnd)
            dir=(dir+k.action+4)%4
          }
          from = turn
        }
        const dist = clock-from+Math.max(0,Math.min(clock,boost)-from)
        x += DX[dir]*dist; z += DZ[dir]*dist
      } else {
        x += DX[dir]*(dt+extra); z += DZ[dir]*(dt+extra)
      }
      p.x=x; p.z=z; p.dir=dir
      p.shield=Math.max(0,(p.shieldEnd-clock)/this.hz)
      p.boost=Math.max(0,(boost-clock)/this.hz)
      p.charge=clamp(1-(ready-clock)/(Math.round(this.hz*p.stats.recharge)))
      p.speed=this.result ? 0 : p.boost>0 ? 2*this.hz : this.hz
      if (!this.result && p.at >= p.shieldEnd && t0>=p.shieldEnd)
        this.segment(p.id,p.color,t0,clock,x0,z0,x,z,clock)
    }
    const events = this.events
    this.events = []
    return {mode:this.mode,speed:this.hz,me,players:this.players,leaderboard:this.leaderboard,trails:this.trails,
      objective:this.objective || null,rival:this.rows.get(me?.rivalId) || null,duelRemaining:Math.max(0,((this.duelEnd||0)-clock)/this.hz),
      result:this.result,restart:Math.max(0,(this.restartAt-clock)/this.hz),room:this.room,
      size:this.size,events,humans:this.humans,status,ping,online:status==='live',
      remaining:Math.max(0,(this.end-clock)/this.hz)}
  }
}

export class Game {
  constructor({name='',color=0,offline=false,mode,model=0,kit=0,side=0,room='',party='',ticket=''}={}) {
    this.mode=modeOf(mode)
    this.hz=MODES[this.mode].hz
    this.name=cleanName(name)
    this.color=cleanColor(color)
    this.model=cleanModel(model)
    this.kit=cleanStyle(kit)
    this.side=cleanSide(side)
    this.party=party;this.ticket=ticket
    this.room=room
    this.view=new View(this.mode)
    this.status='connecting'
    this.ping=0
    this.seq=0
    this.lastTurn=-Infinity
    this.lastBoost=-Infinity
    this.retries=0
    this.closed=false
    if (offline || typeof location==='undefined' || !/^https?:$/.test(location.protocol)) this.practice()
    else this.connect()
  }
  practice(status='practice') {
    this.status=status
    this.ping=0
    if (this.local) return
    const w = new World(this.mode)
    w.populate()
    const p = w.addHuman(this.name,this.color,this.model,this.kit,this.side)
    w.packet()
    this.local=w; this.localP=p
    this.localClock=now()
    this.view.apply(w.packet(p.id),this.localClock)
  }
  connect() {
    if (this.closed) return
    let ws
    try {
      const url = new URL('/play',location.href)
      url.protocol = location.protocol==='https:' ? 'wss:' : 'ws:'
      url.searchParams.set('color',this.color)
      url.searchParams.set('mode',this.mode)
      url.searchParams.set('model',this.model)
      url.searchParams.set('kit',this.kit)
      if (this.side) url.searchParams.set('side',this.side)
      if (this.party) {
        url.searchParams.set('party',this.party); url.searchParams.set('ticket',this.ticket)
      } else if (this.room) url.searchParams.set('room',this.room)
      this.ws=ws=new WebSocket(url)
    } catch { this.retry(); return }
    let last=now(), pingAt=-Infinity, ready=false
    const disconnected = code => {
      if (ws!==this.ws) return
      this.ws=null
      clearInterval(this.heartbeat)
      try { ws.close() } catch {}
      if (this.closed) return
      if (code===4004) {
        this.room=''
        if(this.party||!this.retries){this.practice('unavailable');return}
        this.retry();return
      }
      if (code===4001) { this.practice('full'); this.timer=setTimeout(()=>this.connect(),18000); return }
      this.retry()
    }
    this.heartbeat=setInterval(()=>{
      const t=now()
      if (t-last > (ready ? 6000 : 3500)) { disconnected(); return }
      if (ws.readyState===1 && t-pingAt>=3000) { pingAt=t; ws.send('?') }
    },500)
    ws.onclose=e=>disconnected(e.code)
    ws.onerror=()=>disconnected()
    ws.onmessage=e=>{
      if (this.closed || this.ws!==ws) return
      last=now()
      if (typeof e.data==='string' && e.data[0]==='S') {
        let message
        try { message=JSON.parse(e.data.slice(1)) } catch { return }
        if (Number.isSafeInteger(message?.from)) this.onsignal?.(message.from,message.payload)
        return
      }
      if(typeof e.data==='string' && e.data[0]==='Q'){
        const [code,id]=e.data.slice(1).split(':')
        const p=this.view.rows.get(+id)
        if(p)this.onquick?.(p,+code)
        return
      }
      if (e.data==='!') { this.ping=Math.round(last-pingAt); return }
      try {
        const d=JSON.parse(e.data)
        if(d.type==='error')return
        if (!ready && !d.id) return
        this.view.apply(d,last)
        if(d.room)this.room=d.room
        ready=true
        this.local=this.localP=null
        this.status='live'
        this.retries=0
      } catch { disconnected() }
    }
  }
  retry() {
    if (this.closed) return
    this.retries++
    if (this.status==='live' && this.retries===1) this.status='reconnecting'
    else this.practice()
    const delay = Math.min(25000,700*2**Math.min(6,this.retries-1)) + Math.random()*600
    this.timer=setTimeout(()=>this.connect(),delay)
  }
  quick(index) {
    if(this.ws?.readyState!==1||this.status!=='live')return false
    this.ws.send('Q'+index)
    return true
  }
  signal(targetId,payload) {
    if (this.closed || this.status!=='live' || this.ws?.readyState!==1 || this.ws.bufferedAmount>262144 ||
        !Number.isSafeInteger(targetId) || targetId===this.view.id || payload==null) return false
    const peer = this.view.rows.get(targetId)
    if (!peer || peer.bot) return false
    try {
      const body=JSON.stringify(payload)
      if (!body || new TextEncoder().encode(body).byteLength>16384) return false
      this.ws.send('S'+JSON.stringify({to:targetId,payload}))
      return true
    } catch { return false }
  }
  input(kind) {
    const a = actions[kind], t=now()
    if (this.view.result || this.view.rows.get(this.view.id)?.dead) return false
    if (!a || this.closed || !this.view.id || this.view.pending.length>=4) return false
    if (a===2) {
      if (t-this.lastBoost < 250) return false
      this.lastBoost=t
    } else {
      if (t-this.lastTurn < MODES[this.mode].turnMs) return false
      this.lastTurn=t
    }
    this.seq=(this.seq+1)%999999
    if (this.local) {
      if (!this.local.command(this.localP,a,this.seq)) return false
    } else if (this.status==='live' && this.ws?.readyState===1) {
      this.ws.send(codes[kind]+this.seq)
    } else return false
    this.view.pending.push({seq:this.seq,action:a,at:t,tick:this.view.time(t)})
    return true
  }
  frame() {
    const t=now()
    if (this.local && !this.closed) {
      if (t-this.localClock>250) this.localClock=t-100
      let advanced=false
      while (t-this.localClock>=1000/this.hz) {
        this.local.step()
        this.localClock+=1000/this.hz
        advanced=true
      }
      if (advanced) this.view.apply(this.local.packet(),this.localClock)
    }
    const state=this.view.frame(t,this.status,this.ping)
    // Apply this device's private display label after network decoding.
    if (state.me) {
      state.me.name=this.name
      for (const event of state.events) {
        if (event.id===state.me.id) event.name=this.name
        if (event.killer===state.me.id) event.killerName=this.name
      }
    }
    return state
  }
  close() {
    this.closed=true
    clearInterval(this.heartbeat)
    clearTimeout(this.timer)
    try { this.ws?.close(1000) } catch {}
    this.local = this.ws = this.localP = null
  }
}
