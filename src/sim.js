// Authority shared by the Durable Object and offline practice. Distances are
// metres. A normal tick advances one lattice point, a boost advances two,
// resolving each crossing separately, including head-on ties.
export const HZ = 30, SPEED = 30, BOOST_SPEED = 60, BOOST_TIME = .8, RECHARGE = 5
export const SHIELD = 1.5, HEAT = 180, MIN_SIZE = 164, MAX_SIZE = MIN_SIZE, CAPACITY = 6
export const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0]
export const RESPAWN = 3, LIVES = 4, TEAM_LIVES = 12, BREAK = 4
export const MIN_RIDERS = CAPACITY, TURN_DELAY = 3
// One board cell per tick keeps collision rules identical at every pace.
// Trails last until their owner crashes, crosses them, leaves or the heat ends.
export const TEAM_MODES=['hardpoint','ctf','frontline','war']
const teamPace={hz:HZ,shield:SHIELD,boost:BOOST_TIME,recharge:RECHARGE,turnMs:105,botStep:4}
export const MODES = {
  hardpoint:teamPace,ctf:teamPace,frontline:teamPace,war:teamPace,
  ranked:{hz:HZ,shield:SHIELD,boost:BOOST_TIME,recharge:RECHARGE,turnMs:105,botStep:4},
  easy:{hz:20,shield:1.9,boost:1,recharge:5,turnMs:105,botStep:7},
  multiplayer:{hz:HZ,shield:SHIELD,boost:BOOST_TIME,recharge:RECHARGE,turnMs:105,botStep:4},
  fast:{hz:43,shield:1.45,boost:.7,recharge:4.5,turnMs:82,botStep:4},
  hyper:{hz:57,shield:1.3,boost:.6,recharge:4,turnMs:64,botStep:3}
}
export function modeOf(value) { return typeof value==='string' && Object.hasOwn(MODES,value) ? value : 'multiplayer' }
const NAMES = ['Quill','Static','Mono','Kenji','Switch','Echo','Rook','Cipher','Nova','Orion','Rae','Taro','Mika','Iris','Akira','Arc','Volt','Vega','Lynx','Zero','Halo','Vex']
const randomInt = n => Math.floor(Math.random() * n)
export function cleanName(raw) {
  return String(raw || '').normalize('NFKC').replace(/[^A-Za-z0-9 _.-]/g,'').replace(/ +/g,' ').trim().slice(0,16) || 'Pilot'
}
export function cleanColor(v) {
  return Number.isInteger(+v) && +v >= 0 && +v < 6 ? +v : 0
}
export function cleanStyle(v) { return Number.isInteger(+v) && +v>=0 && +v<4 ? +v : 0 }
export function cleanSide(v) { return +v===1 || +v===2 ? +v : 0 }
export function cleanModel(v) { return Number.isInteger(+v) && +v>=0 && +v<=4 ? +v : 0 }
// The server derives all mechanical values from these public preset IDs.
// Kits are cosmetic. In ranked play the bike body is cosmetic as well.
export function tune(mode,model) {
  const base=MODES[modeOf(mode)], id=mode==='ranked' ? 0 : cleanModel(model)
  const boost=Math.round(base.hz*base.boost)+(id===4 ? 2 : id===1 ? 1 : 0)
  const shield=Math.round(base.hz*base.shield)+(id===4 ? 2 : id===2 ? 1 : 0)
  const recharge=Math.round(base.hz*base.recharge*(id===4 ? .95 : id===3 ? .97 : 1))
  return {boost:boost/base.hz,shield:shield/base.hz,recharge:recharge/base.hz}
}
export function tier(rating) {
  return rating>=1250?'Apex':rating>=1150?'Platinum':rating>=1050?'Gold':rating>=950?'Silver':'Bronze'
}
export function byRating(a,b) { return b.rating-a.rating || byScore(a,b) }
export function byScore(a,b) { return b.kos - a.kos || a.deaths - b.deaths || a.id - b.id }

// A frame is an ordered journal over WebSocket. Each changed straightaway is
// encoded once for the room, regardless of connected client count. An absolute
// anchor and authoritative simulation tick suffice between turns or crashes.
const identity = p => [p.id,p.name,p.color,+p.bot,p.model,p.kit,p.team]
function motion(p) {
  const m=[p.id,p.x,p.z,p.dir,p.t0,p.x0,p.z0,p.shieldEnd,p.boostEnd,p.ready,p.kos,p.deaths,p.streak,p.ack]
  if (p.rating!==undefined) m.push(p.rating,p.duel,p.duelDeaths,p.rivalId,p.wins)
  return m
}
function fresh() { return {add:[],remove:[],lines:[],events:[],clears:[]} }

