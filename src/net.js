import {Ground,isGround} from './ground.js'
import {skillBand} from './sparring.js'
import {GroundView} from './ground-view.js'
import { gun,choice,BLOCK_TIME,BLOCK_RECHARGE } from './combat.js'
import { World, byScore, modeOf, MODES, HEAT, MIN_SIZE, cleanColor, cleanName, cleanStyle, cleanModel, cleanSide, tune, tier, byRating } from './sim.js'

import {dx,dz,turnRate,wrap,seekDelta} from './heading.js'
import { obstaclesFor } from './prematch.js'

const now = () => performance.now()
const clamp = n => Math.max(0,Math.min(1,n))
const actions = {left:-1,right:1,boost:2,fire:3,block:4}
const codes = {left:'L',right:'R',boost:'B',fire:'F',block:'P'}

// The view predicts free steering and short straight runs. It cannot report a position,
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
    this.cachedLines=this.cachedSegments=0
    this.pool = []
    this.trails = []
    this.blocks=[]
    this.players = []
    this.leaderboard = []
    this.tick = 0
    this.zero = this.lastFrame = now()
    this.clock = 0
    this.round=1
    this.roundWins=this.teamKills=this.matchKills=this.matchScores=[0,0]
    this.end = HEAT*this.hz
    this.size = MIN_SIZE
    this.humans = 0
  }
  // The display clock advances at the simulation rate between packets. Slew
  // towards the server's phase rather than clamping to each arriving tick,
  // which made an early packet accelerate travel and a late one reverse it.
  time(t) {
    const elapsed=Math.max(0,t-this.lastFrame)*this.hz/1000
    const target=this.tick+(t-this.zero)*this.hz/1000+(this.lead || 0)
    const next=this.clock+elapsed
    if (Math.abs(next-this.tick)<1e-9 && Math.abs(target-next)<1e-9) return this.tick
    const correction=Math.max(-.08*elapsed,Math.min(.08*elapsed,(target-next)*.12))
    return Math.max(this.clock,Math.min(next+correction,this.tick+.35*this.hz))
  }
  apply(d,t) {
    this.afterplay=d.afterplay||null
    if (d.id) {
      this.id=d.id
      this.room=d.room||null
      this.rows.clear()
      this.events.length=0
      this.pending.length=0
      this.zero=this.lastFrame=t
      this.clock=d.tick
      this.lead=0
      this.lines.length=this.cachedLines=this.cachedSegments=0
      this.humans=0
    } else {
      // Favor low-delay arrivals. A burst queued behind one delayed packet
      // should not shift the whole timeline. Reset after suspended tabs.
      const estimate=this.zero+(d.tick-this.tick)*1000/this.hz
      const lag=t-estimate
      if (t-this.lastFrame>500 && Math.abs(lag)>250 || d.tick-this.clock>this.hz*.55) {
        this.zero=this.lastFrame=t
        this.clock=d.tick
      } else this.zero=estimate+Math.max(-25,Math.min(1,lag*(lag<0 ? .45 : .025)))
    }
    this.tick = d.tick
    this.size = d.size
    if (d.roundEnd !== this.end || this.round!==d.round) {
      this.lines.length=this.cachedLines=this.cachedSegments=0
      this.pending.length = 0
    }
    this.blocks=d.blocks || []
    this.round=d.round || 1
    if (d.teamKills) {
      this.teamKills=d.teamKills
      this.roundWins=d.roundWins
      this.matchScores=d.matchScores
      this.matchKills=d.matchKills
    }
    if (d.result!==undefined || d.id) this.result=d.result || null
    if (d.id) this.capacity=d.capacity
    if (d.map!==undefined || d.id) this.map=d.map??null
    if (d.pregame!==undefined || d.id) {
      this.pregame=d.pregame||null
      if(this.pregame)this.pending.length=0
    }
    this.restartAt=d.restartAt||0
    this.end = d.roundEnd
    this.duelEnd = d.duelEnd || 0
    this.objective = d.objective || null
    let rerank=!!(d.add.length || d.remove.length)
    for (const [id,name,color,bot,model=0,kit=0,team=0,weapon=0,tuning=0,skill] of d.add) {
      if(this.rows.get(id)?.bot===false)this.humans--
      this.rows.set(id,{id,name,alias:name,color,model,kit,team,weapon,tuning,skill,stats:tune(this.mode,model),bot:!!bot,kos:0,deaths:0,rank:0})
      if (!bot) this.humans++
    }
    for (const id of d.remove) {
      if (this.rows.get(id)?.bot===false) this.humans--
      this.rows.delete(id)
    }
    for (const row of d.moves) {
      const [id,x,z,dir,t0,x0,z0,shieldEnd,boostEnd,ready,kos,deaths,streak,ack]=row
      const p = this.rows.get(id)
      if (!p) continue
      if (kos !== p.kos || deaths !== p.deaths) rerank=true
      if (this.mode==='ranked') {
        const rating=row[14]
        if (rating!==p.rating) rerank=true
        Object.assign(p,{rating,tier:tier(rating),duel:row[15],duelDeaths:row[16],rivalId:row[17],wins:row[18]})
      }
      const offset=this.mode==='ranked' ? 19 : 14
      p.points=p.matchKos=row[offset]
      p.matchDeaths=row[offset+1]
      p.roundWins=row[offset+2]
      p.fireReady=row[offset+3] || 0
      p.blockReady=row[offset+4] || 0
      p.steer=row[offset+7]||0
      p.heading=row[offset+8]??null
      p.heldBoost=!!row[offset+10]
      if (id===this.id && this.pending.length) {
        // The server can accept steering and shooting while a boost or
        // snap turn waits in its queue. Retire each stream independently.
        const receipts=[ack,row[offset+5],row[offset+6],row[offset+9]]
        for(let lane=0;lane<receipts.length;lane++){
          if(!receipts[lane])continue
          const end=this.pending.findIndex(k=>k.seq===receipts[lane]&&(k.lane||0)===lane)
          if(end===-1)continue
          if(lane===0&&this.pending[end].action<3)p.reconcile=true
          for(let i=end;i>=0;i--)if((this.pending[i].lane||0)===lane)this.pending.splice(i,1)
        }
      }
      Object.assign(p,{ax:x,az:z,ad:dir,at:d.tick,t0,x0,z0,shieldEnd,boostEnd,ready,kos,deaths,streak})
    }
    for (const p of this.rows.values()) {
      if(this.pregame&&(d.previous||p.lastKos===undefined)){
        p.lastKos=d.previous?.[p.id]?.[0]??0
        p.lastWins=d.previous?.[p.id]?.[1]??0
      }else if(d.pregame===null){
        delete p.lastKos
        delete p.lastWins
      }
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
    if (d.clears?.length) {
      this.lines=this.lines.filter(l=>!d.clears.includes(l[0]))
      this.cachedLines=this.cachedSegments=0
    }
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
    // Lead by the estimated time from a low-delay update to the server's
    // input tick. Discount some return jitter and half a quantized tick.
    this.lead=status==='live' ? Math.max(0,Math.min(2,.75*ping*this.hz/1000-.5)) : 0
    const clock=this.time(t)
    const elapsed=clock-this.clock
    this.clock=clock
    this.lastFrame=Math.max(t,this.lastFrame)
    const me = this.rows.get(this.id) || null
    for (const b of this.blocks) b.life=clamp((b.end-clock)/(BLOCK_TIME*this.hz))
    // Committed trail segments are immutable until a clear or round reset.
    // Reuse the prefix, then append fresh predictions for the moving tails.
    this.trails.length=this.cachedSegments
    for(let i=this.cachedLines;i<this.lines.length;i++){
      const l=this.lines[i]
      this.segment(l[0],l[1],l[2],l[3],l[4],l[5],l[6],l[7],clock)
    }
    this.cachedLines=this.lines.length
    this.cachedSegments=this.trails.length
    // Pending controls retire only on receipt of their sequence number,
    // death, round reset or reconnect. A delayed ACK must not undo a turn.
    for (const p of this.players) {
      p.fireIn=Math.max(0,(p.fireReady-clock)/this.hz)
      p.blockIn=Math.max(0,(p.blockReady-clock)/this.hz)
      p.fireCharge=clamp(1-p.fireIn/gun(p.weapon,p.tuning).cooldown)
      p.blockCharge=clamp(1-p.blockIn/BLOCK_RECHARGE)
      p.respawn=p.dead&&!p.out?Math.max(0,(p.respawnTick-clock)/this.hz):0
      if(p.dead||this.pregame){
        p.reconcile=false
        p.x=p.ax;p.z=p.az;p.dir=p.ad;p.speed=p.shield=p.boost=p.charge=0
        continue
      }
      let steer=p.steer, heading=p.heading, from=p.at
      let x=p.ax, z=p.az, dir=p.ad, boost=p.boostEnd, ready=p.ready
      let x0=p.x0,z0=p.z0,t0=p.t0
      const advance=until=>{
        // Match the server's turn-before-move integration. Fractional
        // render ticks move along that same one-metre chord. Never loop
        // over an entire straight if a network anchor is several seconds old.
        if((!steer&&heading==null) || until<=from){
          const travel=until-from+Math.min(until,boost)-Math.min(from,boost)
          x+=dx(dir)*travel;z+=dz(dir)*travel
        }else{
          while(from<until){
            const rate=heading==null?turnRate(this.hz)*steer:seekDelta(dir,heading,this.hz)
            const u=Math.min(1,until-from)
            const distance=u*(from<boost?2:1)
            const next=wrap(Math.round((dir+rate)*1e6)/1e6)
            x+=dx(next)*distance;z+=dz(next)*distance
            dir=u===1?next:wrap(dir+rate*u)
            if(heading!=null)steer=dir===heading?0:rate/turnRate(this.hz)
            from+=u
          }
        }
        from=until
      }
      if (p===me) {
        let heldBoost=p.heldBoost
        for (const k of this.pending) {
          if (k.action>=3 && k.action!==5 && k.action!==7 && k.action!==9) continue
          const turn = Math.max(from, Math.min(clock,k.tick))
          advance(turn)
          if(k.action===9&&!k.value){
            if(heldBoost)boost=Math.min(turn,boost)
            heldBoost=false
          }
          else if (k.action===2||k.action===9) {
            if (ready<=turn) {
              heldBoost=k.action===9
              boost=turn+Math.round(this.hz*p.stats.boost)
              ready=turn+Math.round(this.hz*p.stats.recharge)
            }
          }else{
            this.segment(p.id,p.color,t0,turn,x0,z0,x,z,clock)
            x0=x;z0=z;t0=Math.max(turn,p.shieldEnd)
            if(k.action===5){steer=k.value;heading=null}
            else if(k.action===7){heading=k.value;steer=seekDelta(dir,heading,this.hz)/turnRate(this.hz)}
            else{
              if(heading!=null){heading=null;steer=0}
              dir=wrap(dir+k.action)
            }
          }
        }
      }
      if(!this.result)advance(clock)
      p.steering=steer
      // Immediate predicted steering can put the front wheel just ahead
      // of the acknowledged corner. Recover along the new straightaway
      // over a few frames. Keep the wall axis-aligned and never interpolate
      // across a crash, respawn, sharp turn or a lengthy suspension.
      if(steer||!Number.isInteger(dir))p.reconcile=false
      if (p===me && p.reconcile) {
        p.reconcile=false
        if (!this.result && p.speed && p.dir===dir && elapsed<this.hz*.1) {
          const step=elapsed*p.speed/this.hz
          const delta=(x-p.x)*dx(dir)+(z-p.z)*dz(dir)
          if (Math.abs(delta-step)<this.hz*.2) {
            const move=Math.max(.5*step,Math.min(1.5*step,delta))
            const correction=Math.max(move-delta,-Math.max(0,(x-x0)*dx(dir)+(z-z0)*dz(dir)))
            x+=dx(dir)*correction
            z+=dz(dir)*correction
            p.reconcile=Math.abs(correction)>.0001
            // When the turn moved sideways, shift the displayed corner
            // and the bike together. Never mutate the server's journal.
            const side=dir%2 ? p.z-z : p.x-x
            const offset=Math.sign(side)*Math.max(0,Math.abs(side)-.45*step)
            if (offset && Math.abs(side)<this.hz*.1) {
              const sx=dir%2 ? 0 : offset, sz=dir%2 ? offset : 0
              let linked=p.at<p.shieldEnd
              for (let i=this.trails.length-1;i>=0 && !linked;i--) {
                const l=this.trails[i]
                if (l.id!==p.id) continue
                if (l.x2===x0 && l.z2===z0 && (sx ? l.z===z0 : l.x===x0)) {
                  l.x2+=sx;l.z2+=sz
                  if(i<this.cachedSegments)this.cachedLines=this.cachedSegments=0
                  linked=true
                }
                break
              }
              if (linked) {
                x+=sx;z+=sz;x0+=sx;z0+=sz
                p.reconcile=true
              }
            }
          }
        }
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
    return {mode:this.mode,afterplay:this.afterplay,speed:this.hz,me,players:this.players,leaderboard:this.leaderboard,trails:this.trails,blocks:this.blocks,
      objective:this.objective || null,rival:this.rows.get(me?.rivalId) || null,duelRemaining:Math.max(0,((this.duelEnd||0)-clock)/this.hz),
      round:this.round,roundWins:this.roundWins,teamKills:this.teamKills,matchScores:this.matchScores,matchKills:this.matchKills,
      result:this.result,restart:Math.max(0,(this.restartAt-clock)/this.hz),room:this.room,
      map:this.map,obstacles:obstaclesFor(this.map,this.size),capacity:this.capacity,
      pregame:this.pregame?{...this.pregame,remaining:Math.max(0,(this.pregame.until-clock)/this.hz)}:null,
      size:this.size,events,humans:this.humans,status,ping,online:status==='live',
      remaining:Math.min(HEAT,Math.max(0,(this.end-clock)/this.hz))}
  }
}

export class Game {
  constructor({name='',color=0,offline=false,mode,model=0,kit=0,side=0,weapon=0,tuning=0,room='',party='',ticket='',skillRating=1000}={}) {
    this.mode=modeOf(mode)
    this.ground=isGround(this.mode)
    this.hz=this.ground?30:MODES[this.mode].hz
    this.name=cleanName(name)
    this.color=cleanColor(color)
    this.botBand=skillBand(skillRating)
    this.model=cleanModel(model)
    this.kit=cleanStyle(kit)
    this.side=cleanSide(side)
    this.weapon=this.ground&&weapon===3?3:choice(weapon)
    this.tuning=this.mode==='ranked' ? 0 : choice(tuning)
    this.party=party;this.ticket=ticket
    this.room=room
    this.view=this.ground?new GroundView():new View(this.mode)
    this.status='connecting'
    this.ping=0
    this.seq=0
    this.lastTurn=-Infinity
    this.lastBoost=-Infinity
    this.retries=0
    this.closed=false
    if (offline || this.mode==='range' || typeof location==='undefined' || !/^https?:$/.test(location.protocol)) this.practice()
    else this.connect()
  }
  practice(status='practice') {
    this.status=status
    this.ping=0
    if (this.local) return
    const w = this.ground?new Ground(this.mode):new World(this.mode,{pregame:true})
    w.populate()
    const p = w.addHuman(this.name,this.color,this.model,this.kit,this.side,this.weapon,this.tuning,this.botBand)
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
      if(this.botBand)url.searchParams.set('band',this.botBand)
      if (this.side) url.searchParams.set('side',this.side)
      if (this.weapon) url.searchParams.set('weapon',this.weapon)
      if (this.tuning) url.searchParams.set('tuning',this.tuning)
      if (this.party) {
        url.searchParams.set('party',this.party); url.searchParams.set('ticket',this.ticket)
      } else {
        url.searchParams.set('hold','1')
        if(this.room)url.searchParams.set('room',this.room)
      }
      this.ws=ws=this.resume?new WebSocket(url,['bikerlite','resume.'+this.resume]):new WebSocket(url)
    } catch { this.retry(); return }
    let last=now(), pingAt=-Infinity, ready=false
    const disconnected = code => {
      if (ws!==this.ws) return
      this.ws=null
      this.pendingIce?.finish([])
      clearInterval(this.heartbeat)
      try { ws.close() } catch {}
      if (this.closed) return
      if (code===4004) {
        if(this.party||this.resume){this.status='unavailable';return}
        this.room=''
        if(!this.retries){this.practice('unavailable');return}
        this.retry();return
      }
      if(this.party||this.resume){this.retry();return}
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
      if(typeof e.data==='string' && e.data[0]==='J'){
        try{
          const {token,servers}=JSON.parse(e.data.slice(1))
          if(token===this.pendingIce?.token&&Array.isArray(servers))this.pendingIce?.finish(servers)
        }catch{}
        return
      }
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
        if(d.id)this.voiceRelay=!!d.voiceRelay
        if(d.resume){this.resume=d.resume;delete d.resume}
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
    if(this.party||this.resume){
      if(this.retries>(this.party?14:9)){this.status='unavailable';return}
      this.status='reconnecting'
      this.timer=setTimeout(()=>this.connect(),Math.min(3200,450*this.retries)+Math.random()*250)
      return
    }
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
  ice(to,token){
    if(!this.voiceRelay||this.closed||this.status!=='live'||this.ws?.readyState!==1)return []
    this.pendingIce?.finish([])
    return new Promise(resolve=>{
      const finish=list=>{clearTimeout(timer);this.pendingIce=null;resolve(list)}
      const timer=setTimeout(()=>finish([]),2900)
      this.pendingIce={token,finish}
      try{this.ws.send('J'+JSON.stringify({to,token}))}catch{finish([])}
    })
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
  vote(id) {
    const g=this.view.pregame
    if(this.closed||g?.phase!=='vote'||!g.choices.includes(id))return false
    if(this.local){
      this.advancePractice(now())
      if(!this.local.vote(this.localP,id))return false
      this.view.apply(this.local.packet(),this.localClock)
    }else{
      if(this.status!=='live'||this.ws?.readyState!==1)return false
      this.ws.send('V'+id)
    }
    return true
  }
  groundInput(fire=0,reload=0,swap=0,action=0){
    if(!this.ground||this.closed||!this.view.id)return false
    const v=this.view.stick
    const msg='I'+[this.seq=this.seq%999999+1,Math.round(100*v.x),Math.round(100*v.z),Math.round(wrap(v.dir)*1000)%4000,fire,reload,swap,Math.max(-900,Math.min(900,Math.round(v.pitch*1000)))].join(',')+(action?','+action:'')
    if(this.local){
      if(!this.local.command(this.localP,msg))return false
    }else{
      if(this.ws?.readyState!==1||this.ws.bufferedAmount>=32768&&action!==23)return false
      this.ws.send(msg)
    }
    if(action===2||action===22||action===23)this.view.predictBoost(action,this.seq,now())
    return true
  }
  input(kind,value,slot) {
    if(this.ground)return false
    const lane=kind==='steer'||kind==='heading'?1:kind==='aim'?2:kind==='boostStart'||kind==='boostStop'?3:0
    const a=kind==='heading'?7:lane===1?5:lane===2?6:lane===3?9:actions[kind],t=now()
    if(lane===3)value=+(kind==='boostStart')
    if(lane && !Number.isFinite(value))return false
    const tap=a===6&&Number.isInteger(slot)&&slot>=0&&slot<6
    if(a===5)value=Math.max(-100,Math.min(100,Math.round(value*100)))/100
    if(a===6||a===7)value=(Math.round(wrap(value)*1000)%4000)/1000
    if (this.local && !this.closed) this.advancePractice(t)
    if (this.view.pregame || this.view.result || this.view.rows.get(this.view.id)?.dead) return false
    if (!a || this.closed || !this.view.id || (!lane && this.view.pending.filter(k=>!k.lane).length>=4)) return false
    if (lane===1) {
      if(this.view.pending.filter(k=>k.lane===1).length>=12 && !(a===5&&value===0))return false
    } else if (lane===3||a===2) {
      if(a===2||value){
        if(t-this.lastBoost<250)return false
        this.lastBoost=t
      }
    } else if (a>=3) {
      const me=this.view.rows.get(this.view.id)
      if (!me || this.view.time(t)<Math.max(me.shieldEnd,a===4?me.blockReady:me.fireReady)) return false
      if (this.view.pending.some(k=>k.action===a || a!==4 && (k.action===3||k.action===6))) return false
    } else {
      if (t-this.lastTurn < MODES[this.mode].turnMs) return false
      this.lastTurn=t
    }
    this.seq=this.seq%999999+1
    if (this.local) {
      if (!this.local.command(this.localP,tap?[8,slot*4000+Math.round(value*1000)]:lane?[a,value]:a,this.seq)) return false
    } else if (this.status==='live' && this.ws?.readyState===1) {
      this.ws.send(tap?'T'+this.seq+','+(slot*4000+Math.round(value*1000)):lane?(a===9?'U':a===7?'H':a===5?'A':'G')+this.seq+','+Math.round(value*(a===9?1:a===5?100:1000)):codes[kind]+this.seq)
    } else return false
    this.view.pending.push({seq:this.seq,lane,action:a,value,tick:this.view.time(t)})
    return true
  }
  advancePractice(t) {
    if (t-this.localClock>250) this.localClock=t-100
    const start=this.localClock
    while (t-this.localClock>=1000/this.hz) {
      this.local.step()
      this.localClock+=1000/this.hz
    }
    if (this.localClock!==start) this.view.apply(this.local.packet(),this.localClock)
  }
  frame(t=now()) {
    if (this.local && !this.closed) this.advancePractice(t)
    const state=this.view.frame(t,this.status,this.ping)
    // Apply this device's private display label after network decoding.
    if (state.me) {
      state.me.name=this.name
      if (state.result) {
        if (this.publicResult!==state.result) {
          this.publicResult=state.result
          const own=p=>p.id===state.me.id ? {...p,name:this.name} : p
          this.localResult={...own(state.result),podium:state.result.podium.map(own),standings:state.result.standings.map(own)}
        }
        state.result=this.localResult
      } else this.publicResult=this.localResult=null
      for (const event of state.events) {
        if (event.id===state.me.id) event.name=this.name
        if (event.killer===state.me.id) event.killerName=this.name
      }
    }
    return state
  }
  close() {
    this.closed=true
    this.pendingIce?.finish([])
    clearInterval(this.heartbeat)
    clearTimeout(this.timer)
    try { this.ws?.close(1000,'Leave match') } catch {}
    this.local = this.ws = this.localP = null
  }
}
