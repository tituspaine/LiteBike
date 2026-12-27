import { World, modeOf, MODES, CAPACITY, HEAT, MIN_SIZE } from './sim.js'

// An arena is intentionally transient. It only ticks while riders are present.
// A normal accepted socket pins this instance during a live simulation and
// permits setTimeout. A process restart starts a new heat on client reconnect.
export class Arena {
  constructor() {
    this.world = null
    this.clients = new Map()
    this.peers = new Map()
    this.timer = null
    this.due = 0
  }
  async fetch(request) {
    const url = new URL(request.url)
    const mode=modeOf(url.searchParams.get('mode'))
    if (url.pathname === '/status') {
      return Response.json(this.world?.status() || {mode,speed:MODES[mode].hz,humans:0,bots:0,capacity:CAPACITY,remaining:HEAT,size:MIN_SIZE},
        {headers:{'Cache-Control':'no-store'}})
    }
    if (url.pathname !== '/play' || request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response('WebSocket required', {status:426})
    const [client,socket] = Object.values(new WebSocketPair())
    socket.accept()
    const response = new Response(null,{status:101,webSocket:client})
    if (this.clients.size >= CAPACITY) {
      socket.close(4001,'Full')
      return response
    }
    if (!this.world) {
      this.world = new World(mode)
      this.hz=this.world.hz
      this.interval=Math.max(2,Math.round(this.hz/10))
      this.world.warmup()
    }
    // Never accept a name or profile from the request. The only identity is
    // a short-lived number assigned by this running arena.
    const p = this.world.addHuman(null,url.searchParams.get('color'),url.searchParams.get('model'),url.searchParams.get('kit'),url.searchParams.get('side'))
    const now = Date.now()
    const state = {p,seen:now,tokens:12,refill:now,initial:true,lastPing:0,signalAt:now,signalBudget:10}
    this.clients.set(socket,state)
    this.peers.set(p.id,socket)
    socket.addEventListener('message',e=>this.onMessage(socket,state,e.data))
    socket.addEventListener('close',()=>this.leave(socket))
    socket.addEventListener('error',()=>this.leave(socket))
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
    if (typeof data==='string' && data[0]==='S') {
      state.signalBudget=Math.min(10,state.signalBudget + .004*(now-state.signalAt))
      state.signalAt=now
      if (--state.signalBudget < 0) {
        if (state.signalBudget < -20) this.leave(ws,4008,'Signal limit')
        return
      }
      if (data.length>16448 || new TextEncoder().encode(data).byteLength>16448) return
      let signal
      try { signal=JSON.parse(data.slice(1)) } catch { return }
      if (!Number.isSafeInteger(signal?.to) || signal.to===state.p.id || signal.payload==null) return
      const dest=this.peers.get(signal.to)
      if (!dest || dest.readyState!==1 || dest.bufferedAmount>262144) return
      try {
        const body=JSON.stringify(signal.payload)
        if (new TextEncoder().encode(body).byteLength>16384) return
        dest.send('S'+JSON.stringify({from:state.p.id,payload:signal.payload}))
      } catch {}
      return
    }
    state.tokens = Math.min(12,state.tokens + .017*(now-state.refill))
    state.refill = now
    if (--state.tokens < 0 || typeof data !== 'string' || data.length > 8) {
      this.leave(ws,4008,'Input limit'); return
    }
    state.seen = now
    if (data === '?') {
      if (now - state.lastPing < 500) return
      state.lastPing = now
      try { ws.send('!') } catch { this.leave(ws) }
      return
    }
    if (!/^[LRB][0-9]{1,6}$/.test(data)) { this.leave(ws,4002,'Invalid input'); return }
    const action = data[0]==='L' ? -1 : data[0]==='R' ? 1 : 2
    if (!this.world.command(state.p,action,Number(data.slice(1)))) this.leave(ws,4008,'Input queue')
  }
  leave(ws,code=1000,reason='') {
    const state = this.clients.get(ws)
    if (!state) return
    this.clients.delete(ws)
    this.peers.delete(state.p.id)
    try { ws.close(code,reason) } catch {}
    if (!this.clients.size) {
      clearTimeout(this.timer)
      this.timer = this.world = null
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
      this.world.step()
      this.due += 1000/this.hz
      if (this.world.tick % this.interval === 0) flush=true
    } while (this.due <= now && ++steps < Math.ceil(.36*this.hz))
    if (this.due <= now) this.due = now + 1000/this.hz
    if (flush) this.broadcast(now)
    if (this.world) this.timer=setTimeout(()=>this.run(),Math.max(1,Math.round(this.due-Date.now())))
  }
  broadcast(now) {
    const delta = JSON.stringify(this.world.packet())
    // Defer removals so all sockets see a consistent snapshot, including
    // clients whose first full-state frame coincides with a disconnect.
    const dropped = []
    for (const [ws,c] of this.clients) {
      if (now-c.seen>20000 || ws.bufferedAmount > 262144 || ws.readyState!==1) { dropped.push(ws); continue }
      try {
        ws.send(c.initial ? JSON.stringify(this.world.packet(c.p.id)) : delta)
        c.initial = false
      } catch { dropped.push(ws) }
    }
    for (const ws of dropped) this.leave(ws,4000,'Reconnect')
  }
}