export class World {
  constructor(mode) {
    this.mode=modeOf(mode)
    this.pace=MODES[this.mode]
    this.hz=this.pace.hz
    this.tick = 0
    this.roundEnd = HEAT * this.hz
    this.ranked = this.mode==='ranked'
    this.duelEnd = this.ranked ? 30*this.hz : 0
    this.nextId = 1
    this.riders = new Map()
    this.humans = 0
    this.history = []
    this.changes = fresh()
    this.dirty = new Set()
    this.targets = new Map()
    this.running = []
    this.result=null
    this.restartAt=0
    this.vacancies=[]
    this.size=MIN_SIZE
    this.width=2*this.size+1
    this.owners=new Int32Array(this.width*this.width)
    this.setupObjective()
  }
  index(x,z) { return (z + this.size)*this.width+x+this.size }
  alive(p) { return p.lives>0 && !p.respawnTick }
  // A rider owns at most one entry per occupied board cell. Reclaiming an
  // owner's wall is proportional to their trail, never to the entire map.
  clearTrail(p) {
    for (const k of p.cells) if (this.owners[k]===p.id) this.owners[k]=0
    p.cells.length=0
    this.history=this.history.filter(l=>l[0]!==p.id)
    this.changes.lines=this.changes.lines.filter(l=>l[0]!==p.id)
    if (!this.changes.clears.includes(p.id)) this.changes.clears.push(p.id)
  }
  join(name,color,bot=false,model=0,kit=0,side=0) {
    if (this.riders.size >= CAPACITY) return null
    const id = this.nextId++
    const alias = name == null ? 'Pilot-'+String(id).padStart(3,'0') : cleanName(name)
    // Reserve paint for the seat even while waiting to respawn. Never
    // recolor an existing rider or split a live wall between two colors.
    const used=new Set(Array.from(this.riders.values(),q=>q.color))
    color=cleanColor(color)
    while(used.has(color)) color=(color+1)%6
    const p = {id,name:alias,color,bot,model:cleanModel(model),kit:cleanStyle(kit),
      kos:0,deaths:0,streak:0,ack:0,queue:[],lastTurn:-999,cells:[],respawnTick:0}
    p.stats=tune(this.mode,p.model)
    p.team=this.objective ? (cleanSide(side) || (this.riders.size%2+1)) : 0
    if (this.ranked) Object.assign(p,{rating:1000,duel:0,duelDeaths:0,wins:0,rivalId:0,pairedAt:0})
    // Seat health follows its replacement so cycling connections cannot
    // mint extra lives. Dead seats remain out until the next heat.
    const seat=this.objective ? null : this.vacancies.pop()
    p.lives=p.team ? this.objective.lives[p.team-1] : (seat?.lives ?? LIVES)
    p.substitute=!!(bot && seat?.human)
    this.riders.set(p.id,p)
    if (!bot) this.humans++
    this.spawn(p)
    if (seat?.respawnTick>this.tick) p.respawnTick=seat.respawnTick
    if (!this.alive(p)) {p.shieldEnd=0;p.t0=this.tick;p.crash=true}
    this.changes.add.push(identity(p))
    return p
  }
  addHuman(name,color,model=0,kit=0,side=0) {
    if (this.humans >= CAPACITY) return null
    const bots=[...this.riders.values()].filter(p=>p.bot)
    const preferred=bots.find(p=>p.color===cleanColor(color))
    if (this.objective) {
      let balance=0
      for (const q of this.riders.values()) if (!q.bot) balance+=q.team===1 ? 1 : -1
      side=balance>0 ? 2 : balance<0 ? 1 : cleanSide(side) || preferred?.team || randomInt(2)+1
    }
    if (this.riders.size>=CAPACITY) {
      // Preserve seat health before honoring a preferred color. If the
      // requested paint belongs to a human, use the vacated bot's color.
      const eligible=this.objective ? bots.filter(p=>p.team===side) : bots
      const replaced=bots.find(p=>p.substitute) || (eligible.includes(preferred) && preferred) || eligible[0] || bots[0]
      if (!replaced) return null
      this.leave(replaced)
    }
    const p = this.join(name,color,false,model,kit,side)
    if (this.ranked && this.humans===1) this.duelEnd=this.tick+30*this.hz
    this.populate()
    return p
  }
  populate() {
    const target=CAPACITY
    const taken = new Set()
    for (const p of this.riders.values()) if (p.bot) {
      if (this.riders.size>target) this.leave(p)
      else taken.add(p.name)
    }
    for (let i=0; i<NAMES.length && this.riders.size<target; ++i)
      if (!taken.has(NAMES[i])) this.join(NAMES[i], (i*5+2)%6, true, i%4, (i+Math.floor(i/4))%4)
    if (this.ranked && this.humans) this.match()
    if (this.objective) this.balanceBots()
  }
  setupObjective() {
    this.objective=null
    if (!TEAM_MODES.includes(this.mode)) return
    const zone=(label,team=0)=>({label,x:0,z:0,radius:0,team,attacker:0,progress:0,contested:false})
    const zones=this.mode==='ctf' ? [zone('A',1),zone('B',2)] :
      this.mode==='frontline' ? [zone('A'),zone('B'),zone('C')] : this.mode==='hardpoint' ? [zone('H')] : []
    const flags=this.mode==='ctf' ? [1,2].map(team=>({team,carrier:0,x:0,z:0})) : []
    this.objective={scores:[0,0],lives:[TEAM_LIVES,TEAM_LIVES],zones,flags,front:0}
    this.positionZones()
  }
  positionZones() {
    const o=this.objective
    for (let i=0;i<o.zones.length;i++) {
      const z=o.zones[i]
      z.radius=Math.round(this.size*(this.mode==='hardpoint' ? .24 : this.mode==='ctf' ? .14 : .17))
      if (this.mode==='ctf') {
        z.x=Math.round((i ? .68 : -.68)*this.size)
        if (!o.flags[i].carrier) o.flags[i].x=z.x
      } else if (this.mode==='frontline') {
        z.x=o.front
        z.z=Math.round((i-1)*.51*this.size)
      }
    }
  }
  balanceBots() {
    const bots=[[],[]]
    let balance=0
    for (const p of this.riders.values()) {
      balance+=p.team===1 ? 1 : -1
      if (p.bot) bots[p.team-1].push(p)
    }
    while (Math.abs(balance)>1) {
      const p=bots[balance>0 ? 0 : 1].pop()
      if (!p) break
      // Start with a fresh identity. A lingering trail from the previous
      // side cannot grant this pilot a point after switching allegiance.
      this.leave(p)
      this.join(p.name,p.color,true,p.model,p.kit,3-p.team)
      balance+=p.team===1 ? -2 : 2
    }
  }
  drop(p) {
    if (!this.objective) return
    for (const flag of this.objective.flags) if (flag.carrier===p.id) {
      const home=this.objective.zones[flag.team-1]
      flag.carrier=0; flag.x=home.x; flag.z=home.z
    }
  }
  updateObjective() {
    const o=this.objective
    this.positionZones()
    const inside=(p,z)=>(p.x-z.x)**2+(p.z-z.z)**2<=z.radius**2
    if (this.mode==='ctf') {
      for (const flag of o.flags) {
        const carrier=this.riders.get(flag.carrier)
        const base=o.zones[flag.team-1], destination=o.zones[2-flag.team]
        if (carrier) {
          flag.x=carrier.x; flag.z=carrier.z
          if (inside(carrier,destination) && !o.flags[2-flag.team].carrier) {
            o.scores[carrier.team-1]++
            this.drop(carrier)
          }
        } else {
          let closest=Infinity
          for (const p of this.riders.values()) if (p.team!==flag.team && this.alive(p) && this.tick>p.shieldEnd && inside(p,base)) {
            const dist=(p.x-base.x)**2+(p.z-base.z)**2
            if (dist<closest) { closest=dist; flag.carrier=p.id; flag.x=p.x; flag.z=p.z }
          }
        }
      }
      return
    }
    const held=[0,0]
    for (const zone of o.zones) {
      let occupant=0
      for (const p of this.riders.values()) {
        if (!this.alive(p) || this.tick<=p.shieldEnd || !inside(p,zone)) continue
        if (occupant && occupant!==p.team) { occupant=3; break }
        occupant=p.team
      }
      zone.contested=occupant===3
      if (zone.contested) continue
      if (occupant && occupant!==zone.team) {
        if (zone.attacker!==occupant) zone.progress=0
        zone.attacker=occupant
        zone.progress+=1/(this.hz*2)
        if (zone.progress>=1-1e-9) {
          zone.team=occupant; zone.progress=0; zone.attacker=0
        }
      } else {
        zone.progress=Math.max(0,zone.progress-1/(this.hz*2))
        if (!zone.progress) zone.attacker=0
      }
      if (zone.team && !zone.attacker && (this.roundEnd-this.tick)%this.hz===0) {
        o.scores[zone.team-1]++
        held[zone.team-1]++
      }
    }
    const pressure=held[0]>=2 || held[1]>=2 ? held[0]-held[1] : 0
    if (this.mode==='frontline' && pressure) {
      o.front+=pressure*Math.max(1,Math.round(this.size/128))
      if (Math.abs(o.front)>.65*this.size) {
        o.scores[o.front>0?0:1]+=15
        o.front=0
        for (const z of o.zones) { z.team=z.attacker=z.progress=0 }
      }
      this.positionZones()
    }
  }
  // Pair neighboring ratings. An arriving human can replace a bot, without
  // disturbing two humans already in a duel. A partial pairing starts at zero
  // for BOTH players and is never rated with less than five seconds together.
  match(fresh=false) {
    const available=[], bots=[], pairs=new Map()
    for (const p of this.riders.values()) {
      if (!p.lives) continue
      const q=this.riders.get(p.rivalId)
      if (p.bot) bots.push(p)
      else if (!fresh && q?.lives && !q.bot && q.rivalId===p.id) pairs.set(p.id,q.id)
      else available.push(p)
    }
    available.sort((a,b)=>a.rating-b.rating || a.id-b.id)
    for (let i=0;i<available.length;i+=2) {
      const a=available[i],b=available[i+1] || bots[0]
      if (b) { pairs.set(a.id,b.id); pairs.set(b.id,a.id) }
    }
    for (const p of this.riders.values()) {
      const rival=pairs.get(p.id) || 0
      if (!fresh && rival===p.rivalId) continue
      p.rivalId=rival
      p.duel=p.duelDeaths=0
      p.pairedAt=this.tick
      this.dirty.add(p)
    }
  }
  finishDuels() {
    for (const a of this.riders.values()) {
      const b=this.riders.get(a.rivalId)
      if (!a.lives || !b?.lives || a.id>b.id || b.rivalId!==a.id || this.tick-a.pairedAt<5*this.hz) continue
      const outcome=Math.sign(a.duel-b.duel || b.duelDeaths-a.duelDeaths)
      const expected=1/(1+10**((b.rating-a.rating)/400))
      const k=a.bot || b.bot ? 12 : 32
      const delta=Math.round(k*((outcome+1)/2-expected))
      for (const p of [a,b]) {
        const other=p===a ? b : a
        const result=p===a ? outcome : -outcome
        const change=p===a ? delta : -delta
        p.rating+=change
        if (result>0) p.wins++
        if (!p.bot) this.changes.events.push({type:'duel',id:p.id,result:result>0?'win':result<0?'loss':'draw',
          change,opponent:other.name,score:p.duel,otherScore:other.duel})
      }
    }
    this.duelEnd=this.tick+30*this.hz
    this.match(true)
  }
  leave(p) {
    if (!this.riders.delete(p.id)) return
    this.drop(p)
    this.clearTrail(p)
    if (!this.objective) this.vacancies.push({lives:p.lives,respawnTick:p.respawnTick,human:!p.bot})
    if (!p.bot) this.humans--
    this.dirty.delete(p)
    this.changes.remove.push(p.id)
  }
  spawn(p) {
    // Select a clear runway extending beyond protection. Face into the arena
    // near an edge so a rider can orient before needing to steer.
    const shield=Math.round(this.hz*p.stats.shield)
    let best=-Infinity
    for (let i=0; i<48; ++i) {
      const x = this.objective ? (p.team===1 ? -1 : 1)*Math.round((.5+.38*Math.random())*this.size) :
        randomInt(2*this.size-32) - this.size + 16
      const z = randomInt(2*this.size-32) - this.size + 16
      let dir = this.objective ? (p.team===1 ? 1 : 3) : randomInt(4)
      if (x * DX[dir] + z * DZ[dir] > this.size - 135) dir = (dir + 2) % 4
      const sx=x+DX[dir]*shield, sz=z+DZ[dir]*shield
      if (Math.abs(sx)>=this.size-8 || Math.abs(sz)>=this.size-8) continue
      const ahead=this.ray(sx,sz,dir,this.hz+16,p.id)
      const side=Math.max(this.ray(sx,sz,(dir+1)%4,16,p.id),this.ray(sx,sz,(dir+3)%4,16,p.id))
      let score=ahead*2+side
      if (this.owners[this.index(sx,sz)]) score-=60
      for (const q of this.riders.values()) if(q!==p && this.alive(q) &&
        ((q.x-x)**2+(q.z-z)**2<25**2 || (q.x-sx)**2+(q.z-sz)**2<12**2)) score-=50
      if (score>best) {best=score;p.x=x;p.z=z;p.dir=dir}
      if (score>=2*this.hz+16) break
    }
    if (!Number.isFinite(best)) { p.x=0;p.z=0;p.dir=0 }
    p.respawnTick=0
    p.shieldEnd = this.tick + shield
    p.t0 = p.shieldEnd
    p.x0 = p.x
    p.z0 = p.z
    p.boostEnd = 0
    p.ready = this.tick
    p.lastTurn = -999
    if (p.queue.length) p.ack = p.queue[p.queue.length-1][1]
    p.queue.length = 0
    p.streak = 0
    p.crash = false
    this.dirty.add(p)
  }
  ray(x,z,d,limit,own=0) {
    const dx = DX[d], dz = DZ[d]
    let key = this.index(x,z)
    const inc = dx + this.width * dz
    for (let n=1; n<=limit; ++n) {
      x += dx; z += dz; key += inc
      if (Math.abs(x)>=this.size || Math.abs(z)>=this.size || (this.owners[key] && this.owners[key]!==own)) return n - 1
    }
    return limit
  }
  driveBot(p) {
    if (this.tick<p.shieldEnd-5 || (this.tick + p.id) % this.pace.botStep !== 0) return
    const gap = this.ray(p.x,p.z,p.dir,70,p.id)
    if (this.objective?.zones.length && gap>12 && Math.random()<.42) {
      const o=this.objective
      const goal=this.mode==='ctf' ? o.zones[o.flags[2-p.team].carrier===p.id ? p.team-1 : 2-p.team] :
        o.zones[p.id%o.zones.length]
      const x=goal.x-p.x,z=goal.z-p.z
      const fwd=x*DX[p.dir]+z*DZ[p.dir], cross=x*DX[(p.dir+1)%4]+z*DZ[(p.dir+1)%4]
      if (fwd<goal.radius*.4 && (Math.abs(cross)>goal.radius*.38 || fwd<0)) {
        const turn=cross>0 ? 1 : -1
        if (this.ray(p.x,p.z,(p.dir+turn+4)%4,14,p.id)>10) { this.command(p,turn); return }
      }
    }
    if (this.mode==='easy' && gap<9 && Math.random()<.22) return
    if (gap > (this.tick < p.boostEnd ? 18 : 10) && Math.random() > .047) {
      if (this.mode!=='easy' && gap > 64 && this.tick >= p.ready && Math.random() < .016) this.command(p,2)
      return
    }
    // Probe the open corridor on each side. Random deviations avoid endless
    // synchronized circuits, but never intentionally enter a blocked turn.
    const left = this.ray(p.x,p.z,(p.dir+3)%4,68,p.id)
    const right = this.ray(p.x,p.z,(p.dir+1)%4,68,p.id)
    if (Math.max(left,right) < Math.min(gap,8)) return
    const choice = left > 8 && right > 8 ? left + randomInt(24) > right + randomInt(24) : left > right
    this.command(p,choice ? -1 : 1)
  }
  command(p,action,seq=0) {
    if (p.queue.length >= 4 || ![-1,1,2].includes(action)) return false
    // A late input from the preceding life is valid traffic but must never
    // leak across a countdown into the next bike's steering queue.
    if (this.result || !this.alive(p)) {p.ack=seq;this.dirty.add(p);return true}
    p.queue.push([action,seq])
    return true
  }
  seal(p) {
    if (this.tick <= p.t0 || (p.x0===p.x && p.z0===p.z)) return
    const line = [p.id,p.color,p.t0,this.tick,p.x0,p.z0,p.x,p.z]
    this.history.push(line)
    this.changes.lines.push(line)
  }
  prepare(p) {
    if (p.bot) this.driveBot(p)
    let change = this.tick===p.boostEnd
    if (p.queue.length && (this.tick - p.lastTurn >= (this.mode==='easy' ? 2 : TURN_DELAY) || p.queue[0][0] === 2)) {
      const [action,seq] = p.queue.shift()
      p.ack = seq
      this.dirty.add(p)
      if (action === 2) {
        if (p.ready <= this.tick) {
          p.boostEnd = this.tick + Math.round(this.hz*p.stats.boost)
          p.ready = this.tick + Math.round(this.hz*p.stats.recharge)
          change = true
        }
      } else {
        p.dir = (p.dir + action + 4) % 4
        p.lastTurn = this.tick
        change = true
      }
    }
    if (change) {
      this.seal(p)
      p.x0 = p.x; p.z0 = p.z; p.t0 = Math.max(this.tick,p.shieldEnd)
      this.dirty.add(p)
    }
    p.ghost = this.tick < p.shieldEnd
    p.steps = this.tick < p.boostEnd ? 2 : 1
    p.crash = false
  }
  move(substep) {
    this.targets.clear()
    for (const p of this.running) {
      if (p.crash || p.steps <= substep) continue
      const x = p.x + DX[p.dir], z = p.z + DZ[p.dir]
      p.nx = x; p.nz = z; p.killer = 0
      if (Math.abs(x)>=this.size || Math.abs(z)>=this.size) { p.crash=true; continue }
      if (p.ghost) continue
      const key = this.index(x,z)
      if (this.owners[key] && this.owners[key]!==p.id) {
        p.crash=true
        p.killer=this.owners[key]
      } else {
        // Resolve simultaneous arrivals before committing any moves. No first
        // mover advantage. Head-on ties award no KO to either rider.
        const other = this.targets.get(key)
        if (other) p.crash = other.crash = true
        else this.targets.set(key,p)
      }
    }
    for (const p of this.running) {
      if (p.crash || p.steps <= substep) continue
      p.x=p.nx; p.z=p.nz
      if (!p.ghost) {
        const key = this.index(p.x,p.z)
        // The shield can end on another wall. Begin on the first free
        // cell instead of rendering two differently owned lines on one cell.
        if (!p.cells.length || this.owners[key]===p.id) {
          if (p.cells.length) this.clearTrail(p)
          p.x0=p.x;p.z0=p.z
          p.t0=this.tick+(substep+1)/p.steps
          this.dirty.add(p)
        }
        // The intersection is the new trail's first solid cell too.
        this.owners[key]=p.id
        p.cells.push(key)
      }
    }
  }
  freeze(p,erase=false) {
    if (erase) this.clearTrail(p)
    else if (this.alive(p)) this.seal(p)
    p.x0=p.x;p.z0=p.z;p.t0=this.tick
    p.boostEnd=p.shieldEnd=0
    if(p.queue.length) p.ack=p.queue[p.queue.length-1][1]
    p.queue.length=0
    this.dirty.add(p)
  }
  step() {
    if (this.result) {
      if (++this.tick>=this.restartAt) this.resetRound()
      return
    }
    this.running.length = 0
    let boost = false
    for (const p of this.riders.values()) {
      if (!this.alive(p)) continue
      this.prepare(p)
      if (!p.ghost && !p.cells.length) {
        // Include the start of the first visible line, never the shielded run.
        const key=this.index(p.x,p.z)
        if (!this.owners[key]) { this.owners[key]=p.id; p.cells.push(key) }
      }
      this.running.push(p)
      if (p.steps===2) boost=true
    }
    this.move(0)
    if (boost) {
      // Simultaneous collisions resolve together. A rider who died during
      // the first metre must not block the next metre of another bike's boost.
      for (const p of this.running) if (p.crash) this.clearTrail(p)
      this.move(1)
    }
    ++this.tick
    for (const p of this.running) if (p.crash) {
      this.freeze(p,true)
      this.drop(p)
      const source = this.riders.get(p.killer)
      const killer = p.team && source?.team===p.team ? null : source
      if (killer) {
        killer.kos++
        if (this.mode==='war') this.objective.scores[killer.team-1]++
        if (killer.rivalId && killer.lives) killer.duel += killer.rivalId===p.id ? 3 : 2
        if (!killer.crash) killer.streak++
        this.dirty.add(killer)
      }
      p.deaths++
      p.streak=0
      if (p.team) {
        const pool=this.objective.lives
        pool[p.team-1]=Math.max(0,pool[p.team-1]-1)
      } else p.lives=Math.max(0,p.lives-1)
      p.respawnTick=p.lives ? this.tick+RESPAWN*this.hz : 0
      if (p.rivalId) p.duelDeaths++
      this.changes.events.push({type:'crash',id:p.id,x:p.nx,z:p.nz,color:p.color,
        name:p.name,killer:killer?.id || 0,killerName:killer?.name || ''})
    }
    let remaining=0
    for (const p of this.riders.values()) {
      if (p.team) {
        const lives=this.objective.lives[p.team-1]
        if (!lives && this.alive(p)) this.freeze(p,true)
        p.lives=lives
        if (!lives) p.respawnTick=0
      }
      if (p.lives) remaining++
      if (p.respawnTick && this.tick>=p.respawnTick) this.spawn(p)
      // Anchor the first visible segment precisely where the shield ended.
      // A join snapshot at this tick must never draw the protected path.
      if (this.alive(p) && this.tick===p.shieldEnd) {
        p.x0=p.x;p.z0=p.z;p.t0=this.tick
        this.dirty.add(p)
      }
    }
    if (this.objective) this.updateObjective()
    if (this.ranked) {
      if (this.tick>=this.duelEnd) this.finishDuels()
      else if (this.running.some(p=>p.crash && !p.lives)) this.match()
    }
    const knockout=this.objective ? this.objective.lives.includes(0) : this.riders.size>1 && remaining<=1
    if (knockout || this.tick>=this.roundEnd) this.finishHeat()
  }
  finishHeat() {
    if (this.result) return
    if (this.objective) {
      const {scores,lives}=this.objective
      const [a,b]=lives.includes(0) ? lives : scores
      const team=a===b ? 0 : a>b ? 1 : 2
      this.result={type:'winner',team,id:0,name:team?'Team '+team:'Draw',
        kos:team?scores[team-1]:scores[0],scores:scores.slice()}
    } else {
      const active=[...this.riders.values()].filter(p=>p.lives>0)
      active.sort((a,b)=>b.lives-a.lives || b.kos-a.kos)
      const [p,q]=active
      this.result=!p || (q && p.lives===q.lives && p.kos===q.kos) ?
        {type:'winner',id:0,team:0,name:'Draw',kos:p?.kos||0} :
        {type:'winner',id:p.id,name:p.name,color:p.color,kos:p.kos}
    }
    for(const p of this.riders.values()) this.freeze(p)
    this.restartAt=this.tick+BREAK*this.hz
    this.changes.events.push(this.result)
  }
  resetRound() {
    this.result=null
    this.restartAt=0
    this.roundEnd=this.tick+HEAT*this.hz
    this.history=[]
    this.changes.lines=[]
    this.owners.fill(0)
    this.vacancies.length=0
    this.setupObjective()
    for (const p of this.riders.values()) {
      p.kos=p.deaths=0
      p.lives=p.team?TEAM_LIVES:LIVES
      p.cells.length=0
      p.substitute=false
      this.spawn(p)
    }
    if(this.ranked) {
      this.duelEnd=this.tick+30*this.hz
      this.match(true)
    }
  }
  packet(id=0) {
    const {tick,size,roundEnd,duelEnd,objective,result,restartAt}=this
    const lives={}
    for(const p of this.riders.values()) lives[p.id]=[p.lives,p.respawnTick]
    const base={tick,size,roundEnd,duelEnd,objective,result,restartAt,lives}
    if(id) {
      const all=[...this.riders.values()]
      return {...base,id,add:all.map(identity),remove:[],moves:all.map(motion),lines:this.history.slice(),events:[],clears:[]}
    }
    const d={...base,...this.changes,moves:Array.from(this.dirty,motion)}
    this.dirty.clear()
    this.changes=fresh()
    return d
  }
  status() {
    return {mode:this.mode,speed:this.hz,humans:this.humans,bots:this.riders.size-this.humans,capacity:CAPACITY,
      remaining:this.result?0:Math.max(0,Math.ceil((this.roundEnd-this.tick)/this.hz)),size:this.size}
  }
}
