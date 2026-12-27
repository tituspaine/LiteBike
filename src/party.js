import { CAPACITY, MODES } from './sim.js'

// One ephemeral party per code-scoped Durable Object. Joining a lobby requires
// the invitation code. Joining the actual match also requires a private ticket.
const VALID=/^[a-f0-9]{32}$/
const ranks=['Any','Bronze','Silver','Gold','Platinum','Apex']
const token=()=>crypto.randomUUID().replaceAll('-','')
const validMode=m=>typeof m==='string' && Object.hasOwn(MODES,m)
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
  constructor(Room) {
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
      if(!validMode(mode) || !ranks.includes(rank) || !['private','clan'].includes(kind))
        return reject('Invalid room settings.')
      this.code=code
      this.mode=mode
      this.rank=rank
      this.kind=kind
    }
    if(!this.code) return reject('This room is no longer available.')
    if(this.members.size>=CAPACITY) return reject('All six seats are taken.',4001)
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
  state() {
    const players=Array.from(this.members.values(),({id,ready,side})=>({id,ready,side}))
    const {host,mode,rank,kind}=this
    for(const [ws,m] of this.members) send(ws,{type:'state',me:m.id,host,mode,rank,kind,players})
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
      case 'side':
        if(![0,1,2].includes(msg.side))return error(ws,'Invalid side.')
        m.side=msg.side
        break
      case 'set': {
        if(this.host!==m.id) return error(ws,'Only the host can change settings.')
        const mode=msg.mode??this.mode,rank=msg.rank??this.rank
        if(!validMode(mode) || !ranks.includes(rank))return error(ws,'Invalid mode or target rank.')
        if(mode!==this.mode || rank!==this.rank) for(const peer of this.members.values())peer.ready=false
        this.mode=mode
        this.rank=rank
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
    this.room=new this.Room(token().slice(0,12),()=>this.reset())
    const seats=[...this.members.entries()]
    this.members.clear()
    for(const [ws,{side}] of seats) {
      const ticket=token()
      this.tickets.set(ticket,{side,socket:null})
      send(ws,{type:'launch',mode:this.mode,ticket})
      try { ws.close(1000,'Launching') } catch {}
    }
    // A guest that never completes the handoff loses the unused credential.
    // Active seats remain reconnectable until the last game socket departs.
    this.handoff=setTimeout(()=>{
      for(const [ticket,seat] of this.tickets) if(!seat.socket)this.tickets.delete(ticket)
      if(!this.room?.clients.size)this.reset()
    },60000)
  }
  enter(url) {
    const q=url.searchParams, ticket=q.get('ticket')
    const seat=VALID.test(ticket) && this.tickets.get(ticket)
    if(!this.room || !seat || q.get('mode')!==this.mode) return reject('Invalid or expired game ticket.')
    if(this.room.clients.has(seat.socket))return reject('This seat is already in use.',4009)
    // Build a fresh URL from explicitly allowed fields only. The caller's
    // room code, profile fields and team override are never forwarded.
    const join=new URL('/play',url.origin)
    for(const k of ['model','kit','color']) if(q.has(k))join.searchParams.set(k,q.get(k))
    join.searchParams.set('side',seat.side)
    const before=new Set(this.room.clients.keys())
    const response=this.room.join(join,this.mode)
    for(const ws of this.room.clients.keys()) if(!before.has(ws)) { seat.socket=ws;break }
    return response
  }
}
