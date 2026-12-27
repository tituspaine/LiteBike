import {isGround} from './ground.js'
import {balanceSkills,bandHint,waitForLane} from './sparring.js'
import {dx,dz,wrap,turnRate,bearing,coord,bridge,seekDelta} from './heading.js'
import { Combat,choice,gun } from './combat.js'
import {MAPS,beginMatch,stepPregame,castVote,removeVoter,matchPacket} from './prematch.js'

// The Durable Object and offline practice use the same continuous positions.
// Sweep every metre of travel, including both metres during a boost.
export const HZ = 30, SPEED = 30, BOOST_SPEED = 60, BOOST_TIME = 1.65, RECHARGE = 5
export const SHIELD = 1.5, HEAT = 180, MIN_SIZE = 110, MAX_SIZE = MIN_SIZE, CAPACITY = 6
export const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0]
export const RESPAWN = 3, LIVES = 4, TEAM_LIVES = 12, BREAK = 5, PODIUM = 12
export const SOLO_TARGET = 5, TEAM_TARGET = 8
export const MIN_RIDERS = CAPACITY, TURN_DELAY = 3
// One board cell per tick keeps collision rules identical at every pace.
// Trails last until their owner crashes, crosses them, leaves or the heat ends.
export const TEAM_MODES=['hardpoint','ctf','frontline','war','outpost','strike','snipers','relay']
const teamPace={hz:HZ,shield:SHIELD,boost:BOOST_TIME,recharge:RECHARGE,turnMs:105,botStep:4}
export const MODES = {
  hardpoint:teamPace,ctf:teamPace,frontline:teamPace,war:teamPace,
  ranked:{hz:HZ,shield:SHIELD,boost:BOOST_TIME,recharge:RECHARGE,turnMs:105,botStep:4},
  easy:{hz:20,shield:1.9,boost:2,recharge:5,turnMs:105,botStep:7},
  multiplayer:{hz:HZ,shield:SHIELD,boost:BOOST_TIME,recharge:RECHARGE,turnMs:105,botStep:4},
  fast:{hz:43,shield:1.45,boost:1.4,recharge:4.5,turnMs:82,botStep:4},
  hyper:{hz:57,shield:1.3,boost:1.15,recharge:4,turnMs:64,botStep:3}
}
export function modeOf(value) { return typeof value==='string' && (Object.hasOwn(MODES,value)||isGround(value)) ? value : 'multiplayer' }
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
  const base=MODES[modeOf(mode)]||teamPace, id=mode==='ranked' ? 0 : cleanModel(model)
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
const identity = p => [p.id,p.name,p.color,+p.bot,p.model,p.kit,p.team,p.weapon,p.tuning,...(p.skill?[p.skill]:[])]
function byMerit(a,b) {
  return b.matchKos-a.matchKos || a.matchDeaths-b.matchDeaths || b.roundWins-a.roundWins || a.id-b.id
}
function standing(p) {
  const {id,name,color,model,kit,team,kos,deaths,streak,matchKos,matchDeaths,roundWins}=p
  return {id,name,color,model,kit,team,kos,deaths,streak,matchKos,matchDeaths,roundWins,points:matchKos,...(p.skill?{skill:p.skill}:{})}
}
function motion(p) {
  const m=[p.id,coord(p.x),coord(p.z),p.dir,p.t0,coord(p.x0),coord(p.z0),p.shieldEnd,p.boostEnd,p.ready,p.kos,p.deaths,p.streak,p.ack]
  if (p.rating!==undefined) m.push(p.rating,p.duel,p.duelDeaths,p.rivalId,p.wins)
  m.push(p.matchKos,p.matchDeaths,p.roundWins,p.fireReady,p.blockReady,p.steerSeq,p.fireSeq,p.steer)
  // Optional trailing fields preserve existing acknowledgement offsets.
  if(p.heading!=null||p.boostSeq)m.push(p.heading??null)
  if(p.boostSeq)m.push(p.boostSeq)
  if(p.boostSeq&&p.holdActive)m.push(1)
  return m
}
function fresh() { return {add:[],remove:[],lines:[],events:[],clears:[]} }

