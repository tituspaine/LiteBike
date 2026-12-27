// One transient relay per channel. Only live WebSockets and rate counters are
// retained. Private calls and messages never pass through this relay.
export class Relay {
  constructor(){
    this.listeners=new Map()
    this.until=0
    this.remaining=16
  }
  join(clan){
    const [client,socket]=Object.values(new WebSocketPair())
    socket.accept()
    const response=new Response(null,{status:101,webSocket:client})
    if(this.listeners.size>=512){socket.close(4001,'Channel full');return response}
    const id=crypto.randomUUID().slice(0,8)
    this.listeners.set(socket,id)
    const drop=()=>{this.listeners.delete(socket);try{socket.close()}catch{}}
    socket.addEventListener('close',drop)
    socket.addEventListener('error',drop)
    let next=0,violations=0
    socket.addEventListener('message',e=>{
      const s=e.data,now=Date.now()
      if(typeof s!=='string'||s.length>(clan?1480:180)||!s.trim())return drop()
      if(clan&&!/^[A-Za-z0-9+/=]+$/.test(s))return drop()
      if(now>=this.until){this.remaining=16;this.until=now+1000}
      if(now<next||this.remaining<=0){
        if(++violations>8)return drop()
        socket.send('!');return
      }
      next=now+900;this.remaining--
      const body=JSON.stringify([id,clan?s:s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim()])
      for(const peer of this.listeners.keys()){
        try{
          if(peer.readyState===1 && !(peer.bufferedAmount>65536)){peer.send(body);continue}
        }catch{}
        this.listeners.delete(peer)
        try{peer.close()}catch{}
      }
    })
    socket.send(JSON.stringify([id]))
    return response
  }
}
