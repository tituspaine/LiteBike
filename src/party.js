import { CAPACITY, modeOf, TEAM_MODES } from './sim.js'

// One ephemeral party per code-scoped Durable Object. Joining a lobby requires
// the invitation code. Joining the actual match also requires a private ticket.
const VALID=/^[a-f0-9]{32}$/
const ranks=['Any','Bronze','Silver','Gold','Platinum','Apex']
const token=()=>crypto.randomUUID().replaceAll('-','')
const validMode=m=>m!=='range'&&modeOf(m)===m
const validSettings=({mode,rank,capacity,map})=>validMode(mode) && ranks.includes(rank)
  && [2,4,CAPACITY].includes(capacity) && [null,0,1,2].includes(map)
function send(ws,data) {
  try { ws.send(JSON.stringify(data));return true } catch { return false }
}
function error(ws,message) { send(ws,{type:'error',message}) }
function reject(message,code=4004) {
  const [client,ws]=Object.values(new WebSocketPair())
  ws.accept()
  error(ws,message)
  ws.close(code,'Unavailable')
  return new Response(null,{status:101,webSocket:client})
}

export class Party {
  constructor(Room,relayKey) {
    this.relayKey=relayKey
    this.Room=Room
    this.members=new Map()
    this.tickets=new Map()
    this.reset()
  }
  reset() {
    clearTimeout(this.handoff)
    this.handoff=null
    this.host=0
    this.code=null
    this.room=null
    this.members.clear()
    this.tickets.clear()
  }
  fetch(request) {
    const url=new URL(request.url), q=url.searchParams
    if(request.method!=='GET' || request.headers.get('Upgrade')?.toLowerCase()!=='websocket')
      return new Response('WebSocket required',{status:426})
    if(request.headers.get('Origin')!==url.origin) return new Response('Origin mismatch',{status:403})
    const code=q.get('party')
    if(!VALID.test(code) || (this.code && code!==this.code)) return reject('Invalid invitation.')
    if(url.pathname==='/play') return this.enter(url)
    if(url.pathname!=='/party') return reject('Unknown route.')
    if(this.room) return reject('This match has already started.')
    if(q.get('create')==='1') {
      if(this.code) return reject('This room already has a host.')
      const mode=q.get('mode')??'multiplayer',rank=q.get('rank')??'Any',kind=q.get('kind')??'private'
      const capacity=q.has('capacity')?Number(q.get('capacity')):CAPACITY
      const stage=q.get('map')??'vote'
      const map=stage==='vote'?null:/^[0-2]$/.test(stage)?Number(stage):NaN
      if(!validSettings({mode,rank,capacity,map}) || !['private','clan'].includes(kind))
        return reject('Invalid room settings.')
      Object.assign(this,{code,mode,rank,kind,capacity,map})
    }
    if(!this.code) return reject('This room is no longer available.')
    if(this.members.size>=this.capacity) return reject('All '+this.capacity+' seats are taken.',4001)
    const [client,ws]=Object.values(new WebSocketPair())
    ws.accept()
    let id
    do { id=crypto.getRandomValues(new Uint32Array(1))[0] } while(!id || [...this.members.values()].some(m=>m.id===id))
    this.host ||= id
    this.members.set(ws,{id,ready:false,side:0,budget:10,last:Date.now()})
    ws.addEventListener('message',e=>this.message(ws,e.data))
    ws.addEventListener('close',()=>this.depart(ws))
    ws.addEventListener('error',()=>this.depart(ws))
    this.state()
    return new Response(null,{status:101,webSocket:client})
  }
  // Lock explicit choices first. Fill Auto seats in join order so the grid
  // previews the same teams before all clients cross the socket handoff.
  lineup() {
    const players=Array.from(this.members.values(),({id,ready,side})=>({id,ready,side,team:side}))
    if(TEAM_MODES.includes(this.mode)) {
      const counts=[0,0,0]
      for(const p of players)counts[p.side]++
      for(const p of players)if(!p.side){
        p.team=counts[1]<=counts[2]?1:2
        counts[p.team]++
      }
    }
    return players
  }
  state() {
    const players=this.lineup()
    const {host,mode,rank,kind,capacity,map}=this
    for(const [ws,m] of this.members)send(ws,{type:'state',me:m.id,host,mode,rank,kind,capacity,map,players})
  }
  depart(ws) {
    const m=this.members.get(ws)
    if(!m) return
    this.members.delete(ws)
    try { ws.close(1000) } catch {}
    if(!this.members.size) { this.reset();return }
    if(this.host===m.id) this.host=this.members.values().next().value.id
    this.state()
  }
  message(ws,data) {
    const m=this.members.get(ws)
    if(!m || this.room) return
    const now=Date.now()
    m.budget=Math.min(10,m.budget+(now-m.last)*.004)-1
    m.last=now
    if(m.budget<0 || typeof data!=='string' || data.length>512) {
      error(ws,'Too many or oversized requests.')
      this.depart(ws)
      return
    }
    if(data==='?')return
    let msg
    try { msg=JSON.parse(data) } catch { return error(ws,'Invalid action.') }
    switch(msg?.type) {
      case 'ready':
        if(typeof msg.ready!=='boolean')return error(ws,'Invalid ready status.')
        m.ready=msg.ready
        break
      case 'side': {
        if(!TEAM_MODES.includes(this.mode) || ![0,1,2].includes(msg.side))return error(ws,'Invalid side.')
        const peers=[...this.members.values()]
        const target=msg.id===undefined?m:peers.find(p=>p.id===msg.id)
        if(!target || (target!==m && this.host!==m.id))return error(ws,'Only the host can assign other riders.')
        if(target.side!==msg.side){
          if(msg.side && peers.filter(p=>p.side===msg.side).length>=this.capacity/2)
            return error(ws,'That team is full. Choose Auto or the other team.')
          target.side=msg.side
          target.ready=false
        }
        break
      }
      case 'set': {
        if(this.host!==m.id) return error(ws,'Only the host can change settings.')
        const {mode=this.mode,rank=this.rank,capacity=this.capacity,map=this.map}=msg
        if(!validSettings({mode,rank,capacity,map}))return error(ws,'Invalid room settings.')
        if(capacity<this.members.size)return error(ws,'The room already has more riders than that.')
        const peers=[...this.members.values()],team=TEAM_MODES.includes(mode)
        if(team && [1,2].some(side=>peers.filter(p=>p.side===side).length>capacity/2))
          return error(ws,'Reassign riders before reducing team size.')
        if(mode!==this.mode || rank!==this.rank || capacity!==this.capacity || map!==this.map){
          for(const peer of peers){
            peer.ready=false
            if(!team)peer.side=0
          }
        }
        Object.assign(this,{mode,rank,capacity,map})
        break
      }
      case 'start':
        if(this.host!==m.id)return error(ws,'Only the host can start the match.')
        if([...this.members.values()].some(p=>p.id!==this.host && !p.ready))
          return error(ws,'Waiting for the other riders to get ready.')
        this.launch()
        return
      default:return error(ws,'Unknown action.')
    }
    this.state()
  }
  launch() {
    // Use a separate public match identifier. No ticket or invitation code
    // is included in simulation packets, names or signaling messages.
    const {capacity,map,mode}=this
    const lineup=this.lineup(), seats=[...this.members.keys()]
    const series=this.kind==='clan'&&TEAM_MODES.includes(mode)
    const openingSide=lineup.find(p=>p.id===this.host)?.team
    const opener=series&&map===null?Math.floor(Math.random()*3):map
    this.room=new this.Room(token().slice(0,12),()=>this.reset(),{capacity,map:opener,private:true,series,openingSide,botRank:this.rank},this.relayKey)
    this.members.clear()
    for(const [index,ws] of seats.entries()) {
      const ticket=token()
      this.tickets.set(ticket,{side:lineup[index].team,socket:null})
      send(ws,{type:'launch',mode,ticket,capacity,map})
      try { ws.close(1000,'Launching') } catch {}
    }
    // A guest that never completes the handoff loses the unused credential.
    // Active seats remain reconnectable until the last game socket departs.
    this.handoff=setTimeout(()=>{
      for(const [ticket,seat] of this.tickets) if(!seat.socket)this.tickets.delete(ticket)
      if(!this.room?.clients.size&&!this.room?.world)this.reset()
    },60000)
  }
  enter(url) {
    const q=url.searchParams, ticket=q.get('ticket')
    const seat=VALID.test(ticket) && this.tickets.get(ticket)
    if(!this.room || !seat || q.get('mode')!==this.mode) return reject('Invalid or expired game ticket.')
    const prior=this.room.clients.get(seat.socket)
    if(prior){
      // Never displace a responsive guest. Retire a half-open socket
      // when it has missed two heartbeats and its ticket has returned.
      if(Date.now()-prior.seen<7500)return reject('This seat is already in use.',4009)
      this.room.leave(seat.socket,4000,'Reconnected')
    }
    // Build a fresh URL from explicitly allowed fields only. The caller's
    // room code, profile fields and team override are never forwarded.
    const join=new URL('/play',url.origin)
    for(const k of ['model','kit','color','weapon','tuning','band']) if(q.has(k))join.searchParams.set(k,q.get(k))
    join.searchParams.set('side',seat.side)
    const before=new Set(this.room.clients.keys())
    const response=this.room.join(join,this.mode,seat)
    for(const ws of this.room.clients.keys()) if(!before.has(ws)){seat.socket=ws;break}
    return response
  }
}