export class World {
  constructor(mode,options={}) {
    this.capacity=[2,4,6].includes(options.capacity)?options.capacity:CAPACITY
    this.private=options.private===true
    this.botRank=options.botRank
    this.withPregame=options.pregame===true
    this.fixedMap=Number.isInteger(options.map)&&MAPS[options.map]?options.map:null
    this.map=this.pregame=null
    this.obstacles=[]
    this.mode=modeOf(mode)
    this.pace=MODES[this.mode]||teamPace
    this.hz=this.pace.hz
    this.tick = 0
    // One deadline for every round in the match, including its breaks.
    this.roundEnd = HEAT * this.hz
    this.round=1
    this.roundWins=[0,0]
    this.matchKills=[0,0]
    this.pastScores=[0,0]
    this.teamKills=[0,0]
    this.tape=[]
    this.combat=new Combat()
    this.ranked = this.mode==='ranked'
    this.duelEnd = this.ranked ? 30*this.hz : 0
    this.nextId = 1
    this.riders = new Map()
    this.humans = 0
    this.history = []
    this.changes = fresh()
    this.dirty = new Set()
    this.targets = new Map()
    this.sweeps=new Set()
    this.running = []
    this.result=null
    this.restartAt=0
    this.vacancies=[]
    this.size=MIN_SIZE-15*((CAPACITY-this.capacity)/2)
    this.width=2*this.size+1
    this.owners=new Int32Array(this.width*this.width)
    this.blocked=new Uint8Array(this.owners.length)
    beginMatch(this)
    this.setupObjective()
  }
  vote(p,id) {return castVote(this,p,id)}
  updateSeat(p){
    this.changes.add.push(identity(p))
    this.dirty.add(p)
  }
  index(x,z) { return (Math.round(z)+this.size)*this.width+Math.round(x)+this.size }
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
  join(name,color,bot=false,model=0,kit=0,side=0,weapon=0,tuning=0) {
    if (this.riders.size >= this.capacity) return null
    const id = this.nextId++
    const alias = name == null ? 'Pilot-'+String(id).padStart(3,'0') : cleanName(name)
    // Reserve paint for the seat even while waiting to respawn. Never
    // recolor an existing rider or split a live wall between two colors.
    const used=new Set(Array.from(this.riders.values(),q=>q.color))
    color=cleanColor(color)
    while(used.has(color)) color=(color+1)%6
    const p = {id,name:alias,color,bot,model:cleanModel(model),kit:cleanStyle(kit),
      weapon:bot ? id%3 : choice(weapon),tuning:this.ranked ? 0 : choice(tuning),
      fireReady:0,blockReady:0,steer:0,steerSeq:0,fireSeq:0,matchKos:0,matchDeaths:0,roundWins:0,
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
  addHuman(name,color,model=0,kit=0,side=0,weapon=0,tuning=0,band=0) {
    if (this.humans >= this.capacity) return null
    const bots=[...this.riders.values()].filter(p=>p.bot&&!p.reserved)
    const preferred=bots.find(p=>p.color===cleanColor(color))
    if (this.objective) {
      let balance=0,occupied=0
      // A reconnecting pilot still owns a place on this team. Its stand-in
      // can neither lose the seat to a new player nor skew side assignment.
      for (const q of this.riders.values()) if (!q.bot || q.reserved) {
        balance+=q.team===1 ? 1 : -1
        occupied++
      }
      const requested=cleanSide(side)
      const seats=requested===1 ? occupied+balance : occupied-balance
      side=this.private && requested && seats<this.capacity ? requested :
        balance>0 ? 2 : balance<0 ? 1 : requested || preferred?.team || randomInt(2)+1
    }
    if (this.riders.size>=this.capacity) {
      // Preserve seat health before honoring a preferred color. If the
      // requested paint belongs to a human, use the vacated bot's color.
      const eligible=this.objective ? bots.filter(p=>p.team===side) : bots
      const replaced=bots.find(p=>p.substitute) || (eligible.includes(preferred) && preferred) || eligible[0] || bots[0]
      if (!replaced) return null
      this.leave(replaced)
    }
    const p = this.join(name,color,false,model,kit,side,weapon,tuning)
    p.botBand=bandHint(band)
    if (this.ranked && this.humans===1) this.duelEnd=this.tick+30*this.hz
    this.populate()
    return p
  }
  populate() {
    const target=this.capacity
    const taken = new Set()
    for (const p of this.riders.values()) if (p.bot) {
      if (this.riders.size>target) this.leave(p)
      else taken.add(p.name)
    }
    for (let i=0; i<NAMES.length && this.riders.size<target; ++i)
      if (!taken.has(NAMES[i])) this.join(NAMES[i], (i*5+2)%6, true, i%4, (i+Math.floor(i/4))%4)
    if (this.ranked && this.humans) this.match()
    if (this.objective) this.balanceBots()
    balanceSkills(this)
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
      if (p.bot&&!p.reserved) bots[p.team-1].push(p)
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
    this.combat.expire(this.tick,p.id)
    removeVoter(this,p)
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
      if (x * DX[dir] + z * DZ[dir] > 0) dir = (dir + 2) % 4
      const sx=x+DX[dir]*shield, sz=z+DZ[dir]*shield
      if (Math.abs(sx)>=this.size-8 || Math.abs(sz)>=this.size-8) continue
      // Shields ignore trails but never pass through structural cover.
      if(this.obstacles.length){
        const step=DX[dir]+this.width*DZ[dir]
        let i=0,key=this.index(x,z)
        while(i<=shield&&!this.blocked[key]){i++;key+=step}
        if(i<=shield)continue
      }
      const ahead=this.ray(sx,sz,dir,this.hz+16,p.id)
      const side=Math.max(this.ray(sx,sz,(dir+1)%4,16,p.id),this.ray(sx,sz,(dir+3)%4,16,p.id))
      let score=ahead*2+side
      if (this.owners[this.index(sx,sz)] || this.combat?.cells.has(this.index(sx,sz))) score-=60
      for (const q of this.riders.values()) if(q!==p && this.alive(q) &&
        ((q.x-x)**2+(q.z-z)**2<25**2 || (q.x-sx)**2+(q.z-sz)**2<12**2)) score-=50
      if (score>best) {best=score;p.x=x;p.z=z;p.dir=dir}
      if (score>=2*this.hz+16) break
    }
    if (!Number.isFinite(best)) { p.x=(p.team===2?1:-1)*Math.floor(.86*this.size);p.z=0;p.dir=p.team===2?3:1 }
    p.respawnTick=0
    p.shieldEnd = (this.pregame?this.startAt:this.tick) + shield
    p.t0 = p.shieldEnd
    p.x0 = p.x
    p.z0 = p.z
    p.boostEnd = 0
    p.holdActive=false;p.holdIntent=null
    p.ready = this.tick
    p.lastTurn = -999
    p.hunt=0
    p.steer=0;p.aim=p.nextAim=p.heading=null
    if (p.queue.length) p.ack = p.queue[p.queue.length-1][1]
    p.queue.length = 0
    p.streak = 0
    p.crash = false
    this.dirty.add(p)
  }
  teammate(p,id) {
    return !!(id && p?.team && id!==p.id && this.riders.get(id)?.team===p.team)
  }
  sweep(p,t) {
    if (p.cells.length) this.clearTrail(p)
    p.x0=p.x;p.z0=p.z;p.t0=t
    this.dirty.add(p)
  }
  ray(x,z,d,limit,own=0) {
    const vx=dx(d),vz=dz(d)
    const rider=this.riders.get(own)
    for (let n=1; n<=limit; ++n) {
      x+=vx;z+=vz
      const key=this.index(x,z)
      if (Math.abs(x)>=this.size || Math.abs(z)>=this.size || this.blocked[key]) return n-1
      const block=this.combat.cells.size && this.combat.cells.get(key), trail=this.owners[key]
      if ((block && !this.teammate(rider,block)) || (trail && trail!==own && !this.teammate(rider,trail))) return n-1
    }
    return limit
  }
  // Test the actual bend, including diagonal cells and the second metre
  // during boost. A straight ray out of the side of the bike can miss a
  // post on the arc, or reject an exit that opens up by the end of it.
  botClearance(p,heading,ticks) {
    let {x,z,dir}=p
    const blocked=(key,ghost)=>{
      if(this.blocked[key])return true
      if(ghost)return false
      const wall=this.owners[key],block=this.combat.cells.size&&this.combat.cells.get(key)
      return (wall&&wall!==p.id&&!this.teammate(p,wall))||(block&&!this.teammate(p,block))
    }
    for(let t=0;t<ticks;t++){
      if(heading!=null&&dir!==heading)
        dir=wrap(Math.round((dir+seekDelta(dir,heading,this.hz))*1e6)/1e6)
      const vx=dx(dir),vz=dz(dir),ghost=this.tick+t<p.shieldEnd
      for(let steps=this.tick+t<p.boostEnd?2:1;steps;steps--){
        const nx=x+vx,nz=z+vz
        if(Math.abs(nx)>=this.size||Math.abs(nz)>=this.size)return t
        const middle=bridge(this,x,z,nx,nz)
        if(blocked(this.index(nx,nz),ghost)||middle>=0&&blocked(middle,ghost))return t
        x=nx;z=nz
      }
    }
    return ticks
  }
  driveBot(p) {
    if (this.tick<p.shieldEnd-5 || this.tick<p.nextThink) return
    // React on a human-scale cadence, not to every simulation tick. Slight
    // differences in timing and preferred cutting distances prevent convoys.
    const easy=this.mode==='easy', hz=this.hz
    const novice=p.skill==='novice',regular=p.skill==='regular'
    const think=(easy ? .35 : hz>32 ? .14 : .185)*(novice?1.65:regular?1.22:1)
    p.nextThink=this.tick+Math.max(3,Math.round(hz*think*(.8+Math.random()*.55)))
    // Leave room to finish a bend even if the next decision is late.
    // Hold a chosen heading across decisions unless that route closes.
    const radiusTicks=Math.ceil(2/(Math.PI*turnRate(hz)))
    const safe=radiusTicks+Math.max(p.nextThink-this.tick,Math.ceil(hz*think*(novice?1:regular?1.2:1.4)))
    const gap=this.botClearance(p,p.heading,safe+1)
    const bend=delta=>wrap(Math.round((p.dir+delta)*1000)/1000)
    if (gap<=safe) {
      const left=bend(-1),right=bend(1)
      const a=this.botClearance(p,left,2*safe),b=this.botClearance(p,right,2*safe)
      if(Math.max(a,b)>gap)this.command(p,[7,a===b?(p.id%2?left:right):a>b?left:right])
      else if(p.heading!=null&&this.botClearance(p,null,safe+1)>gap)this.command(p,[5,0])
      return
    }

    const o=this.objective
    let target=null,best=Infinity
    for (const q of this.riders.values()) {
      if (q===p || p.team && q.team===p.team || !this.alive(q) || this.tick<q.shieldEnd) continue
      const x=q.x-p.x,z=q.z-p.z
      const distance=Math.abs(x)+Math.abs(z)
      if(!q.bot&&p.rivalId!==q.id&&o?.flags[p.team-1]?.carrier!==q.id){
        // Give a new rider time to steer out of spawn before a bot
        // cuts across the lane. Normal hits and trail rules still apply.
        if(this.botLevel===0&&q.shieldEnd>0&&this.tick<q.shieldEnd+1.6*hz)continue
        if(waitForLane(this,p,q))continue
        // New riders should be able to break a chase by doubling back.
        // Lower tiers lose distant targets outside their forward view.
        if((novice||regular)&&distance>(novice?40:75)&&x*dx(p.dir)+z*dz(p.dir)<0)continue
      }
      // An approaching rider or a carrier is a better cutting opportunity
      // than a closer bike already moving away from us.
      const away=x*dx(q.dir)+z*dz(q.dir)
      const goal=o?.flags[p.team-1]?.carrier===q.id || p.rivalId===q.id
      const cost=(distance+.5*away)*(goal ? .48 : q.id===p.hunt ? .78 : 1)
      if (cost<best) {best=cost;target=q}
    }
    if (target && this.tick>=p.shieldEnd && (target.bot || this.tick>target.shieldEnd+hz)) {
      const ox=target.x-p.x,oz=target.z-p.z
      const fwd=ox*dx(p.dir)+oz*dz(p.dir), side=Math.abs(ox*dz(p.dir)-oz*dx(p.dir))
      const g=gun(p.weapon,p.tuning)
      const distance=Math.hypot(ox,oz)
      const aim=bearing(ox,oz)
      const linedUp=fwd>0 && side<1.1
      if (this.tick>=p.fireReady && distance<=g.range*(novice?.6:regular?.85:1) &&
          Math.random()<(easy ? .01 : linedUp ? .075 : .015)*(novice?.38:regular?.7:1) &&
          this.ray(p.x,p.z,aim,Math.floor(distance),p.id)>=distance-2) {
        this.command(p,[6,wrap(aim+(Math.random()-.5)*(novice?.3:easy||regular?.18:.075))])
      }
      if (!novice && this.tick>=p.blockReady && fwd<-12 && fwd>-55 && side<8 && Math.random()<(easy||regular ? .06 : .22)) {
        this.command(p,4)
        return
      }
    }
    let x=0,z=0,radius=3
    const flag=this.mode==='ctf', carrying=flag && o.flags[2-p.team].carrier===p.id
    // Rotate objective runners. Others intercept nearby enemies, especially
    // a flag thief, while the carrier returns directly to base.
    const runner=(p.id+Math.floor(this.tick/(hz*12)))%3!==0
    if (o?.zones.length && (carrying || !target || runner && best>32)) {
      p.hunt=0
      const zone=flag ? o.zones[carrying ? p.team-1 : 2-p.team] : o.zones[p.id%o.zones.length]
      x=zone.x-p.x;z=zone.z-p.z
      radius=zone.radius*.5
    } else if (target) {
      if(p.hunt!==target.id)p.engagedAt=this.tick
      p.hunt=target.id
      x=target.x-p.x;z=target.z-p.z
      const reach=Math.abs(x)+Math.abs(z)
      const lead=novice?0:Math.min(65,Math.round(reach*(regular?.27:.58))+5)
      const ahead=Math.min(lead,this.ray(target.x,target.z,target.dir,lead,target.id))
      x+=dx(target.dir)*ahead;z+=dz(target.dir)*ahead
    } else {
      p.hunt=0
      x=-p.x;z=-p.z
      radius=25
    }
    const forward=x*dx(p.dir)+z*dz(p.dir),cross=x*dx(p.dir+1)+z*dz(p.dir+1)
    if(p.heading!=null)return
    const angle=Math.atan2(cross,forward)*2/Math.PI
    const chase=forward>0&&Math.abs(cross)>6&&Math.random()<.22
    if(chase || forward<radius || Math.abs(cross)>forward*1.8+15 || Math.random()<.045){
      if(Math.abs(cross)>radius*.5||forward<0){
        const turn=bend(Math.max(-1,Math.min(1,angle)))
        if(this.botClearance(p,turn,safe+1)>safe){this.command(p,[7,turn]);return}
      }
    }
    if (!easy && !novice && p.ready<=this.tick && forward>25 &&
        Math.random()<(regular?.08:.17) && this.ray(p.x,p.z,p.dir,72,p.id)>Math.min(64,hz*1.55))
      this.command(p,2)
  }
  command(p,action,seq=0) {
    // Independent latest-value channels prevent rapid fire or high-rate
    // steering samples from slowing a turn or filling the discrete queue.
    if (Array.isArray(action)) {
      const [kind,value]=action
      if(kind===9&&action.length===2&&(value===1||value===0)&&!p.bot){
        if(this.pregame||this.result||!this.alive(p))return true
        p.boostSeq=seq;p.holdIntent=value
        this.dirty.add(p)
        return true
      }
      // A tap contains a bearing and a unique paint slot. Correct a
      // small amount of travel in transit, then trace the ordinary beam.
      // No client ever supplies a hit, damage or a world position.
      if(kind===8 && action.length===2 && Number.isInteger(value) && value>=0 && value<24000){
        let angle=(value%4000)/1000
        for(const q of this.riders.values()){
          if(q===p || q.color!==Math.floor(value/4000) || !this.alive(q))continue
          const x=q.x-p.x,z=q.z-p.z
          if(x*dx(angle)+z*dz(angle)>0 && Math.abs(x*dz(angle)-z*dx(angle))<=6)angle=bearing(x,z)
          break
        }
        return this.command(p,[6,angle],seq)
      }
      if (action.length!==2 || !Number.isFinite(value) || (kind!==5 && kind!==6 && kind!==7)) return false
      if (kind===5 ? Math.abs(value)>1 : value<0 || value>=4) return false
      if (this.pregame || this.result || !this.alive(p)) return true
      if(kind===6){p.nextAim=value;p.fireSeq=seq}
      else{
        p.steer=kind===5?value:0
        p.heading=kind===7?wrap(Math.round(value*1000)/1000):null
        p.steerSeq=seq
      }
      this.dirty.add(p)
      return true
    }
    // The legacy quarter-turn buttons are a human control only.
    if(p.bot&&(action===-1||action===1))return false
    if (p.queue.length >= 4 || ![-1,1,2,3,4].includes(action)) return false
    // A late input from the preceding life is valid traffic but must never
    // leak across a countdown into the next bike's steering queue.
    if (this.pregame || this.result || !this.alive(p)) {p.ack=seq;this.dirty.add(p);return true}
    p.queue.push([action,seq])
    return true
  }
  seal(p) {
    if (this.tick <= p.t0 || (p.x0===p.x && p.z0===p.z)) return
    const line = [p.id,p.color,p.t0,this.tick,coord(p.x0),coord(p.z0),coord(p.x),coord(p.z)]
    this.history.push(line)
    this.changes.lines.push(line)
  }
  startBoost(p,held){
    if(p.ready>this.tick)return false
    p.boostEnd=this.tick+Math.round(this.hz*p.stats.boost)
    p.ready=this.tick+Math.round(this.hz*p.stats.recharge)
    p.holdActive=held
    return true
  }
  prepare(p) {
    if (p.bot) this.driveBot(p)
    p.use=0
    p.aim=p.nextAim
    p.nextAim=null
    p.cause='wall'
    let change = this.tick===p.boostEnd
    if(change)p.holdActive=false
    // Release bypasses the discrete action queue and leaves recharge intact.
    if(p.holdIntent===0&&p.holdActive){
      p.boostEnd=this.tick;p.holdActive=false;change=true
    }else if(p.holdIntent===1&&this.startBoost(p,true))change=true
    p.holdIntent=null
    if (p.queue.length && (this.tick - p.lastTurn >= (this.mode==='easy' ? 2 : TURN_DELAY) || p.queue[0][0] >= 2)) {
      const [action,seq] = p.queue.shift()
      p.ack = seq
      this.dirty.add(p)
      if (action>=3) p.use=action
      else if (action === 2) {
        if(this.startBoost(p,false))change=true
      } else {
        if(p.heading!=null){p.heading=null;p.steer=0}
        p.dir=wrap(p.dir+action)
        p.lastTurn = this.tick
        change = true
      }
    }
    if(p.heading!=null){
      const d=seekDelta(p.dir,p.heading,this.hz)
      p.steer=d/turnRate(this.hz)
      p.dir=wrap(Math.round((p.dir+d)*1e6)/1e6)
      if(p.dir===p.heading){p.heading=null;p.steer=0}
      change=true
    }else if (p.steer) {
      p.dir=wrap(Math.round((p.dir+p.steer*turnRate(this.hz))*1e6)/1e6)
      change=true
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
  touches(p,key,substep) {
    if (this.blocked[key]) return true
    const block=this.combat.cells.size && this.combat.cells.get(key)
    const owner=this.owners[key]
    if (block && !this.teammate(p,block)) {
      p.cause='block'
      p.killer=block===p.id ? 0 : block
    } else if (owner && !this.teammate(p,owner) && owner!==p.id) {
      p.cause='trail'
      p.killer=owner
    } else {
      if (owner===p.id) {
        // A fractional step may still occupy the same cell as the last
        // sample. The local brush footprint isn't a loop crossing.
        const n=p.cells.length
        if (n>3 && key!==p.cells[n-1] && key!==p.cells[n-2] && key!==p.cells[n-3]) p.loop=true
      } else if (owner) {
        if (p.sweep && p.sweep!==owner) p.sweep2=owner
        else p.sweep=owner
      }
      return false
    }
    p.hitAt=substep
    return true
  }
  reserve(p,key) {
    const other=this.targets.get(key)
    if (!other) this.targets.set(key,p)
    else if (!other.crash && this.teammate(p,other.id)) {
      this.sweeps.add(other)
      this.sweeps.add(p)
    } else {
      for (const q of this.running) {
        if (q.arrival===key || q.middle===key) q.crash=true
        if (q===p) break
      }
    }
  }
  move(substep) {
    this.targets.clear()
    this.sweeps.clear()
    for (const p of this.running) {
      p.arrival=p.middle=-1
      p.sweep=p.sweep2=0
      p.loop=false
      if (p.crash || p.steps <= substep) continue
      const x=p.x+dx(p.dir),z=p.z+dz(p.dir)
      p.nx=x;p.nz=z;p.killer=0
      if (Math.abs(x)>=this.size || Math.abs(z)>=this.size) { p.crash=true; continue }
      const key=this.index(x,z)
      const middle=bridge(this,p.x,p.z,x,z)
      if (p.ghost) {
        if (this.blocked[key] || middle>=0 && this.blocked[middle]) p.crash=true
        continue
      }
      if (middle>=0 && this.touches(p,middle,substep) || this.touches(p,key,substep)) {
        p.crash=true
        continue
      }
      // Commit only after checking every swept cell for simultaneous
      // arrivals, including two diagonals that cross between sample points.
      p.arrival=key;p.middle=middle
      if (middle>=0) this.reserve(p,middle)
      this.reserve(p,key)
    }
    // Photograph impacts before a crash or self-clear erases a wall.
    for (const victim of this.running) if (victim.crash && victim.killer && victim.hitAt===substep) {
      const killer=this.riders.get(victim.killer)
      if (killer && (!victim.team || killer.team!==victim.team)) this.highlight(killer,victim,substep)
    }
    for (const p of this.running) {
      if (p.crash || p.steps <= substep) continue
      p.x=p.nx; p.z=p.nz
      if (p.sweep) this.sweeps.add(this.riders.get(p.sweep))
      if (p.sweep2) this.sweeps.add(this.riders.get(p.sweep2))
      if (!p.ghost) {
        if (!p.cells.length || p.loop) {
          this.sweep(p,this.tick+(substep+1)/p.steps)
        } else if (p.middle>=0 && this.owners[p.middle]!==p.id) {
          this.owners[p.middle]=p.id
          p.cells.push(p.middle)
        }
        if (this.owners[p.arrival]!==p.id) {
          this.owners[p.arrival]=p.id
          p.cells.push(p.arrival)
        }
      }
    }
    // Resolve all friendly crossings together. A new brush starts at
    // the ally's own current position, never at the other bike's location.
    for (const q of this.sweeps) if (!q.crash)
      this.sweep(q,this.tick+Math.min(1,(substep+1)/q.steps))
  }
  // Store only 3 seconds of positions at 8 Hz. Each active rider retains
  // one best KO. No video frames, client-authored positions or disk writes.
  sample() {
    if (this.tape.length && Math.floor(this.tick*8/this.hz)===Math.floor((this.tick-1)*8/this.hz)) return
    const riders=[]
    for (const p of this.riders.values()) if (this.alive(p)) riders.push([p.id,coord(p.x),coord(p.z),p.dir])
    this.tape.push({tick:this.tick,riders})
    if (this.tape.length>25) this.tape.shift()
  }
  highlight(killer,victim,substep) {
    const x=victim.nx,z=victim.nz,id=killer.id
    const distance=Math.hypot(killer.x-x,killer.z-z)
    // Favor consecutive KOs, high-speed cuts and close passes.
    const value=50*killer.streak+20*(killer.steps===2)+15*(victim.steps===2)+40/(1+distance*.04)
    if (killer.best && killer.best.value>=value) return
    const hit=this.tick+(substep+1)/victim.steps
    const samples=this.tape.filter(s=>s.tick>=hit-3*this.hz)
    const start=samples[0]?.tick ?? this.tick
    const seconds=t=>(t-start)/this.hz
    const duration=seconds(hit)
    const frames=samples.map(s=>({t:seconds(s.tick),riders:s.riders.filter(r=>this.riders.has(r[0]))}))
    const riders=[],roster=[],trails=[]
    for (const p of this.riders.values()) {
      roster.push([p.id,p.name,p.color,p.model,p.kit,p.team])
      if (!this.alive(p)) continue
      const px=p.steps>substep ? p.nx : p.x, pz=p.steps>substep ? p.nz : p.z
      riders.push([p.id,coord(px),coord(pz),p.dir])
      if (p.cells.length && p.t0<hit)
        trails.push([p.id,p.color,coord(p.x0),coord(p.z0),coord(px),coord(pz),seconds(p.t0),duration])
    }
    frames.push({t:duration,riders})
    // Keep recent walls in the scene plus the exact lethal segment,
    // even if its owner drew that segment early in the round.
    let fatal
    for (let i=this.history.length-1;i>=0;i--) {
      const [owner,color,t0,t1,x0,z0,x1,z1]=this.history[i]
      const lethal=owner===id && (x-x0)*(x-x1)<=0 && (z-z0)*(z-z1)<=0
      if (lethal) fatal=[owner,color,x0,z0,x1,z1,seconds(t0),seconds(t1)]
      else if (trails.length<127) trails.push([owner,color,x0,z0,x1,z1,seconds(t0),seconds(t1)])
      if (trails.length>=127 && fatal) break
    }
    if (fatal) trails.push(fatal)
    killer.best={value,clip:{id,victim:victim.id,x:coord(x),z:coord(z),duration,frames,trails,roster,map:this.map,size:this.size,
      cause:victim.cause,...this.combat.replay(start,this.hz)}}
  }
  freeze(p,erase=false) {
    if (erase) this.clearTrail(p)
    else if (this.alive(p)) this.seal(p)
    p.x0=p.x;p.z0=p.z;p.t0=this.tick
    p.boostEnd=p.shieldEnd=p.steer=0
    p.holdActive=false;p.holdIntent=null
    p.aim=p.nextAim=p.heading=null
    if(p.queue.length) p.ack=p.queue[p.queue.length-1][1]
    p.queue.length=0
    this.dirty.add(p)
  }
  step() {
    if(this.pregame)return stepPregame(this)
    if (this.result) {
      ++this.tick
      if (this.result.phase==='round' && this.tick>=this.roundEnd) this.finishMatch()
      else if (this.tick>=this.restartAt) this.resetRound()
      return
    }
    this.combat.expire(this.tick)
    this.sample()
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
    this.combat.resolve(this)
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
      this.combat.expire(this.tick,p.id)
      this.drop(p)
      const source = this.riders.get(p.killer)
      const killer = p.team && source?.team===p.team ? null : source
      if (killer) {
        killer.kos++
        killer.matchKos++
        if (killer.team) {
          this.teamKills[killer.team-1]++
          this.matchKills[killer.team-1]++
        }
        if (this.mode==='war') this.objective.scores[killer.team-1]++
        if (killer.rivalId && killer.lives) killer.duel += killer.rivalId===p.id ? 3 : 2
        if (!killer.crash) killer.streak++
        this.dirty.add(killer)
      }
      p.deaths++
      p.matchDeaths++
      p.streak=0
      if (p.team) {
        const pool=this.objective.lives
        pool[p.team-1]=Math.max(0,pool[p.team-1]-1)
      } else p.lives=Math.max(0,p.lives-1)
      p.respawnTick=p.lives ? this.tick+RESPAWN*this.hz : 0
      if (p.rivalId) p.duelDeaths++
      this.changes.events.push({type:'crash',cause:p.cause,id:p.id,x:coord(p.nx),z:coord(p.nz),color:p.color,
        name:p.name,killer:killer?.id || 0,killerName:killer?.name || ''})
    }
    let remaining=0,top=0
    for (const p of this.riders.values()) {
      if (p.team) {
        const lives=this.objective.lives[p.team-1]
        if (!lives && this.alive(p)) this.freeze(p,true)
        p.lives=lives
        if (!lives) p.respawnTick=0
      }
      if (p.lives) remaining++
      if (p.kos>top) top=p.kos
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
    const target=this.objective ? Math.max(...this.teamKills)>=TEAM_TARGET : top>=SOLO_TARGET
    const knockout=this.objective ? this.objective.lives.includes(0) : this.riders.size>1 && remaining<=1
    if (target || knockout) this.finishHeat()
    else if (this.tick>=this.roundEnd) this.finishMatch()
  }
  totals() {
    return this.objective ? this.pastScores.map((n,i)=>n+this.objective.scores[i]) : [0,0]
  }
  finishHeat() {
    if (this.result) return
    let team=0,winner=null
    const all=[...this.riders.values()]
    if (this.objective) {
      const {scores,lives}=this.objective
      const [a,b]=Math.max(...this.teamKills)>=TEAM_TARGET ? this.teamKills : lives.includes(0) ? lives : scores
      team=a===b ? 0 : a>b ? 1 : 2
      if (team) {
        this.roundWins[team-1]++
        for (const p of all) if (p.team===team) p.roundWins++
      }
    } else {
      const target=all.some(p=>p.kos>=SOLO_TARGET)
      const candidates=target ? all : all.filter(p=>p.lives)
      const [a,b]=candidates.sort((a,b)=>target ? byScore(a,b) : b.lives-a.lives || byScore(a,b))
      if (a && (!b || a.lives!==b.lives || a.kos!==b.kos)) {
        winner=a
        winner.roundWins++
      }
    }
    if (this.tick>=this.roundEnd) {this.finishMatch();return}
    this.showResult('round',team,winner)
  }
  finishMatch() {
    if (this.result?.phase==='podium') return
    let team=0,winner=null
    if (this.objective) {
      const scores=this.totals()
      const rounds=this.roundWins[0]-this.roundWins[1],points=scores[0]-scores[1]
      // KOs/lives decide each round. In objective playlists it is the total
      // captures and control points across all rounds that decide the match.
      const diff=(this.mode==='war'?rounds||points:points||rounds)||this.matchKills[0]-this.matchKills[1]
      team=diff>0 ? 1 : diff<0 ? 2 : 0
    } else {
      const [a,b]=[...this.riders.values()].sort((a,b)=>b.roundWins-a.roundWins || byMerit(a,b))
      if (a && (!b || a.roundWins!==b.roundWins || a.matchKos!==b.matchKos || a.matchDeaths!==b.matchDeaths)) winner=a
    }
    this.showResult('podium',team,winner)
  }
  showResult(phase,team,winner) {
    const final=phase==='podium'
    const all=[...this.riders.values()].sort(byMerit)
    if (!this.result) {
      if (this.ranked && this.tick<this.duelEnd && all.some(p=>p.rivalId && this.tick-p.pairedAt>=this.hz*5))
        this.finishDuels()
      for (const p of all) this.freeze(p)
    }
    const name=winner?.name || (team?'Team '+team:'Draw')
    const scores=final ? this.totals() : this.objective?.scores.slice() || [0,0]
    const kos=winner ? (final ? winner.matchKos : winner.kos) : team ? (final ? this.matchKills : this.teamKills)[team-1] : 0
    const event={type:final?'winner':'round',phase,round:this.round,id:winner?.id || 0,team,name,color:winner?.color,kos,scores}
    this.changes.events.push(event)
    const standings=all.map(standing)
    this.result={...event,standings,podium:standings.slice(0,3),replay:final ? all[0]?.best?.clip || null : null}
    this.restartAt=final ? this.tick+PODIUM*this.hz : Math.min(this.roundEnd,this.tick+BREAK*this.hz)
    this.resultSent=false
  }
  resetRound() {
    if (this.result?.phase==='podium') {
      balanceSkills(this)
      this.roundEnd=this.tick+HEAT*this.hz
      beginMatch(this)
      this.round=1
      this.roundWins=[0,0]
      this.matchKills=[0,0]
      this.pastScores=[0,0]
      for (const p of this.riders.values()) {
        p.matchKos=p.matchDeaths=p.roundWins=0
        p.best=null
      }
    } else {
      this.round++
      this.pastScores=this.totals()
    }
    this.teamKills=[0,0]
    this.tape.length=0
    this.combat=new Combat()
    this.result=null
    this.restartAt=0
    this.history=[]
    this.changes.lines=[]
    this.owners.fill(0)
    this.vacancies.length=0
    this.setupObjective()
    for (const p of this.riders.values()) {
      p.kos=p.deaths=p.fireReady=p.blockReady=0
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
    const base={tick,size,roundEnd,duelEnd,objective,restartAt,lives,round:this.round}
    matchPacket(this,base,id)
    if (this.combat.blocks.length) base.blocks=this.combat.snapshot()
    if (objective) Object.assign(base,{teamKills:this.teamKills.slice(),roundWins:this.roundWins.slice(),
      matchKills:this.matchKills.slice(),matchScores:this.totals()})
    // A clip travels once per socket on transition or in a late join's
    // full snapshot. Intermission heartbeats never repeat the heavy payload.
    if (!result || id || !this.resultSent) base.result=result
    if(id) {
      const all=[...this.riders.values()]
      return {...base,id,add:all.map(identity),remove:[],moves:all.map(motion),lines:this.history.slice(),events:[],clears:[]}
    }
    if (result) this.resultSent=true
    const d={...base,...this.changes,moves:Array.from(this.dirty,motion)}
    this.dirty.clear()
    this.changes=fresh()
    return d
  }
  status() {
    return {mode:this.mode,speed:this.hz,humans:this.humans,bots:this.riders.size-this.humans,capacity:this.capacity,
      remaining:Math.min(HEAT,Math.max(0,Math.ceil((this.roundEnd-this.tick)/this.hz))),size:this.size}
  }
}
